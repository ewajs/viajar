import { expect, test, type Page } from '@playwright/test';

// What the map shows at each moment, and how it answers to the lists beside it.
test.use({ locale: 'es-AR' });

async function newTrip(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('tab', { name: 'Dónde' }).click();
  await page.getByRole('button', { name: 'Donde sea' }).click();
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  await page.getByRole('button', { name: 'Elegir este viaje' }).click();
  await expect(page.locator('.vm-stop').first()).toBeAttached();
}
const offered = (page: Page) => page.locator('.vm-place:not([hidden])');

test('the itinerary shows only the trip, until more is asked for', async ({ page }) => {
  await newTrip(page);
  await expect(offered(page)).toHaveCount(0);
  await expect(page.locator('.vm-fuel')).toHaveCount(0);
  await page.getByRole('button', { name: 'Qué mostrar en el mapa' }).click();
  await page.getByRole('checkbox', { name: 'Más lugares para conocer' }).check();
  await expect(offered(page).first()).toBeAttached();
  await page.getByRole('checkbox', { name: 'Estaciones de servicio' }).check();
  await expect(page.locator('.vm-fuel').first()).toBeAttached();
});

test('opening a stop goes there, and leaves the rest faded', async ({ page }) => {
  await newTrip(page);
  const stops = page.locator('.vm-stop');
  await page.locator('itinerary-view .title').first().click();
  await expect(page.locator('.vm-stop.is-faded').first()).toBeAttached();
  await expect(stops.first()).not.toHaveClass(/is-faded/);
  await page.locator('itinerary-view .title').first().click();
  await expect(page.locator('.is-faded')).toHaveCount(0);
});

test('a place on the map says what it is before opening', async ({ page, isMobile }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Explorar el mapa' }).click();
  const marker = page.locator('.vm-place:not([hidden]):not(.is-dot)').first();
  await expect(marker).toBeAttached();
  // It may still be settling after the frame changed.
  await page.waitForTimeout(1500);
  const name = (await marker.getAttribute('aria-label'))!;
  const peek = page.locator('place-peek button');
  if (isMobile) {
    await marker.tap();
    await expect(peek).toContainText(name);
    await peek.tap();
  } else {
    await marker.hover();
    await expect(peek).toContainText(name);
    await marker.click();
  }
  await expect(page.locator('place-card')).toContainText(name);
  await expect(peek).toHaveCount(0);
});

test('fills up at the brands one chooses', async ({ page }) => {
  await newTrip(page);
  await page.getByRole('button', { name: 'Cambiar', exact: true }).click();
  await page.getByRole('tab', { name: 'Manejo' }).click();
  await page.getByLabel('Autonomía con el tanque lleno').fill('400');
  const brand = page.locator('car-form').getByRole('button', { name: 'Shell' });
  await brand.click();
  await expect(brand).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  // Each fill-up is a Shell, or the note says there's none within reach.
  const fills = page.locator('itinerary-view .facts', { hasText: 'cargar' });
  await expect(fills.first()).toBeVisible();
  await fills.first().click();
  await expect(page.locator('itinerary-view .road')).toContainText(
    /Cargá en\s+Shell|No llegás a otra Shell/,
  );
});
