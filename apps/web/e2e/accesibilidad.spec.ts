import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { PACKS } from '@hitster/contracts';
import { fillLine, Mesa, prepare } from './mesa';

const SIX = ['Los Martes', 'Cara Dura', 'Sofá Rojo', 'La Cuarta Pata', 'Las del Fondo', 'Gente Seria'];
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

/** Espera a que acaben las entradas en curso. Lo que se repite sin fin, como el disco, no cuenta. */
async function settled(page: Page) {
  await page.waitForTimeout(150);
  await page.evaluate(() => Promise.all(document.getAnimations()
    .filter((animation) => animation.playState === 'running' && animation.effect?.getTiming().iterations !== Infinity)
    .map((animation) => animation.finished.catch(() => undefined))));
}

/** Sin fallos de axe, sin desplazamiento horizontal de página y con controles que se aciertan con el dedo. */
async function audit(page: Page, screen: string) {
  await settled(page); // Las entradas terminan antes de medir contraste.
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
  await page.waitForTimeout(2_600); // La entrada de la portada descubre la última carta.
  await audit(page, 'inicio');
  await page.goto('/#/unirse');
  await expect(page.getByRole('alert')).toBeVisible(); // Aquí no hay cámara: se dice y se puede reintentar.
  await audit(page, 'lector');
  await page.getByRole('button', { name: 'Inicio' }).click();
  await page.getByRole('button', { name: 'Jugar en la tele' }).click();
  await expect(page.locator('.tele-qr svg')).toBeVisible();
  for (let i = 2; i < names.length; i++) await page.getByRole('button', { name: 'Añadir equipo' }).click();
  await audit(page, 'sala');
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
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await audit(page, 'hitster');
  await mesa.button(/^Sí, HITSTER/).click();
  await mesa.gaps().first().check();
  await audit(page, 'desafío');
  await mesa.button(/^Confirmar HITSTER/).click();
  await mesa.reveal();
  await audit(page, 'resultado');
}

test('cada pantalla cumple AA con tres equipos', ({ page }) => everyScreen(page, SIX.slice(0, 3)));

test('seis equipos caben en 320 píxeles de ancho', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await everyScreen(page, SIX);
});

test('con zoom al 200 % en un portátil no se tapa la línea', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Es una prueba de escritorio.');
  await page.setViewportSize({ width: 683, height: 384 });
  await everyScreen(page, SIX.slice(0, 3));
});

test('la sala con un móvil dentro cumple AA en la tele y en el móvil', async ({ page, context }) => {
  await prepare(page);
  await page.goto('/#/tele');
  const url = (await page.locator('.mandos-url').filter({ hasText: 'mando' }).textContent())!;
  const phone = await context.newPage();
  await phone.goto(`/${new URL(url).hash}`);
  await phone.getByRole('heading', { name: '¿Qué equipo sois?' }).waitFor({ timeout: 25_000 });
  await audit(phone, 'elegir equipo');
  await phone.getByRole('button', { name: 'Equipo 1' }).click();
  await expect(page.locator('.tele-equipos li').first()).toContainText('1 móvil');
  await audit(page, 'sala con móvil');
  await phone.getByLabel('Nombre del equipo').fill('Equipo 2');
  await audit(phone, 'nombre repetido');
});

test('la configuración y el final también cumplen AA', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await page.goto('/');
  await mesa.button('Crear partida').click();
  for (let i = 2; i < 6; i++) await mesa.button('Añadir equipo').click();
  await expect(page.getByLabel('Equipo 6', { exact: true })).toBeVisible();
  await expect(page.getByText('Seis equipos es el máximo.')).toBeVisible();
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

test('todas las paletas se leen en todas las pantallas', async ({ page }) => {
  test.slow();
  await prepare(page);
  const mesa = new Mesa(page);
  const everyPalette = async (screen: string) => {
    await settled(page);
    for (const pack of PACKS) {
      await page.evaluate((id) => { document.documentElement.dataset.paquete = id; }, pack);
      await settled(page);
      const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
      expect.soft(violations.flatMap((v) => v.nodes.map((n) => String(n.target))), `${pack}, ${screen}`).toEqual([]);
    }
  };
  await page.goto('/');
  await mesa.button('Crear partida').click();
  await everyPalette('configuración');
  await mesa.create(SIX.slice(0, 2));
  await everyPalette('entre turnos');
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.gaps().first().check();
  await everyPalette('colocación');
  await page.getByRole('button', { name: 'Confirmar', exact: true }).click();
  await everyPalette('hitster');
  await mesa.button(/^Sí, HITSTER/).click();
  await mesa.gaps().last().check();
  await mesa.button(/^Confirmar HITSTER/).click();
  await mesa.reveal();
  await everyPalette('resultado');
});

test('los avisos de audio se leen enteros', async ({ page }) => {
  await prepare(page, { mainFault: 'siempre', hintFault: 'una-vez' });
  const mesa = new Mesa(page);
  await mesa.create(SIX.slice(0, 2));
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
