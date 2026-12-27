import { expect, test, type Page } from '@playwright/test';
import { fillLine, Mesa, prepare } from './mesa';

declare global {
  interface Window {
    /** Lo que ha sonado fuera del disco: segundos del trozo y si va en bucle. */
    sonado: { seconds: number; loop: boolean }[];
    tictac: number;
  }
}

/** Apunta la música y el tictac, que no se ven en la página. */
const listenIn = (page: Page) =>
  page.addInitScript(() => {
    window.sonado = [];
    window.tictac = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext) window.sonado.push({ seconds: Math.round(this.buffer?.duration ?? 0), loop: this.loop });
      return start.apply(this, args);
    };
    const beep = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      if (this.type === 'square' && this.context instanceof AudioContext) window.tictac += 1;
      return beep.apply(this, args);
    };
  });

/** Pone el contador al mínimo en una partida guardada y une una tableta por equipo. */
async function table(page: Page, turnSeconds: number | null, filled = 0) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`tele: ${e.message}`));
  await listenIn(page);
  await prepare(page);
  const mesa = new Mesa(page);
  await page.goto('/#/nueva');
  await page.getByLabel('Equipo 1', { exact: true }).fill('Los Martes');
  await page.getByLabel('Equipo 2', { exact: true }).fill('Cara Dura');
  if (turnSeconds) {
    await page.getByLabel('Jugar con contador').check();
    await page.getByLabel('Para colocar la carta').fill(String(turnSeconds));
  } else {
    await page.getByLabel('Poner límite para decidirlo').check();
    await expect(page.getByLabel('Para decir sí o no')).toHaveValue('10');
    await expect(page.getByLabel('Para decir sí o no')).toHaveAttribute('min', '10');
    await expect(page.getByLabel('Para decir sí o no')).toHaveAttribute('max', '30');
    await page.getByLabel('Para decir sí o no').fill('15');
  }
  await mesa.button('Empezar').click();
  await expect(mesa.button('Empezar turno')).toBeVisible();
  if (filled) await fillLine(page, filled);
  await mesa.button(/^Mandos/).click();
  const { hash } = new URL((await page.locator('.mandos-url').textContent())!);
  const active = (await page.locator('.placa b').textContent())!;
  const rival = active === 'Los Martes' ? 'Cara Dura' : 'Los Martes';
  const [mine, theirs] = (await Promise.all([active, rival].map(async (team) => {
    const tablet = await page.context().newPage();
    await tablet.setViewportSize({ width: 1180, height: 820 });
    await listenIn(tablet);
    tablet.on('pageerror', (e) => errors.push(`${team}: ${e.message}`));
    await tablet.goto(`/${hash}`);
    await tablet.getByRole('button', { name: team }).click({ timeout: 25_000 });
    return tablet;
  }))) as [Page, Page];
  await page.keyboard.press('Escape');
  return { mesa, mine, theirs, active, rival, errors, screens: [page, mine, theirs] };
}

async function play(tablet: Page, tele: Page) {
  await tablet.getByRole('button', { name: 'Empezar turno' }).click();
  await tablet.getByRole('button', { name: /^Escuchar: / }).click();
  await expect(tele.getByRole('heading', { name: '¿Dónde va esta canción?', level: 1 })).toBeVisible({ timeout: 20_000 });
}

