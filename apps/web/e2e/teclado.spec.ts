import { expect, test, type Page } from '@playwright/test';
import { Mesa, prepare } from './mesa';

/** Tabula hasta llegar al control, como haría alguien sin ratón. */
async function tabTo(page: Page, name: RegExp) {
  for (let i = 0; i < 40; i++) {
    const label = await page.evaluate(() => {
      const el = document.activeElement;
      return (el?.getAttribute('aria-label') ?? el?.textContent ?? '').trim();
    });
    if (name.test(label)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`El tabulador no llega a ${name}`);
}

test('una ronda completa solo con el teclado', async ({ page }) => {
  await prepare(page, { script: ['demo-08', 'demo-34', 'demo-36', 'demo-19'] });
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);

  await tabTo(page, /^Comprar carta.*Los Martes$/);
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  await tabTo(page, /^Comprar\s?2/);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await tabTo(page, /^Empezar turno/);
  await page.keyboard.press('Enter');

  await tabTo(page, /^Escuchar: /);
  await page.keyboard.press('Space');
  await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible();

  // Entra en la línea por el primer hueco y la recorre con las flechas.
  await tabTo(page, /^Antes de 1963/);
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Entre 1963 y 1994' })).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('radio', { name: 'Después de 1994' })).toBeChecked();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('status').filter({ hasText: 'entre 1963 y 1994' })).toBeVisible();
  await tabTo(page, /^Confirmar posición/);
  await page.keyboard.press('Enter');

  await expect(mesa.heading('¿HITSTER?')).toBeVisible();
  await tabTo(page, /^Sí, HITSTER/);
  await page.keyboard.press('Enter');
  await tabTo(page, /^Antes de 1963/);
  await page.keyboard.press('Space');
  await tabTo(page, /^Confirmar HITSTER/);
  await page.keyboard.press('Enter');
  await expect(mesa.heading('Carta para Los Martes')).toBeVisible();
  await tabTo(page, /^Aceptar/);
  await page.keyboard.press('Enter');
  await expect(mesa.button('Empezar turno')).toBeVisible();
});

test('los diálogos se cierran con Escape y devuelven el foco', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  await tabTo(page, /^Reglas/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(mesa.button('Reglas')).toBeFocused();
});
