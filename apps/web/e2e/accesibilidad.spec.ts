import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { fillLine, Mesa, prepare } from './mesa';

const EIGHT = ['Los Martes', 'Cara Dura', 'Sofá Rojo', 'La Cuarta Pata', 'Las del Fondo', 'Gente Seria', 'Ruido Blanco', 'Vermú y Vinilo'];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Sin fallos de axe, sin desplazamiento horizontal de página y con controles que se aciertan con el dedo. */
async function audit(page: Page, screen: string) {
  await page.waitForTimeout(350); // Las entradas terminan antes de medir contraste.
  const { violations } = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`), screen).toEqual([]);
  const report = await page.evaluate(() => {
    const small = [...document.querySelectorAll<HTMLElement>('button, .hueco, input:not([type=radio]), .modo')]
      .filter((el) => el.checkVisibility())
      .map((el) => ({ what: el.getAttribute('aria-label') ?? (el.textContent?.trim() || el.id), box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
      .map(({ what, box }) => `${what} ${Math.round(box.width)}x${Math.round(box.height)}`);
    return { small, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  expect.soft(report, screen).toEqual({ small: [], overflow: 0 });
}

async function everyScreen(page: Page, names: string[]) {
  await prepare(page, { script: names.map((_, i) => `demo-${String(8 + i * 7).padStart(2, '0')}`) });
  const mesa = new Mesa(page);
  await page.goto('/');
  await page.waitForTimeout(2_600); // La primera carta de la portada cae y descubre su año.
  await audit(page, 'inicio');
  await mesa.create(names);
  await audit(page, 'entre turnos');
  await mesa.button(/^Comprar carta.*Los Martes$/).click();
  await audit(page, 'compra');
  await page.getByRole('alertdialog').getByRole('button', { name: /^Comprar/ }).click();
  await expect(page.getByRole('alertdialog')).toBeHidden();
  await mesa.button('Empezar turno').click();
  await expect(mesa.button(/^Escuchar: /)).toBeVisible();
  await audit(page, 'escucha');
  await mesa.listen();
  await mesa.gaps().first().check();
  await audit(page, 'colocación');
  await mesa.button('Confirmar posición').click();
  await audit(page, 'hitster');
  await mesa.button(/^Sí, HITSTER/).click();
  await mesa.gaps().first().check();
  await audit(page, 'desafío');
  await mesa.button(/^Confirmar HITSTER/).click();
  await mesa.reveal();
  await audit(page, 'resultado');
  await mesa.button('Opciones').click();
  await page.getByText('Simulador', { exact: true }).click();
  await audit(page, 'opciones');
}

test('cada pantalla cumple AA con tres equipos', ({ page }) => everyScreen(page, EIGHT.slice(0, 3)));

test('ocho equipos caben en 320 píxeles de ancho', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await everyScreen(page, EIGHT);
});

test('con zoom al 200 % en un portátil no se tapa la línea', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Es una prueba de escritorio.');
  await page.setViewportSize({ width: 683, height: 384 });
  await everyScreen(page, EIGHT.slice(0, 3));
});

test('la configuración y el final también cumplen AA', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await page.goto('/');
  await mesa.button('Crear partida').click();
  for (let i = 2; i < 8; i++) await mesa.button('Añadir equipo').click();
  await expect(page.getByLabel('Equipo 8', { exact: true })).toBeVisible();
  await audit(page, 'configuración');
  // Un nombre repetido se explica en su campo.
  await page.getByLabel('Equipo 1', { exact: true }).fill('Los Martes');
  await page.getByLabel('Equipo 2', { exact: true }).fill('los martes');
  await mesa.button('Empezar').click();
  await expect(page.locator('.campo-error').first()).toBeVisible();
  await audit(page, 'configuración con error');

  await mesa.create(['Los Martes', 'Cara Dura']);
  await fillLine(page, 1);
  await mesa.button(/^Comprar carta.*Los Martes$/).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^Comprar/ }).click();
  await expect(mesa.heading('Victoria de Los Martes')).toBeVisible();
  await page.waitForTimeout(700);
  await audit(page, 'final');
});

test('los avisos de audio se leen enteros', async ({ page }) => {
  await prepare(page, { mainFault: 'siempre', hintFault: 'una-vez' });
  const mesa = new Mesa(page);
  await mesa.create(EIGHT.slice(0, 2));
  await mesa.button('Empezar turno').click();
  await expect(page.getByRole('alert')).toBeVisible();
  await audit(page, 'primer fallo');
  await page.locator('.disco').click();
  await expect(mesa.button('Cambiar canción por fallo de audio')).toBeVisible();
  await audit(page, 'fallo definitivo');
  await mesa.button('Cambiar canción por fallo de audio').click();
  await mesa.listen();
  await mesa.button(/^Escuchar parte icónica/).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await audit(page, 'fallo de la pista');
});

test('con movimiento reducido el disco no gira', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepare(page, { clipMs: 3_000 });
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  await mesa.button('Empezar turno').click();
  await mesa.button(/^Escuchar: /).click();
  await expect(page.locator('.disco')).toHaveAttribute('data-estado', 'sonando');
  expect(await page.locator('.disco-surcos').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});

test('con nueve cartas se alcanzan los diez huecos', async ({ page, isMobile }) => {
  await prepare(page, { seed: 5 });
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  await fillLine(page, 2);
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await expect(mesa.gaps()).toHaveCount(10);
  for (const gap of await page.locator('.hueco').all()) {
    if (isMobile) await gap.tap();
    else await gap.click();
    await expect(gap.getByRole('radio')).toBeChecked();
  }
  if (!isMobile) {
    // En un portátil la línea entera cabe sin desplazarse.
    expect(await page.locator('.linea-pista').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  }
});
