import { expect, test, type Page } from '@playwright/test';

// The app in a real browser, in Spanish, from the first visit to a shared trip.
test.use({ locale: 'es-AR' });

/** Any uncaught error fails the test that caused it. */
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    // WebKit's way of saying that leaving the page cut the map's loading short: a tile, or a worker.
    // The worker's address is a blob's: Playwright takes "Cannot load blob" for the error's name.
    if (/(\.webp|\/[\da-f]{8}(-[\da-f]{4,12}){4}) due to access control checks/.test(error.message))
      return;
    throw error;
  });
});

async function newTrip(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('tab', { name: 'Dónde' }).click();
  await page.getByRole('button', { name: 'Donde sea' }).click();
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  await page.getByRole('button', { name: 'Elegir este viaje' }).click();
  await expect(page.getByRole('tab', { name: 'Itinerario' })).toBeVisible();
}
/** Unfolds the first stop. */
const openStop = (page: Page) => page.locator('itinerary-view .title').first().click();
const title = (page: Page) => page.getByLabel('Nombre del viaje');

/** Puts what the share button would send in the page's title instead. */
const catchLinks = (page: Page) =>
  page.evaluate(() => {
    const catchLink = (url: string) => {
      document.title = url;
      return Promise.resolve();
    };
    Object.defineProperty(navigator, 'share', { value: ({ url }: ShareData) => catchLink(url!) });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: catchLink } });
  });

test('from a request to a trip that keeps to the limits', async ({ page }) => {
  await newTrip(page);
  await expect(page.getByText('Ningún día pasa de 8 h al volante')).toBeVisible();
  await expect(title(page)).not.toHaveValue('');
});

test('a change can be undone, and survives a reload', async ({ page }) => {
  await newTrip(page);
  await openStop(page);
  const nights = page.locator('itinerary-view .nights b').first();
  const before = await nights.innerText();
  await page.getByRole('button', { name: 'Una noche más' }).first().click();
  await expect(nights).not.toHaveText(before);
  const after = await nights.innerText();
  await page.reload();
  await openStop(page);
  await expect(nights).toHaveText(after);
  await page.getByRole('button', { name: 'Una noche menos' }).first().click();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(nights).toHaveText(after);
});

