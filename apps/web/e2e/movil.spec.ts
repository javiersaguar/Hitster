import { expect, test } from '@playwright/test';
import { fillLine, Mesa, prepare } from './mesa';

/** Alto útil con las barras del navegador a la vista. */
const PHONES = [
  { name: 'vertical', width: 360, height: 580 },
  { name: 'apaisado', width: 750, height: 340 },
];

for (const { name, width, height } of PHONES) {
  test(`en un móvil ${name} el turno cabe entero y solo se desliza la línea`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await prepare(page);
    const mesa = new Mesa(page);
    await mesa.create(['Los Martes', 'Cara Dura']);
    await fillLine(page, 1);
    await mesa.button('Empezar turno').click();
    await expect(mesa.button(/^Escuchar: /)).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.guia .carta-oculta')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Confirmar', exact: true })).toBeInViewport({ ratio: 1 });
    const rest = await page.evaluate(() => {
      const root = document.documentElement;
      return { x: root.scrollWidth - root.clientWidth, y: root.scrollHeight - root.clientHeight };
    });
    expect(rest).toEqual({ x: 0, y: 0 });

    // El último sitio está fuera de la vista: arrastrar hasta el borde lo acerca.
    const card = (await page.locator('.guia .carta-oculta').boundingBox())!;
    const line = page.locator('.linea-pista');
    const box = (await line.boundingBox())!;
    await page.mouse.move(card.x + 40, card.y + 20);
    await page.mouse.down();
    await page.mouse.move(box.x + 80, box.y + box.height - 10, { steps: 6 });
    await expect.poll(() => line.evaluate((el) => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(2);
    await page.mouse.up();
    await expect(mesa.gaps().last()).toBeChecked();

    // Para decidir el HITSTER se ven a la vez los botones y la carta puesta, aunque la línea sea larga.
    await mesa.listen();
    await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(page.getByRole('heading', { name: '¿HITSTER?' })).toBeVisible();
    await expect(page.locator('.hueco-puesta')).toBeInViewport({ ratio: 0.99 });
    await expect(mesa.button(/^Sí, HITSTER/)).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'No', exact: true })).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: height, height: width });
    await expect(page.locator('.hueco-puesta')).toBeInViewport({ ratio: 0.99 });
  });
}

test('el juego ocupa toda la pantalla con un botón y sale con el mismo', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Pantalla completa', exact: true }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
  await page.getByRole('button', { name: 'Salir de pantalla completa' }).click();
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false);
});
