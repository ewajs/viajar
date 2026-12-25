import { expect, test, type Page } from '@playwright/test';

// The days in hours: what one would like to do, when one gets to each place, one's own plans.
test.use({ locale: 'es-AR' });

/** A trip to Córdoba's hills, where there's plenty to do from each stop. */
async function hills(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Nuevo viaje' }).click();
  await page.getByRole('tab', { name: 'Dónde' }).click();
  await page.getByRole('button', { name: 'Córdoba y las sierras' }).click();
  await page.getByRole('button', { name: 'Ver propuestas' }).click();
  await page.getByRole('button', { name: 'Elegir este viaje' }).click();
  await expect(page.getByRole('tab', { name: 'Itinerario' })).toBeVisible();
}

test('what one would like to do becomes days', async ({ page }) => {
  await hills(page);
  await page.getByRole('button', { name: '¿Qué les gustaría hacer?' }).click();
  const ideas = page.locator('wishes-view li');
  const name = (await ideas.first().locator('b').textContent())!.trim();
  await ideas.first().getByRole('button', { name: /: Sí$/ }).click();
  await ideas
    .nth(1)
    .getByRole('button', { name: /: Quizá$/ })
    .click();
  await page.getByRole('button', { name: /^Armar los días/ }).click();
  await expect(page.getByText('Días armados')).toBeVisible();
  // It says which day it got.
  await expect(ideas.first().locator('.badge').last()).toHaveText(/\d/);
  await page.getByRole('tab', { name: 'Itinerario' }).click();
  await expect(page.locator('itinerary-view')).toContainText(name);
});

test('a drive says when one gets to each place, from when one leaves', async ({ page }) => {
  await hills(page);
  await page.locator('itinerary-view .facts').first().click();
  const drive = page.locator('itinerary-view day-timeline');
  await expect(drive).toContainText('Almuerzo en');
  const arrival = drive.locator('.arrive .time');
  // Not innerText: it's empty until the fold has opened.
  const usual = (await arrival.textContent())!.trim();
  expect(usual).toMatch(/^\d+:\d\d$/);
  await drive.getByLabel('Salimos a las').fill('07:00');
  await expect(page.getByText('Hora de salida cambiada')).toBeVisible();
  await expect(arrival).not.toHaveText(usual);
  // It's kept, and undone in a tap.
  await page.reload();
  await page.locator('itinerary-view .facts').first().click();
  await expect(drive.getByLabel('Salimos a las')).toHaveValue('07:00');
  await drive.getByRole('button', { name: 'Que lo calcule la app' }).click();
  await expect(arrival).toHaveText(usual);
});

test('a dinner has its hour, and the day goes around it', async ({ page }) => {
  await hills(page);
  await page.locator('itinerary-view .title').first().click();
  await page.locator('itinerary-view .days button').nth(1).click();
  const day = page.locator('days-view .day.on');
  await day.getByRole('button', { name: 'Sumar algo nuestro' }).click();
  await day.getByLabel('Qué', { exact: true }).fill('Asado');
  await day.getByRole('button', { name: 'Sumar', exact: true }).click();
  await expect(day.locator('.own')).toContainText('Asado');
  await expect(day.locator('.own .time')).toHaveText('21:00');
  // Setting a visit's hour moves when one leaves.
  const visit = day.locator('button.time').first();
  if (await visit.count()) {
    await visit.click();
    await day.getByLabel('Empieza a las').fill('16:00');
    await expect(day.locator('button.time.set')).toHaveText('16:00');
  }
  await day.getByRole('button', { name: 'Sacar Asado' }).click();
  await expect(day.locator('.own')).toHaveCount(0);
});
