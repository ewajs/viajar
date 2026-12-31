import { expect, test, type BrowserContext } from '@playwright/test';

// Google's search under ours, with a pretend Google: its real one needs our address and a quota.
// No service worker, as in together.spec.ts.
test.use({ locale: 'es-AR', serviceWorkers: 'block' });

/** Two components that behave as Google's: they load, and tell which place was chosen. */
const GOOGLE = `
class Search extends HTMLElement {
  connectedCallback() {
    const text = this.querySelector('gmp-place-text-search-request').textQuery;
    this.places = text.includes('nada') ? [] : [{ id: window.ours }, { id: 'ChIJ-somewhere-we-lack' }];
    this.places.forEach((place, i) => {
      const b = document.createElement('button');
      b.textContent = 'Google ' + (i ? 'de afuera' : 'nuestro');
      b.onclick = () => this.dispatchEvent(Object.assign(new Event('gmp-select'), { place }));
      this.append(b);
    });
    setTimeout(() => this.dispatchEvent(new Event('gmp-load')));
  }
}
class Details extends HTMLElement {
  connectedCallback() {
    this.append('Ficha de ' + this.querySelector('gmp-place-details-place-request').place);
    setTimeout(() => this.dispatchEvent(new Event('gmp-load')));
  }
}
customElements.define('gmp-place-search', Search);
customElements.define('gmp-place-details', Details);
viajarGoogle();`;

const pretend = async (context: BrowserContext, answers = true) => {
  const missed: string[] = [];
  await context.route('https://maps.googleapis.com/**', (route) =>
    answers ? route.fulfill({ contentType: 'text/javascript', body: GOOGLE }) : route.abort(),
  );
  await context.route('https://viajar-api.ezequielwajs.com/**', (route) => {
    missed.push(new URL(route.request().url()).pathname);
    return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
  });
  return missed;
};

test('Google finds what we lack, and our page opens for what we have', async ({
  page,
  context,
}) => {
  const missed = await pretend(context);
  await page.goto('./');
  await page.evaluate(async () => {
    const response = await fetch('data/google.json');
    const { places } = (await response.json()) as { places: Record<string, string> };
    Object.assign(window, { ours: places['mina-clavero'] });
  });
  await page.getByRole('button', { name: 'Explorar el mapa' }).click();
  await page.getByLabel('Buscar un lugar').fill('mina clavero');
  await page.getByRole('button', { name: 'Google de afuera' }).click();
  await expect(page.getByText('Ficha de ChIJ-somewhere-we-lack')).toBeVisible();
  await expect.poll(() => missed).toEqual(['/v1/misses/ChIJ-somewhere-we-lack']);
  await page.locator('google-dialog').getByRole('button', { name: 'Cerrar' }).click();

  await page.getByRole('button', { name: 'Google nuestro' }).click();
  await expect(page.locator('place-card').getByText('Mina Clavero').first()).toBeVisible();
  await page.getByRole('button', { name: 'Opiniones, fotos y horarios en Google' }).click();
  await expect(page.getByText('Ficha de ChIJ')).toBeVisible();
  expect(missed).toHaveLength(1);
});

test('without Google, or with it turned off, ours is all there', async ({ page, context }) => {
  let asked = 0;
  await pretend(context, false);
  page.on('request', (request) => (asked += Number(request.url().includes('maps.googleapis'))));
  await page.goto('./');
  await page.getByRole('button', { name: 'Explorar el mapa' }).click();
  await page.getByLabel('Buscar un lugar').fill('mina clavero');
  await expect.poll(() => asked).toBe(1);
  await expect(page.locator('google-results h3')).toBeHidden();
  await expect(page.locator('places-view li').first()).toContainText('Mina Clavero');

  await page.getByRole('button', { name: 'Ajustes' }).first().click();
  await page.getByRole('checkbox', { name: /Buscar también en Google Maps/ }).uncheck();
  await page.locator('settings-dialog').getByRole('button', { name: 'Cerrar' }).click();
  await page.getByLabel('Buscar un lugar').fill('nono');
  await page.waitForTimeout(1500);
  expect(asked).toBe(1);
});