test('el contador se ve en la tele y en las tabletas, y al llegar a cero decide solo', async ({ page }) => {
  test.setTimeout(180_000);
  const { mine, theirs, active, rival, errors, screens } = await table(page, 20);

  // Sin colocar la carta: se pierde el turno.
  await expect(page.locator('.contador')).toHaveCount(0);
  await play(mine, page);
  for (const screen of screens) await expect(screen.getByRole('timer', { name: `Tiempo de ${active}` })).toContainText(/0:(1\d|20)/);
  for (const screen of screens) await expect(screen.locator('.borde-urgente')).toBeAttached({ timeout: 13_000 });
  if (process.env.FOTOS) for (const [i, screen] of screens.entries()) await screen.screenshot({ path: `${process.env.FOTOS}/contador-${i}.png` });
  for (const screen of screens) await expect(screen.getByText('Se acabó el tiempo')).toBeVisible({ timeout: 14_000 });
  await expect(page.locator('.borde-urgente')).toHaveCount(0);
  await expect(mine.getByRole('button', { name: /^Sumar 1 ficha/ })).toHaveCount(0);
  // El tictac sale solo por la tele, uno por segundo.
  expect(await page.evaluate(() => window.tictac)).toBeGreaterThanOrEqual(9);
  expect(await page.evaluate(() => window.tictac)).toBeLessThanOrEqual(10);
  expect(await mine.evaluate(() => window.tictac)).toBe(0);
  // Y la parte icónica suena en bucle, también solo en la tele.
  await expect.poll(() => page.evaluate(() => window.sonado)).toEqual([expect.objectContaining({ loop: true })]);
  expect(await mine.evaluate(() => window.sonado)).toEqual([]);
  await mine.getByRole('button', { name: 'Aceptar' }).click();

  // Con la carta puesta sin confirmar, se queda ahí. El rival acepta el HITSTER y no elige hueco: pierde la ficha.
  await play(theirs, page);
  await theirs.locator('.linea').getByRole('radio').first().check({ force: true });
  await expect(mine.getByRole('button', { name: /^Sí, HITSTER/ })).toBeVisible({ timeout: 23_000 });
  await expect(page.locator('.contador')).toHaveCount(0);
  await mine.getByRole('button', { name: /^Sí, HITSTER/ }).click();
  for (const screen of screens) await expect(screen.getByRole('timer', { name: `Tiempo de ${active}` })).toBeVisible();
  await expect(page.locator('.cartel-solucion')).toBeVisible({ timeout: 23_000 });
  const mesa = new Mesa(page);
  expect((await mesa.score(active)).tokens).toBe(1);
  await expect(page.locator('.resultado-fichas')).toContainText(`${active}, por el HITSTER`);
  expect(rival).not.toBe(active);
  expect(errors).toEqual([]);
});

