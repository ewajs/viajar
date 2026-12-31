import { expect, test, type BrowserContext, type Page } from '@playwright/test';

// Two people, each with their own browser, planning the same trip.
// No service worker: in WebKit what goes through one can't be answered from here.
test.use({ locale: 'es-AR', serviceWorkers: 'block' });

/** What server/trips.ts does, in memory: the tests never touch the real one. */
function fakeServer() {
  const trips = new Map<string, { version: number; data: string }>();
  let requests = 0;
  /** Answers that browser, while its `signal.on`. */
  const serve = async (context: BrowserContext) => {
    const signal = { on: true };
    await context.route('https://viajar-api.ezequielwajs.com/**', async (route) => {
      requests++;
      if (!signal.on) return route.abort();
      const request = route.request();
      const url = new URL(request.url());
      const headers = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'content-type',
        'access-control-allow-methods': 'GET, PUT',
      };
      const answer = (status: number, body?: unknown) =>
        route.fulfill({ status, headers, body: body ? JSON.stringify(body) : '' });
      const now = trips.get(url.pathname);
      if (request.method() === 'OPTIONS') return answer(204);
      if (request.method() === 'GET') {
        if (!now) return answer(404);
        return now.version === Number(url.searchParams.get('after'))
          ? answer(204)
          : answer(200, now);
      }
      const { base, data } = request.postDataJSON() as { base: number; data: string };
      if (base !== (now?.version ?? 0)) return answer(now ? 409 : 404, now);
      trips.set(url.pathname, { version: base + 1, data });
      return answer(200, { version: base + 1 });
    });
    return signal;
  };
  return { serve, trips, asked: () => requests };
}

async function newTrip(page: Page, name: string) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('tab', { name: 'Dónde' }).click();
  await page.getByRole('button', { name: 'Donde sea' }).click();
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  await page.getByRole('button', { name: 'Elegir este viaje' }).click();
  await rename(page, name);
}
const title = (page: Page) => page.getByLabel('Nombre del viaje');
async function rename(page: Page, name: string) {
  await title(page).fill(name);
  await title(page).press('Enter');
}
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
/** As when the phone comes back to the app: it asks right away instead of in a few seconds. */
const lookAgain = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));

test('two people plan the same trip', async ({ page, context, browser }) => {
  test.slow(); // Two apps, each with its map.
  const server = fakeServer();
  await server.serve(context);
  await newTrip(page, 'El viaje');
  // Nothing leaves the phone until it's asked for.
  expect(server.asked()).toBe(0);
  await catchLinks(page);
  await page.getByRole('button', { name: 'Compartir', exact: true }).click();
  await page.getByRole('button', { name: 'Empezar a planear juntos' }).click();
  await page.getByRole('button', { name: 'Mandar la invitación' }).click();
  await expect(page).toHaveTitle(/#juntos=[\w-]{22}$/);
  const link = await page.title();

  const theirs = await browser.newContext({ locale: 'es-AR', serviceWorkers: 'block' });
  const signal = await server.serve(theirs);
  const other = await theirs.newPage();
  await other.goto(link);
  await expect(other.getByText('Te invitaron a planear un viaje')).toBeVisible();
  await other.getByRole('button', { name: 'Planear juntos' }).click();
  await expect(title(other)).toHaveValue('El viaje');

  await rename(other, 'Nuestro viaje');
  await expect.poll(() => [...server.trips.values()][0]?.version).toBe(2);
  await lookAgain(page);
  await expect(title(page)).toHaveValue('Nuestro viaje');
  await expect(page.getByText('Llegaron cambios al viaje')).toBeVisible();

  // Without signal one can go on, and it's put together afterwards.
  signal.on = false;
  await other.locator('itinerary-view .title').first().click();
  const nights = (p: Page) => p.locator('itinerary-view .nights b').first();
  await other.getByRole('button', { name: 'Una noche más' }).first().click();
  const more = await nights(other).innerText();
  await rename(page, 'Nuestro gran viaje');
  await expect.poll(() => [...server.trips.values()][0]?.version).toBe(3);
  signal.on = true;
  await lookAgain(other);
  await expect(title(other)).toHaveValue('Nuestro gran viaje');
  await expect.poll(() => [...server.trips.values()][0]?.version).toBe(4);
  await lookAgain(page);
  await page.locator('itinerary-view .title').first().click();
  await expect(nights(page)).toHaveText(more);

  // Leaving can be undone.
  await page.getByRole('button', { name: 'Lo planean juntos' }).click();
  await page.getByRole('button', { name: 'Seguir por mi cuenta' }).click();
  await expect(page.getByRole('button', { name: 'Compartir', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(page.getByRole('button', { name: 'Lo planean juntos' })).toBeVisible();

  // The link again goes straight to the trip instead of adding it twice.
  await other.goto('about:blank');
  await other.goto(link);
  await expect(title(other)).toHaveValue('Nuestro gran viaje');
  await other.getByRole('button', { name: 'Tus viajes' }).click();
  await expect(other.locator('trips-view li')).toHaveCount(1);
  await expect(other.getByText('Lo planean juntos')).toBeVisible();
});

test('says so when it can’t connect, and the trip stays as it was', async ({ page, context }) => {
  await context.route('https://viajar-api.ezequielwajs.com/**', (route) => route.abort());
  await newTrip(page, 'El viaje');
  await page.getByRole('button', { name: 'Compartir', exact: true }).click();
  await page.getByRole('button', { name: 'Empezar a planear juntos' }).click();
  await expect(page.getByText('Probá de nuevo cuando tengas señal')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Empezar a planear juntos' })).toBeEnabled();
  await page.goto('about:blank');
  await page.goto(`./#juntos=${'a'.repeat(22)}`);
  await expect(page.getByText('No nos pudimos conectar')).toBeVisible();
});