test('a shared link adds a trip and leaves the others alone', async ({ page, browser }) => {
  await newTrip(page);
  await title(page).fill('Mi viaje');
  await title(page).press('Enter');
  await catchLinks(page);
  await page.getByRole('button', { name: 'Compartir' }).click();
  await page.getByRole('button', { name: 'Mandar el link' }).click();
  await expect(page).toHaveTitle(/#viaje=/);
  const link = await page.title();

  const other = await (await browser.newContext({ locale: 'es-AR' })).newPage();
  await newTrip(other);
  await title(other).fill('El de antes');
  await title(other).press('Enter');
  // A new address in the same tab, as when a link opens the installed app.
  await other.goto('about:blank');
  await other.goto(link);
  await expect(other.getByText('Te compartieron un viaje')).toBeVisible();
  await other.getByRole('button', { name: 'Guardar y abrir' }).click();
  await expect(title(other)).toHaveValue('Mi viaje');
  await other.getByRole('button', { name: 'Tus viajes' }).click();
  await expect(other.locator('trips-view li')).toHaveCount(2);
  await expect(other.getByText('El de antes')).toBeVisible();
});

test('the setup remembers every answer', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('tab', { name: 'Dónde' }).click();
  await page.getByRole('button', { name: 'Litoral' }).click();
  await page.getByRole('tab', { name: 'Gustos' }).click();
  await page.getByRole('button', { name: /^Fauna/ }).click();
  await page.getByRole('button', { name: /^Fauna/ }).click();
  const remembered = async () => {
    await page.getByRole('tab', { name: 'Dónde' }).click();
    await expect(page.getByRole('button', { name: 'Litoral' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('tab', { name: 'Gustos' }).click();
    await expect(page.getByRole('button', { name: 'Fauna: importante' })).toBeVisible();
  };
  // Back from the plans, back from the start, and another day.
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  await expect(page.locator('proposals-view')).toBeVisible();
  await page.goBack();
  await remembered();
  await page.goBack();
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await remembered();
  await page.reload();
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await remembered();
  await page.getByRole('tab', { name: 'Cuándo' }).click();
  await page.getByRole('button', { name: 'Empezar de cero' }).click();
  await page.getByRole('tab', { name: 'Dónde' }).click();
  await expect(page.getByRole('button', { name: 'Donde sea' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
});

test('choosing never moves what’s around', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('tab', { name: 'Gustos' }).click();
  const boxes = () =>
    page.locator('setup-view .chip').evaluateAll((all) =>
      all.map((x) => {
        const { x: left, y, width, height } = x.getBoundingClientRect();
        return [left, y, width, height].map(Math.round).join();
      }),
    );
  // Once the screen has finished coming in.
  await page.waitForTimeout(400);
  const before = await boxes();
  await page.getByRole('button', { name: 'Caminatas: no importa' }).click();
  await page.getByRole('button', { name: 'Playa: no importa' }).click();
  expect(await boxes()).toEqual(before);
});

test('explores without a trip, and starts one from the favourites', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Explorar el mapa' }).click();
  await page.getByPlaceholder('Buscar un lugar').fill('tilcara');
  // The town itself before what's around it.
  const found = page.locator('places-view li .open');
  await expect(found.nth(1)).toContainText('de Tilcara');
  await expect(found.first()).toContainText(/^\s*Tilcara/);
  const count = await found.count();
  await found.first().click();
  await page.getByRole('button', { name: 'Favorito' }).click();
  await page.goBack();
  // The search is still there.
  await expect(found).toHaveCount(count);
  await page.getByRole('button', { name: 'Armar viaje con 1 favorito' }).click();
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  await expect(page.locator('proposals-view h2').first()).toContainText('Tilcara');
});

test('compares the plans, all of them on the map', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  const columns = page.locator('proposals-view thead button');
  await expect(columns).toHaveCount(3);
  const heading = page.locator('proposals-view h2');
  const first = await heading.innerText();
  await columns.nth(1).click();
  await expect(columns.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(heading).not.toHaveText(first);
  const second = await heading.innerText();
  await page.getByRole('button', { name: 'Elegir este viaje' }).click();
  // The trip is the one that was looked at.
  const start = second.split(/,| y /)[0]!;
  await expect(page.locator('itinerary-view h3').first()).toHaveText(start);
});

test('says what’s ahead on the road', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  // Route 7 at Junín, on the way from Buenos Aires to Mendoza.
  await context.setGeolocation({ latitude: -34.585, longitude: -60.95 });
  await page.goto('./');
  await page.getByRole('button', { name: 'Explorar el mapa' }).click();
  await page.getByRole('button', { name: 'Cerca mío' }).click();
  await expect(page.locator('near-view').getByText(/^Nafta a/)).toBeVisible();
  await expect(page.locator('near-view').getByText('Junín', { exact: true }).first()).toBeVisible();
  await page.goBack();
  await expect(page.locator('places-view')).toBeVisible();
});

test('a trip by hand: a stop, then its days, with a search', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('button', { name: 'Prefiero armarlo yo' }).click();
  await page.getByLabel('Buscar dónde quedarte').fill('salta');
  await page.getByRole('button', { name: 'Sumar Salta', exact: true }).click();
  // Straight to what to do from there.
  const days = page.locator('day-strip').getByRole('tab');
  const plan = page.locator('days-view .plan');
  // The day one arrives, and two whole ones.
  await expect(days).toHaveCount(3);
  await page.getByLabel('Buscar cualquier lugar').fill('purmamarca');
  await page.getByRole('button', { name: 'Sumar Purmamarca' }).click();
  await expect(plan).toContainText('Purmamarca');
  // What goes well with it, in the same day.
  await page.getByRole('button', { name: 'Sumar Paseo de los Colorados' }).click();
  await expect(plan).toContainText('Paseo de los Colorados');
  // Too far, and it says so; the day after gets suggested.
  await page.getByLabel('Buscar cualquier lugar').fill('ushuaia');
  await expect(page.getByText('Más lejos de lo que elegiste')).toBeVisible();
  await days.nth(2).click();
  await expect(plan).toContainText('Día libre');
  await page.getByRole('button', { name: 'Sugerime este día' }).click();
  await expect(plan).not.toContainText('Día libre');
  await page.getByRole('button', { name: 'Listo' }).click();
  await openStop(page);
  await expect(page.locator('itinerary-view .days')).toContainText('Purmamarca');
  await expect(page.locator('itinerary-view .days')).toContainText('Paseo de los Colorados');
});

test('keeps bookings and adds up the costs, and shares them only when asked', async ({ page }) => {
  await newTrip(page);
  await openStop(page);
  await page.getByRole('button', { name: 'Reserva', exact: true }).click();
  await page.getByLabel('Dónde me quedo').fill('Posada del Sol');
  // The app draws again on its own, as when the weather arrives: what's being written stays.
  await page.evaluate(() => dispatchEvent(new Event('online')));
  await page.getByLabel('Código o nombre').fill('ABC123');
  await page.getByLabel('Costo de toda la estadía').fill('120000');
  await page.getByRole('button', { name: 'Marcar como reservado' }).click();
  await expect(page.getByText(/^Alojamiento: 1 de/)).toBeVisible();
  await page.getByRole('tab', { name: 'Gastos' }).click();
  await expect(page.locator('budget-view .total')).toContainText('120.000');
  await page.getByLabel('Precio por litro').fill('1000');
  await page.getByLabel('Precio por litro').blur();
  await expect(page.locator('budget-view .total')).not.toContainText('$ 120.000');
  // All there after a reload.
  await page.reload();
  await openStop(page);
  await expect(page.getByText('Posada del Sol')).toBeVisible();

  await catchLinks(page);
  const shared = async (all: boolean) => {
    await page.getByRole('button', { name: 'Compartir', exact: true }).first().click();
    if (all) await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Mandar el link' }).click();
    await expect(page).toHaveTitle(/#viaje=/);
    const link = await page.title();
    await page.evaluate(() => (document.title = 'Viajar'));
    return link;
  };
  const [without, withAll] = [await shared(false), await shared(true)];
  expect(withAll.length).toBeGreaterThan(without.length);
});

test('opens the trip and each drive in the navigators', async ({ page, isMobile }) => {
  await newTrip(page);
  await page.getByRole('button', { name: 'Compartir' }).click();
  const dialog = page.locator('share-dialog');
  await expect(dialog.getByRole('link', { name: 'Todo el viaje en Google Maps' })).toHaveAttribute(
    'href',
    isMobile ? /google\.com\/maps\/dir\/.*waypoints=/ : /google\.com\/maps\/dir\/.+\/data=.*!3e0$/,
  );
  await expect(dialog.getByRole('link', { name: /^Waze/ }).first()).toHaveAttribute(
    'href',
    /waze\.com\/ul\?ll=-?\d.*navigate=yes/,
  );
});

test('a pasted link opens in the app', async ({ page, browser }) => {
  await newTrip(page);
  await title(page).fill('Mi viaje');
  await title(page).press('Enter');
  await catchLinks(page);
  await page.getByRole('button', { name: 'Compartir' }).click();
  await page.getByRole('button', { name: 'Mandar el link' }).click();
  await expect(page).toHaveTitle(/#viaje=/);
  const link = await page.title();

  const app = await (await browser.newContext({ locale: 'es-AR' })).newPage();
  await app.goto('./');
  await app.getByRole('button', { name: 'Abrir un link' }).click();
  // As it comes out of a chat, with words around it.
  await app.getByLabel('O pegalo a mano').fill(`Mirá este viaje: ${link} ¿te gusta?`);
  await app.getByRole('button', { name: 'Abrir', exact: true }).click();
  await app.getByRole('button', { name: 'Guardar y abrir' }).click();
  await expect(title(app)).toHaveValue('Mi viaje');

  await app.getByRole('button', { name: 'Tus viajes' }).click();
  await app.getByRole('button', { name: 'Abrir un link' }).click();
  await app.getByLabel('O pegalo a mano').fill('hola');
  await app.getByRole('button', { name: 'Abrir', exact: true }).click();
  await expect(app.getByText('El link está incompleto o dañado')).toBeVisible();
});

test('a damaged link says so', async ({ page }) => {
  await page.goto('./#viaje=nada');
  await expect(page.getByText('El link está incompleto o dañado')).toBeVisible();
});

test('back closes a place, then leaves the trip', async ({ page }) => {
  await newTrip(page);
  await page.getByRole('tab', { name: 'Qué hacer' }).click();
  await page.locator('wishes-view li .what').first().click();
  await expect(page.locator('place-card')).toBeVisible();
  await page.goBack();
  await expect(page.locator('wishes-view')).toBeVisible();
});

test('speaks English when asked', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Ajustes' }).click();
  await page.getByRole('button', { name: 'English' }).click();
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: 'New trip' })).toBeVisible();
});