test('con límite para el HITSTER, callarse es un no en todas las pantallas', async ({ page }) => {
  const { mesa, mine, theirs, active, rival, errors, screens } = await table(page, null);
  await play(mine, page);
  await expect(page.locator('.contador')).toHaveCount(0); // Para colocar no hay prisa.
  await mine.locator('.linea').getByRole('radio').first().check({ force: true });
  await mine.getByRole('button', { name: 'Confirmar' }).click();
  for (const screen of screens) await expect(screen.getByRole('timer', { name: `Tiempo de ${rival}` })).toContainText(/0:1[0-5]/);
  await expect(page.locator('.borde-urgente')).toHaveCount(0);
  for (const screen of screens) await expect(screen.locator('.borde-urgente')).toBeAttached({ timeout: 12_000 });
  if (process.env.FOTOS) for (const [i, screen] of screens.entries()) await screen.screenshot({ path: `${process.env.FOTOS}/hitster10-${i}.png` });
  await expect(page.locator('.cartel-solucion')).toBeVisible({ timeout: 10_000 });
  expect((await mesa.score(rival)).tokens).toBe(2);
  expect(await page.evaluate(() => window.tictac)).toBeGreaterThanOrEqual(6);
  await mine.getByRole('button', { name: 'Aceptar' }).click();

  // Si acepta a tiempo, el límite desaparece y puede elegir el sitio con calma.
  await play(theirs, page);
  await theirs.locator('.linea').getByRole('radio').first().check({ force: true });
  await theirs.getByRole('button', { name: 'Confirmar' }).click();
  await mine.getByRole('button', { name: /^Sí, HITSTER/ }).click();
  for (const screen of screens) await expect(screen.locator('.contador')).toHaveCount(0);
  await page.waitForTimeout(16_000);
  await expect(page.getByRole('heading', { name: `HITSTER de ${active}` })).toBeVisible();
  // La ficha se ha ido al aceptar y no hay vuelta atrás, tampoco recargando la tableta.
  expect((await mesa.score(active)).tokens).toBe(1);
  await mine.reload();
  await expect(mine.getByRole('button', { name: 'Confirmar HITSTER' })).toBeVisible({ timeout: 25_000 });
  await expect(mine.getByRole('button', { name: /^(No|Cancelar)$/ })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('el final sale en todas las pantallas, sin deslizar, y la revancha conserva las reglas', async ({ page }) => {
  const { mesa, mine, theirs, active, errors, screens } = await table(page, 90, 2);
  await play(mine, page);
  const label = (await (await mesa.gap(true)).getAttribute('aria-label'))!;
  await mine.locator('.linea').getByRole('radio', { name: label, exact: true }).check({ force: true });
  await mine.getByRole('button', { name: 'Confirmar' }).click();
  await theirs.getByRole('button', { name: 'No', exact: true }).click();
  // Lo pulsa una tableta, aunque no sea la del ganador, y cambia en todas.
  await theirs.getByRole('button', { name: 'Ver el final' }).click();
  for (const screen of screens) {
    await expect(screen.getByRole('heading', { name: `Victoria de ${active}`, level: 1 })).toBeVisible();
    await expect(screen.getByRole('button', { name: 'Revancha' })).toBeInViewport({ ratio: 1 });
    await expect(screen.getByRole('region', { name: `Resumen de ${active}` })).toBeVisible();
  }
  // Al terminar de repartirse las cartas de entrada.
  await page.waitForTimeout(2_500);
  for (const [width, height] of [[1920, 1080], [1366, 768], [1024, 600], [820, 1180], [390, 780], [780, 390]] as const) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('button', { name: 'Revancha' })).toBeInViewport({ ratio: 1 });
    if (process.env.FOTOS) await page.screenshot({ path: `${process.env.FOTOS}/final-${width}.png` });
    const cards = await page.locator('.final-cartas').evaluate((list) => {
      const box = list.getBoundingClientRect();
      return [...list.querySelectorAll('li')].every((li) => {
        const card = li.getBoundingClientRect();
        // Un poco de margen para la que se levanta al sonar.
        return card.top >= box.top - 12 && card.bottom <= box.bottom + 12 && card.left >= -1 && card.right <= innerWidth + 1;
      });
    });
    expect(cards, `cartas a ${width}×${height}`).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(1);
  }
  // Suena una carta del ganador y los resúmenes pasan solos.
  await expect(page.locator('.final-cartas [data-suena], .final-suena').first()).toBeAttached();
  await expect(page.locator('.final-resumen')).not.toHaveAccessibleName(`Resumen de ${active}`, { timeout: 12_000 });

  await mine.getByRole('button', { name: 'Revancha' }).click();
  await expect(mine.getByLabel('Jugar con contador')).toBeChecked();
  await expect(mine.getByLabel('Para colocar la carta')).toHaveValue('90');
  expect(errors).toEqual([]);
});

for (const from of ['la tele', 'la tableta del equipo que no empieza'] as const) {
  test(`la revancha arranca en todas las pantallas desde ${from}`, async ({ page }) => {
    const { mesa, mine, theirs, active, errors, screens } = await table(page, 90, 2);
    await play(mine, page);
    const label = (await (await mesa.gap(true)).getAttribute('aria-label'))!;
    await mine.locator('.linea').getByRole('radio', { name: label, exact: true }).check({ force: true });
    await mine.getByRole('button', { name: 'Confirmar' }).click();
    await theirs.getByRole('button', { name: 'No', exact: true }).click();
    await mine.getByRole('button', { name: 'Ver el final' }).click();
    // Con la misma semilla empieza el mismo equipo: el otro no tiene el turno al repartir.
    const chosen = from === 'la tele' ? page : theirs;
    await chosen.getByRole('button', { name: 'Revancha' }).click();
    await chosen.getByRole('button', { name: 'Empezar' }).click();
    for (const screen of screens) await expect(screen.locator('.entre-anios > li')).toHaveCount(2);
    await expect(page.locator('.placa b')).toHaveText(active);
    await play(mine, page);
    expect(errors).toEqual([]);
  });
}
