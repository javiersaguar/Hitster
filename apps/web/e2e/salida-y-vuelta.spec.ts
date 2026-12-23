import { expect, test, type Page } from '@playwright/test';
import { fillLine, Mesa, prepare } from './mesa';

const TEAMS = ['Los Martes', 'Cara Dura'];

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (value ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

type Hiding = 'sin cargar' | 'a punto de sonar';

/**
 * La propia página pulsa el disco y se oculta, siempre en el mismo punto: desde
 * fuera, en una máquina lenta, el clic o la ocultación llegaban tarde.
 */
async function hideWhile(page: Page, moment: Hiding) {
  await page.evaluate((when) => {
    const hide = () => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const seen = { asked: 0, sounding: () => false };
    Object.assign(window, { playback: seen });
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      const started = play.call(this);
      seen.asked += 1;
      seen.sounding = () => !this.paused;
      if (when === 'a punto de sonar' && seen.asked === 1) hide();
      return started;
    };
    if (when === 'a punto de sonar') return;
    // El corte empieza a cargar al aparecer el disco: se pulsa en ese mismo instante.
    const watch = new MutationObserver(() => {
      const disc = document.querySelector<HTMLButtonElement>('.disco:not(:disabled)');
      if (!disc) return;
      watch.disconnect();
      disc.click();
      hide();
    });
    watch.observe(document.body, { childList: true, subtree: true, attributes: true });
  }, moment);
}

const playback = (page: Page) =>
  page.evaluate(() => {
    const seen = (window as unknown as { playback: { asked: number; sounding: () => boolean } }).playback;
    return { hidden: document.hidden, asked: seen.asked, sounding: seen.sounding() };
  });

test('al cambiar de pestaña se pausa y al volver sigue sin gastar la escucha', async ({ page }) => {
  await prepare(page, { clipMs: 5_000 });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await mesa.button(/^Escuchar: /).click();
  await expect(page.locator('.disco-cuenta')).toHaveText('3', { timeout: 10_000 });
  await setHidden(page, true);
  await expect(mesa.button(/^Seguir: /)).toBeVisible();
  await page.waitForTimeout(3_500);
  await setHidden(page, false);
  await expect(page.getByText('Está en pausa. Pulsad el disco para seguir.')).toBeVisible();
  await expect(mesa.heading('¿Dónde va esta canción?')).toHaveCount(0);
  await mesa.button(/^Seguir: /).click();
  // Continúa por donde iba, no desde el principio.
  expect(Number(await page.locator('.disco-cuenta').textContent())).toBeLessThanOrEqual(3);
  await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Podéis repetirla una vez antes de confirmar.')).toBeVisible();
});

test('ocultar la página mientras carga no arranca el sonido a escondidas', async ({ page }) => {
  await prepare(page, { latencyMs: 600 });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await hideWhile(page, 'sin cargar');
  await mesa.button('Empezar turno').click();
  await expect(mesa.button(/^Escuchar: /)).toBeVisible();
  await page.waitForTimeout(1_500); // El corte termina de cargar con la página oculta.
  expect(await playback(page)).toEqual({ hidden: true, asked: 0, sounding: false });
  await setHidden(page, false);
  await expect(mesa.button(/^Escuchar: /)).toBeVisible();
  await mesa.listen();
});

test('ocultar la página justo al arrancar tampoco deja sonar ni gasta la escucha', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await expect(mesa.button(/^Escuchar: /)).toBeVisible();
  await hideWhile(page, 'a punto de sonar');
  await page.locator('.disco').click();
  await expect.poll(() => playback(page)).toEqual({ hidden: true, asked: 1, sounding: false });
  await page.waitForTimeout(1_200); // Más de lo que dura el corte.
  await expect(mesa.button(/^Escuchar: /)).toBeVisible();
  await setHidden(page, false);
  await mesa.listen();
});

test('Salir deja la partida guardada y se puede continuar', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.button('Salir').click();
  await mesa.button('Continuar partida').click();
  await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible();
});

test('el volumen se puede tocar en un móvil', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  const volume = page.getByRole('slider', { name: 'Volumen' });
  await expect(volume).toBeVisible();
  await volume.fill('0.3');
  await expect(volume).toHaveAttribute('aria-valuetext', '30 %');
});

test('avisar de una respuesta válida no cambia el marcador', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.place(await mesa.gap(true));
  await mesa.reveal();
  const before = await Promise.all(TEAMS.map((team) => mesa.score(team)));
  await mesa.button('Avisar de una respuesta válida').click();
  await mesa.button('El título era válido').click();
  await expect(page.getByText('Aviso guardado.')).toBeVisible();
  await expect(mesa.button('El título era válido')).toBeDisabled();
  await page.keyboard.press('Escape');
  expect(await Promise.all(TEAMS.map((team) => mesa.score(team)))).toEqual(before);
});

for (const [what, width, height] of [['estrecha', 800, 700], ['vertical', 390, 700]] as const) {
  test(`el sitio elegido se trae a la vista en una línea ${what}`, async ({ page }) => {
    await prepare(page, { seed: 5 });
    await page.setViewportSize({ width, height });
    const mesa = new Mesa(page);
    await mesa.create(TEAMS);
    await fillLine(page, 2);
    await mesa.button('Empezar turno').click();
    await mesa.listen();
    for (const index of [9, 0]) {
      // Cambia la elección sin que el navegador desplace nada por su cuenta.
      await mesa.gaps().nth(index).evaluate((el: HTMLInputElement) => el.click());
      await expect(async () => {
        const seen = await page.locator('.es-elegido').evaluate((el) => {
          const box = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        });
        expect(seen).toBe(true);
      }).toPass({ timeout: 4_000 });
    }
  });
}

test('la carta comprada y la ganada viajan a la línea de su equipo', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.buy('Los Martes');
  await expect(page.locator('.vuelo')).toBeVisible();
  await expect(page.locator('.vuelo')).toHaveCount(0);
  await expect(page.locator('.es-llegando')).toHaveCount(0);
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.place(await mesa.gap(true));
  await mesa.reveal();
  await mesa.button('Aceptar').click();
  await expect(page.locator('.vuelo')).toBeVisible();
  await expect(page.locator('.vuelo')).toHaveCount(0);
});

test('con movimiento reducido la carta aparece en su sitio sin viajar', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.buy('Los Martes');
  await expect(page.locator('.es-nueva')).toHaveCSS('opacity', '1');
  await expect(page.locator('.vuelo')).toHaveCount(0);
});