test('works with no network after a first visit', async ({ page, context, browserName }) => {
  // Playwright's WebKit can't go offline with a service worker in charge.
  test.skip(browserName === 'webkit');
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  // The worker is in charge from the second load, and keeps the data it fetches.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Nuevo viaje' })).toBeVisible();
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await newTrip(page);
  await expect(page.getByText('Ningún día pasa de 8 h al volante')).toBeVisible();
});

test('the car is set with the driving, and decides fill-ups and costs', async ({ page }) => {
  await newTrip(page);
  const fills = page.locator('itinerary-view .badge', { hasText: 'Cargar' });
  const range = page.getByLabel('Autonomía con el tanque lleno');
  const setUp = async () => {
    await page.getByRole('button', { name: 'Cambiar', exact: true }).click();
    await page.getByRole('tab', { name: 'Manejo' }).click();
  };
  const save = () => page.getByRole('button', { name: 'Guardar', exact: true }).click();
  const consumption = async () => {
    await page.getByRole('tab', { name: 'Gastos' }).click();
    const value = await page.getByLabel(/cada 100 km/).inputValue();
    await page.getByRole('tab', { name: 'Itinerario' }).click();
    return value;
  };
  expect(await consumption()).toBe('5,7');

  await setUp();
  await expect(page.getByLabel('Auto', { exact: true })).toHaveValue('toyota-corolla-hybrid');
  await expect(range).toHaveValue('750');
  await range.fill('250');
  await save();
  await expect(fills.first()).toBeVisible();
  const short = await fills.count();
  // 43 litres that last 250 km.
  expect(await consumption()).toBe('17,2');

  await setUp();
  await page.getByRole('button', { name: 'Volver a 750 km' }).click();
  await expect(range).toHaveValue('750');
  await page.getByLabel('Auto', { exact: true }).selectOption('toyota-hilux');
  await expect(range).toHaveValue('860');
  await save();
  await expect.poll(() => fills.count()).toBeLessThan(short);
  expect(await consumption()).toBe('9,2');
});
