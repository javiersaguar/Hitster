import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { prepare } from './mesa';

const PEOPLE = ['Ana', 'Luis', 'Marta', 'Pau', 'Eva'];

test('la ruleta reparte a la gente por turnos y los equipos se quedan puestos', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const photo = async (name: string) => {
    if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/${name}.png` });
  };
  await prepare(page);
  await page.goto('/#/nueva');
  await page.getByRole('button', { name: 'Sortear equipos' }).click();
  const dialog = page.getByRole('dialog', { name: 'Sortear equipos' });
  const wheel = dialog.getByRole('button', { name: 'Girar la ruleta' });
  const status = dialog.getByRole('status');
  const teams = dialog.locator('.sorteo-equipos li');
  await expect(wheel).toHaveAttribute('aria-disabled', 'true');

  // De uno en uno con Intro, o varios con comas.
  const input = dialog.getByLabel('Quién juega');
  await input.fill('Ana');
  await input.press('Enter');
  await expect(input).toBeFocused();
  await input.fill('Luis, Marta, Pau, Eva, Tito, ana');
  await dialog.getByRole('button', { name: 'Meter' }).click();
  await expect(dialog.getByRole('alert')).toContainText('ana ya está');
  await dialog.getByRole('button', { name: 'Sacar a Tito' }).click();
  await expect(dialog.getByRole('heading', { name: 'En la ruleta: 5' })).toBeVisible();
  await page.waitForTimeout(400);
  await photo('ruleta-lista');
  // Los nombres pintados en la ruleta se leen en la lista: el botón solo se llama por lo que hace.
  const { violations } = await new AxeBuilder({ page }).include('.dialogo').disableRules(['label-content-name-mismatch']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);

  const out: string[] = [];
  for (let i = 0; i < PEOPLE.length; i++) {
    await expect(status).toContainText(i ? 'va con' : 'Toca Equipo 1');
    await wheel.click();
    await expect(status).toContainText('¿Quién va con');
    if (i === 1) await photo('ruleta-gira');
    await expect(status).toContainText(`va con Equipo ${(i % 2) + 1}`, { timeout: 10_000 });
    await expect(status).not.toContainText('¿');
    const name = (await status.textContent())!.split(' va con ')[0]!;
    await expect(teams.nth(i % 2)).toContainText(name);
    // La flecha, a la derecha, señala a quien ha salido.
    const pointed = await page.evaluate(() => {
      const box = document.querySelector('.ruleta svg')!.getBoundingClientRect();
      const at = document.elementsFromPoint(box.left + box.width * 0.75, box.top + box.height / 2);
      return at.map((el) => el.closest('.ruleta-sector')?.textContent).find(Boolean);
    });
    expect(pointed).toBe(name);
    if (i === 1) await photo('ruleta-sale');
    out.push(name);
    if (i === 2) {
      // Cerrar a medias no pierde lo que ya ha salido.
      await dialog.getByRole('button', { name: 'Cerrar' }).click();
      await page.getByRole('button', { name: 'Sortear equipos' }).click();
      await expect(teams.first()).toContainText(`${out[0]}, ${out[2]}`);
      await expect(status).toContainText('Toca Equipo 2');
      await wheel.click();
      await expect(status).toContainText('va con Equipo 2', { timeout: 10_000 });
      await expect(status).not.toContainText('¿', { timeout: 10_000 });
      out.push((await status.textContent())!.split(' va con ')[0]!);
      i += 1;
    }
  }
  expect([...out].sort()).toEqual([...PEOPLE].sort());
  await page.waitForTimeout(2_000);
  await photo('ruleta-fin');
  await dialog.getByRole('button', { name: 'Usar estos equipos' }).click();
  await expect(dialog).toBeHidden();
  const rows = page.locator('.config-equipos li');
  await expect(rows.first()).toContainText([out[0], out[2], out[4]].join(', '));
  await expect(rows.nth(1)).toContainText([out[1], out[3]].join(', '));
  await photo('ruleta-mesa');
  expect(errors).toEqual([]);
});

test('en la sala de la tele, con treinta personas y tres equipos', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' }); // Sin girar: el reparto es el mismo.
  await prepare(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Jugar en la tele' }).click();
  await page.getByRole('button', { name: 'Añadir equipo' }).click();
  await page.getByRole('button', { name: 'Sortear equipos' }).click();
  await page.getByLabel('Quién juega').fill(Array.from({ length: 30 }, (_, i) => `Persona ${i + 1}`).join(','));
  await page.getByRole('button', { name: 'Meter' }).click();
  for (const [width, height] of [[1920, 1080], [1180, 820], [390, 780]] as const) {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(300);
    if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/ruleta-${width}.png` });
    expect(await page.evaluate(() => document.querySelector('.dialogo')!.scrollWidth - document.querySelector('.dialogo')!.clientWidth)).toBe(0);
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  const counter = page.locator('.sorteo-lado h3');
  for (let left = 29; left > 0; left--) {
    await page.getByRole('button', { name: 'Girar la ruleta' }).click();
    await expect(counter).toHaveText(`En la ruleta: ${left}`);
  }
  await page.getByRole('button', { name: 'Girar la ruleta' }).click();
  await page.getByRole('button', { name: 'Usar estos equipos' }).click();
  const rows = page.locator('.tele-equipos li');
  for (let i = 0; i < 3; i++) await expect(rows.nth(i).locator('.tele-integrantes')).toHaveText(/^(Persona \d+(, )?){10}$/);
  if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/ruleta-tele.png` });
  await page.getByRole('button', { name: 'Elegir canciones' }).click();
  await expect(page.locator('.config-equipos .integrantes')).toHaveCount(3);
});
