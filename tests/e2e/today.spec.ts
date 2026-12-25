import { expect, test, type Page } from '@playwright/test';

// The trip while it's happening, with the weather made up and the clock moved to its dates.
// WebKit doesn't let a test answer what goes through a service worker.
test.use({ locale: 'es-AR', serviceWorkers: 'block' });

const plusDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** Every place gets `days(i)`, counting from `start`. */
async function weather(
  page: Page,
  start: string,
  days: (i: number) => { code: number; rain: number; gusts: number },
) {
  const all = Array.from({ length: 16 }, (_, i) => days(i));
  await page.context().route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({
      json: {
        daily: {
          time: all.map((_, i) => plusDays(start, i)),
          weather_code: all.map((d) => d.code),
          temperature_2m_max: all.map(() => 27),
          temperature_2m_min: all.map(() => 12),
          precipitation_probability_max: all.map((d) => d.rain),
          wind_gusts_10m_max: all.map((d) => d.gusts),
        },
      },
    }),
  );
}

/** A trip chosen from the proposals, and the day it starts. */
async function newTrip(page: Page): Promise<string> {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('tab', { name: 'Dónde' }).click();
  await page.getByRole('button', { name: 'Donde sea' }).click();
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  await page.getByRole('button', { name: 'Elegir este viaje' }).click();
  await expect(page.getByRole('tab', { name: 'Itinerario' })).toBeVisible();
  return page.evaluate(() => /"start":"([\d-]+)"/.exec(Object.values(localStorage).join())![1]!);
}

const at = (page: Page, date: string) =>
  page.clock.setFixedTime(new Date(`${date}T10:00:00-03:00`));
const today = (page: Page) => page.locator('today-view');

test('on the road the app opens on today, with the weather and its warnings', async ({ page }) => {
  const start = await newTrip(page);
  await weather(page, start, () => ({ code: 95, rain: 90, gusts: 82 }));
  await at(page, start);
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Hoy' })).toHaveAttribute('aria-selected', 'true');
  await expect(today(page).getByText('Día 1 de')).toBeVisible();
  await expect(today(page).getByText('ráfagas de 82 km/h').first()).toBeVisible();
  await expect(today(page).getByText('recién consultado')).toBeVisible();
  await expect(today(page).getByRole('link', { name: 'Google Maps' })).toBeVisible();
  await expect(today(page).getByRole('heading', { name: 'Esta noche' })).toBeVisible();

  // Out of signal, hours later: the same forecast, and how old it is.
  await page.context().unroute('https://api.open-meteo.com/**');
  await page.context().route('https://api.open-meteo.com/**', (route) => route.abort());
  await page.clock.setFixedTime(new Date(`${start}T18:00:00-03:00`));
  await page.reload();
  await expect(today(page).getByText('consultado hace 8 h')).toBeVisible();
});

test('a wet day out can be changed for something that minds the rain less', async ({ page }) => {
  const start = await newTrip(page);
  await weather(page, start, () => ({ code: 65, rain: 90, gusts: 20 }));
  await at(page, start);
  await page.reload();
  const change = today(page).getByRole('button', { name: 'Cambiar', exact: true }).first();
  const next = today(page).getByRole('button', { name: 'El día siguiente' });
  const rain = today(page).getByText('Pinta para lluvia');
  await expect(today(page).getByText('Lluvia 90 %').first()).toBeVisible();
  while (!(await change.isVisible()) && (await next.isEnabled())) await next.click();
  await expect(rain).toBeVisible();
  await change.click();
  await expect(rain).toBeHidden();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(rain).toBeVisible();
});

test('before leaving, it says what’s left to do', async ({ page }) => {
  const start = await newTrip(page);
  await at(page, plusDays(start, -3));
  await page.reload();
  await page.getByRole('tab', { name: 'Hoy' }).click();
  await expect(today(page).getByText('Faltan 3 días')).toBeVisible();
  await expect(today(page).getByText('Sin reservar')).toBeVisible();
});
