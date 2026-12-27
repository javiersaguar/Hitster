import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { Mesa, prepare } from './mesa';

test('cartas de ventaja y pista del año, y la revancha las conserva', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await prepare(page);
  const mesa = new Mesa(page);
  await page.goto('/#/nueva');
  await page.getByLabel('Equipo 1', { exact: true }).fill('Peques');
  await page.getByLabel('Equipo 2', { exact: true }).fill('Mayores');
  const head = page.getByRole('group', { name: 'Ventaja de Peques' });
  await expect(head.getByRole('button', { name: 'Una carta menos' })).toBeDisabled();
  for (let i = 0; i < 3; i++) await head.getByRole('button', { name: 'Una carta más' }).click();
  await expect(head).toContainText('+3 cartas de ventaja');
  // Si la meta baja, la ventaja se recorta para que nadie empiece habiendo ganado.
  await page.getByLabel('Para ganar').fill('4');
  await expect(head).toContainText('+2 cartas de ventaja');
  await expect(head.getByRole('button', { name: 'Una carta más' })).toBeDisabled();
  await page.getByLabel('Para ganar').fill('5');
  await page.getByLabel('Jugar con pistas').check();
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/ventaja-mesa.png`, fullPage: true });
  await mesa.button('Empezar').click();
  await expect(mesa.button('Empezar turno')).toBeVisible();
  expect(await mesa.score('Peques')).toEqual({ cards: 4, tokens: 2 });
  expect(await mesa.score('Mayores')).toEqual({ cards: 1, tokens: 2 });

  await mesa.button('Empezar turno').click();
  const team = (await page.locator('.placa b').textContent())!;
  await expect(mesa.button(/^Pista del año/)).toBeDisabled();
  await mesa.listen();
  await expect(mesa.button(/^Pista del año/)).toBeEnabled();
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/pista-antes.png` });
  await mesa.button(/^Pista del año/).click();
  await expect(page.locator('.pista-anio')).toContainText('Ese mismo año…');
  await expect(mesa.button(/^Pista del año/)).toHaveCount(0);
  // Tiene que leerse sobre su recuadro claro, cuando el telón del turno se ha ido del todo.
  await expect(async () => {
    const { violations } = await new AxeBuilder({ page }).include('.pista-anio').withRules(['color-contrast']).analyze();
    expect(violations).toEqual([]);
  }).toPass({ timeout: 10_000 });
  expect((await mesa.score(team)).tokens).toBe(1);
  const { year, title } = await mesa.song();
  await expect(page.locator('.pista-anio')).not.toContainText(String(year));
  await expect(page.locator('.pista-anio')).not.toContainText(title);
  if (process.env.FOTOS) {
    const size = page.viewportSize()!;
    for (const [width, height] of [[1920, 1080], [1180, 820], [1366, 768], [390, 780], [780, 390]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${process.env.FOTOS}/pista-${width}.png` });
    }
    await page.setViewportSize(size);
  }

  // Recargar no pierde la pista pagada.
  const clue = (await page.locator('.pista-anio').textContent())!;
  await page.reload();
  await expect(page.locator('.pista-anio')).toHaveText(clue);
  await mesa.place(await mesa.gap(false));
  await mesa.reveal();
  await expect(page.locator('.resultado-fichas')).toContainText('por la pista del año');
  // Con la ficha del artista y el título ya vuelve a tener para comprar la última.
  await mesa.button(/^Sumar 1 ficha/).click();
  await mesa.button('Aceptar').click();
  await mesa.buy('Peques');
  await mesa.button('Revancha').click();
  await expect(page.getByRole('group', { name: 'Ventaja de Peques' })).toContainText('+3 cartas de ventaja');
  await expect(page.getByLabel('Jugar con pistas')).toBeChecked();
  expect(errors).toEqual([]);
});
