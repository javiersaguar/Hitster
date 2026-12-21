import { expect, test, type Page } from '@playwright/test';
import { API, activeName, breakAudio, expectApiUp, MesaApi, prepareApi } from './api-mesa';

test.describe('partida contra la API', () => {
  test.skip(!API, 'Se ejecuta con HITSTER_E2E=api');
  test.beforeAll(expectApiUp);

  test('dos equipos juegan hasta la décima carta, con compra, desafío y revancha', async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await prepareApi(page);
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura']);
    for (const team of ['Los Martes', 'Cara Dura']) expect(await mesa.score(team)).toEqual({ cards: 1, tokens: 2 });

    let challenged = false;
    let purchases = 0;
    for (let turn = 0; turn < 40; turn++) {
      const before = await mesa.score('Los Martes');
      if (before.tokens >= 2 && before.cards < 9) {
        await mesa.buy('Los Martes');
        purchases++;
      }
      const line = await mesa.score('Los Martes');
      await mesa.button('Empezar turno').click();
      const mine = (await activeName(page)) === 'Los Martes';
      await mesa.listen();

      if (mine) {
        await mesa.place(await mesa.gap(true));
        if (!challenged && line.cards > 1) {
          await mesa.challenge('Cara Dura');
          challenged = true;
        }
        await mesa.reveal();
        await expect(mesa.heading('Carta para Los Martes')).toBeVisible();
        if ((await mesa.score('Los Martes')).cards === 10) break;
      } else {
        await mesa.place(await mesa.gap(false));
        await mesa.reveal();
        await expect(mesa.heading(/Carta para Los Martes|Nadie se lleva la carta/)).toBeVisible();
      }
      if ((await mesa.score('Los Martes')).cards >= 10) break;
      await mesa.button('Aceptar').click();
      await expect(mesa.button('Empezar turno')).toBeVisible();
    }

    expect(challenged).toBe(true);
    expect(purchases).toBeGreaterThan(0);
    if (await mesa.button('Ver el final').isVisible()) await mesa.button('Ver el final').click();
    await expect(mesa.heading('Victoria de Los Martes')).toBeVisible();
    const years = (await page.getByRole('list', { name: 'Línea de Los Martes' }).locator('.carta-anio').allTextContents()).map(Number);
    expect(years).toHaveLength(10);
    expect(years).toEqual([...years].sort((a, b) => a - b));

    await mesa.button('Revancha').click();
    await expect(mesa.button('Empezar')).toBeVisible();
    await page.getByRole('radio', { name: '10 s icónicos' }).check();
    await mesa.button('Empezar').click();
    await expect(mesa.button('Empezar turno')).toBeVisible();
    await mesa.button('Empezar turno').click();
    await mesa.listen();
    await expect(mesa.button(/^Escuchar parte icónica/)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('tres equipos: compra, pista, dos desafíos, recarga y rival que gana', async ({ page }) => {
    await prepareApi(page);
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura', 'Sofá Rojo']);
    // Hacen falta tres huecos: con una sola carta el primer desafío cierra la ventana.
    for (let turn = 0; turn < 6; turn++) {
      await mesa.button('Empezar turno').click();
      const cards = (await mesa.score(await activeName(page))).cards;
      await mesa.listen();
      if (cards >= 2) break;
      await mesa.place(await mesa.gap(true));
      await mesa.reveal();
      await mesa.button('Aceptar').click();
    }
    await mesa.button(/^Escuchar parte icónica/).click();
    await expect(mesa.button(/Pausar: la parte icónica|Repetir: la parte icónica/)).toBeVisible({ timeout: 20_000 });
    await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 20_000 });

    const validGap = (await (await mesa.gap(true)).getAttribute('aria-label'))!;
    await mesa.place(await mesa.gap(false));
    const first = (await page.locator('.cartel-kicker').textContent())!;
    await mesa.challenge(first, validGap);
    const second = (await page.locator('.cartel-kicker').textContent())!;
    await mesa.challenge(second);
    await page.reload();
    await expect(mesa.heading(`Carta para ${first}`)).toBeVisible();
  });

  test('si el activo acierta, se queda la carta aunque un rival desafíe', async ({ page }) => {
    await prepareApi(page);
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura', 'Sofá Rojo']);
    await mesa.button('Empezar turno').click();
    const active = await activeName(page);
    await mesa.listen();
    await mesa.place(await mesa.gap(true));
    const rival = (await page.locator('.cartel-kicker').textContent())!;
    const tokens = (await mesa.score(rival)).tokens;
    await mesa.challenge(rival);
    await mesa.reveal();
    await expect(mesa.heading(`Carta para ${active}`)).toBeVisible();
    expect((await mesa.score(rival)).tokens).toBe(tokens - 1);
  });

  for (const mode of ['Primeros 10 s', '10 s icónicos'] as const) {
    test(`modo ${mode}: la escucha dura 10 segundos`, async ({ page }) => {
      await prepareApi(page, false);
      const mesa = new MesaApi(page);
      await mesa.create(['Los Martes', 'Cara Dura'], mode);
      await mesa.button('Empezar turno').click();
      await mesa.button(/^Escuchar: /).click();
      await expect(mesa.button(/^Pausar: /)).toBeVisible();
      const from = Date.now();
      await mesa.gaps().first().check();
      await expect(page.getByRole('button', { name: 'Confirmar', exact: true })).toBeEnabled();
      await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 15_000 });
      const seconds = (Date.now() - from) / 1000;
      expect(seconds).toBeGreaterThan(9);
      expect(seconds).toBeLessThan(12);
      if (mode === '10 s icónicos') await expect(mesa.button(/^Escuchar parte icónica/)).toHaveCount(0);
      else await expect(mesa.button(/^Escuchar parte icónica/)).toBeVisible();
    });
  }

  test('con 5 s elegidos, el clip de 10 s se corta a los 5', async ({ page }) => {
    await prepareApi(page, false);
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura'], 'Primeros 10 s', { seconds: 5 });
    await mesa.button('Empezar turno').click();
    await mesa.button(/^Escuchar: /).click();
    await expect(mesa.button(/^Pausar: /)).toBeVisible();
    const from = Date.now();
    await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 15_000 });
    const seconds = (Date.now() - from) / 1000;
    expect(seconds).toBeGreaterThan(4);
    expect(seconds).toBeLessThan(7);
  });

  test('si el fragmento falla, se reintenta y luego se cambia la canción', async ({ page }) => {
    await prepareApi(page);
    await breakAudio(page, 'always', 'main');
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura']);
    await mesa.button('Empezar turno').click();
    const team = await activeName(page);
    const broken = await mesa.song();
    await expect(page.getByRole('alert')).toContainText('No se ha podido cargar el fragmento');
    await page.locator('.disco').click();
    await mesa.button('Cambiar canción por fallo de audio').click();
    await page.unroute('**/games/*/audio/**');
    await expect(page.getByText('Canción nueva. El turno sigue siendo vuestro.')).toBeVisible();
    expect((await mesa.song()).id).not.toBe(broken.id);
    await mesa.listen();
    await mesa.place(await mesa.gap(true));
    await mesa.reveal();
    await expect(mesa.heading(`Carta para ${team}`)).toBeVisible();
  });

  test('si la parte icónica no carga, se devuelve la ficha una sola vez', async ({ page }) => {
    await prepareApi(page);
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura']);
    await mesa.button('Empezar turno').click();
    const active = await activeName(page);
    await mesa.listen();
    await breakAudio(page, 'always', 'hint');
    await mesa.button(/^Escuchar parte icónica/).click();
    await expect(page.getByRole('alert')).toBeVisible();
    expect((await mesa.score(active)).tokens).toBe(1);
    await page.locator('.disco').click();
    await expect(page.getByText('La parte icónica no carga. Os devolvemos la ficha')).toBeVisible();
    expect((await mesa.score(active)).tokens).toBe(2);
    await page.reload();
    expect((await mesa.score(active)).tokens).toBe(2);
  });

  test('una ronda completa solo con el teclado', async ({ page }) => {
    await prepareApi(page);
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura']);
    await tabTo(page, /^Empezar turno/);
    await page.keyboard.press('Enter');
    await tabTo(page, /^Escuchar: /);
    await page.keyboard.press('Space');
    await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 20_000 });
    await tabTo(page, /^Antes de /);
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await expect(mesa.gaps().nth(1)).toBeChecked();
    await tabTo(page, /^Confirmar$/);
    await page.keyboard.press('Enter');
    await expect(mesa.heading('¿HITSTER?')).toBeVisible();
    await tabTo(page, /^No$/);
    await page.keyboard.press('Enter');
    await expect(page.locator('.cartel-solucion')).toBeVisible();
  });

  test('recargar a media escucha pide otra vez el disco y conserva el turno', async ({ page }) => {
    await prepareApi(page, false);
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura']);
    await mesa.button('Empezar turno').click();
    await mesa.button(/^Escuchar: /).click();
    await page.waitForTimeout(1_400);
    await page.reload();
    await expect(page.getByText('Está en pausa. Pulsad el disco para seguir.')).toBeVisible();
    await page.locator('.disco').click();
    await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 15_000 });
  });

  test('desde el inicio se puede continuar la partida guardada', async ({ page }) => {
    await prepareApi(page);
    const mesa = new MesaApi(page);
    await mesa.create(['Los Martes', 'Cara Dura']);
    await page.goto('/');
    await mesa.button(/Continuar/).click();
    await expect(mesa.button('Empezar turno')).toBeVisible();
  });
});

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
