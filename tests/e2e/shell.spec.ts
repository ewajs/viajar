import { expect, test, type Page } from '@playwright/test';

// The app in a real browser, in Spanish, from the first visit to a shared trip.
test.use({ locale: 'es-AR' });

/** Any uncaught error fails the test that caused it. */
test.beforeEach(({ page }) => {
  page.on('pageerror', (error) => {
    throw error;
  });
});

async function newTrip(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('button', { name: 'Donde sea' }).click();
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  await page.getByRole('button', { name: 'Elegir este viaje' }).click();
  await expect(page.getByRole('tab', { name: 'Itinerario' })).toBeVisible();
}
const title = (page: Page) => page.getByLabel('Nombre del viaje');

test('from a request to a trip that keeps to the limits', async ({ page }) => {
  await newTrip(page);
  await expect(page.getByText('Ningún día pasa de 8 h al volante')).toBeVisible();
  await expect(title(page)).not.toHaveValue('');
});

test('a change can be undone, and survives a reload', async ({ page }) => {
  await newTrip(page);
  const nights = page.locator('itinerary-view .nights b').first();
  const before = await nights.innerText();
  await page.getByRole('button', { name: 'Una noche más' }).first().click();
  await expect(nights).not.toHaveText(before);
  const after = await nights.innerText();
  await page.reload();
  await expect(nights).toHaveText(after);
  await page.getByRole('button', { name: 'Una noche menos' }).first().click();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(nights).toHaveText(after);
});

test('a shared link adds a trip and leaves the others alone', async ({ page, browser }) => {
  await newTrip(page);
  await title(page).fill('Mi viaje');
  await title(page).press('Enter');
  // What the share button would send, caught before it leaves.
  await page.evaluate(() => {
    const catchLink = (url: string) => {
      document.title = url;
      return Promise.resolve();
    };
    Object.defineProperty(navigator, 'share', {
      value: ({ url }: ShareData) => catchLink(url!),
    });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: catchLink } });
  });
  await page.getByRole('button', { name: 'Compartir' }).click();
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

test('a damaged link says so', async ({ page }) => {
  await page.goto('./#viaje=nada');
  await expect(page.getByText('El link está incompleto o dañado')).toBeVisible();
});

test('back closes a place, then leaves the trip', async ({ page }) => {
  await newTrip(page);
  await page.getByRole('tab', { name: 'Lugares' }).click();
  await page.locator('places-view li .open').first().click();
  await expect(page.locator('place-card')).toBeVisible();
  await page.goBack();
  await expect(page.locator('places-view')).toBeVisible();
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
