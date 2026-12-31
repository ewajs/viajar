import { expect, test } from '@playwright/test';

// Google Maps links in what the traveller writes. No service worker, as in together.spec.ts.
test.use({ locale: 'es-AR', serviceWorkers: 'block' });

const SHORT = 'https://maps.app.goo.gl/AbCd1234xyz';

test('a hotel’s map link shows its name, and takes one there', async ({ page, context }) => {
  let asked = 0;
  await context.route('https://viajar-api.ezequielwajs.com/v1/links**', (route) => {
    asked++;
    expect(new URL(route.request().url()).searchParams.get('url')).toBe(SHORT);
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      json: {
        url: 'https://www.google.com/maps/place/Hoster%C3%ADa+Los+Alamos/data=!3d-31.9101!4d-64.8202',
      },
    });
  });
  await page.goto('./');
  await page.getByRole('button', { name: 'Ver un ejemplo' }).click();
  await page.locator('itinerary-view .title').first().click();
  await page.getByRole('button', { name: 'Reserva', exact: true }).click();
  // As an iPhone shares it.
  await page.getByLabel(/^Teléfono, dirección/).fill(`${SHORT}?g_st=ic`);
  await page.getByLabel(/^Teléfono, dirección/).blur();
  const link = page.locator('note-form').getByRole('link', { name: 'Hostería Los Alamos' });
  await expect(link).toHaveAttribute('href', `${SHORT}?g_st=ic`);
  await expect(page.getByRole('link', { name: 'Ir con Waze' })).toHaveAttribute(
    'href',
    /ll=-31\.9101%2C-64\.8202/,
  );
  // Known from then on, and what was written stays as it was.
  await page.reload();
  await page.locator('itinerary-view .title').first().click();
  await expect(page.locator('itinerary-view .noted').first()).toContainText('Hostería Los Alamos');
  expect(asked).toBe(1);
});
