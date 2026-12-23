import { expect, test } from '@playwright/test';
import { Mesa, prepare } from './mesa';

const TEAMS = ['Los Martes', 'Cara Dura'];

for (const mode of ['Primeros 10 s', '10 s icónicos'] as const) {
  test(`modo ${mode}: la escucha dura 10 segundos`, async ({ page }) => {
    await prepare(page, { clipMs: 10_000, script: ['demo-08', 'demo-34', 'demo-19'] });
    const mesa = new Mesa(page);
    await mesa.create(TEAMS, mode);
    await mesa.button('Empezar turno').click();
    // Se cuenta desde la pulsación: esperar al botón de pausa empezaba tarde en máquinas lentas.
    const from = Date.now();
    await mesa.button(/^Escuchar: /).click();
    await expect(mesa.button(/^Pausar: /)).toBeVisible();
    // Mientras suena ya se puede colocar y confirmar. La carta deja la guía y pasa a la fila.
    await page.getByRole('radio', { name: 'Después de 1963' }).check();
    await expect(page.getByRole('button', { name: 'Confirmar', exact: true })).toBeEnabled();
    await expect(page.locator('.guia .carta-oculta')).toHaveCount(0);
    await expect(page.locator('.linea .carta-oculta')).toBeVisible();
    await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 15_000 });
    const seconds = (Date.now() - from) / 1000;
    expect(seconds).toBeGreaterThan(9.5);
    expect(seconds).toBeLessThan(13);
    await expect(page.getByRole('button', { name: 'Confirmar', exact: true })).toBeEnabled();

    const hint = mesa.button(/^Escuchar parte icónica/);
    if (mode === '10 s icónicos') {
      await expect(hint).toHaveCount(0);
    } else {
      await hint.click();
      await expect(mesa.button('Pausar: la parte icónica')).toBeVisible();
      expect(await mesa.score('Los Martes')).toEqual({ cards: 1, tokens: 1 });
      await expect(mesa.button('Repetir: la parte icónica')).toBeVisible({ timeout: 15_000 });
    }
  });
}

test('se confirma mientras suena y la carta colocada se puede volver a arrastrar', async ({ page }) => {
  await prepare(page, { clipMs: 10_000, script: ['demo-08', 'demo-34', 'demo-19'] });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  const confirm = page.getByRole('button', { name: 'Confirmar', exact: true });

  // Antes de pulsar el disco se puede elegir sitio, pero no confirmar.
  await page.getByRole('radio', { name: 'Antes de 1963' }).check();
  await expect(confirm).toBeDisabled();
  await mesa.button(/^Escuchar: /).click();
  await expect(mesa.button(/^Pausar: /)).toBeVisible();
  await expect(confirm).toBeEnabled();

  // La carta está en la fila. Se arrastra al otro lado de la que ya había.
  const placed = page.locator('.linea .carta-oculta');
  const target = page.getByRole('radio', { name: 'Después de 1963' }).locator('..');
  const from = (await placed.boundingBox())!;
  const to = (await target.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + from.height / 2, { steps: 4 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.getByRole('radio', { name: 'Después de 1963' })).toBeChecked();
  await expect(page.locator('.linea .carta-oculta')).toHaveCount(1);

  await confirm.click();
  await expect(mesa.heading(/HITSTER|Carta para|Nadie se lleva la carta|Se revela la canción/)).toBeVisible();
  await expect(page.locator('.disco')).toHaveCount(0);
});

test('los dos cortes llevan sonido y son distintos', async ({ page }) => {
  await prepare(page);
  await page.goto('/');
  const clips = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path);
    const { renderClip } = await load('/src/simulador/sintetizador.ts');
    const { songById } = await load('/src/simulador/catalogo.ts');
    const context = new OfflineAudioContext(1, 1, 32_000);
    return Promise.all(
      ['intro', 'iconic'].map(async (kind) => {
        const blob: Blob = await renderClip(songById('demo-19'), kind, 10_000);
        const buffer = await context.decodeAudioData(await blob.arrayBuffer());
        const data = buffer.getChannelData(0);
        return {
          seconds: buffer.duration,
          rms: Math.sqrt(data.reduce((sum, v) => sum + v * v, 0) / data.length),
          peak: data.reduce((max, v) => Math.max(max, Math.abs(v)), 0),
          sample: [...data.slice(64_000, 64_050)],
        };
      }),
    );
  });
  for (const clip of clips) {
    expect(clip.seconds).toBeCloseTo(10, 1);
    expect(clip.rms).toBeGreaterThan(0.02);
    expect(clip.peak).toBeLessThan(1);
  }
  expect(clips[0]!.sample).not.toEqual(clips[1]!.sample);
});

test('hay una repetición gratis y después se acaba', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.button(/^Repetir: /).click();
  await expect(page.getByText('Ya habéis usado la repetición.')).toBeVisible();
  await expect(page.locator('.disco')).toBeDisabled();
});

test('pulsar mientras carga cuenta: suena en cuanto está listo', async ({ page }) => {
  await prepare(page, { latencyMs: 1_200 });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await expect(page.getByText('Preparando el fragmento.')).toBeVisible();
  await page.locator('.disco').click();
  await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible();
});

test('en un aparato lento, el corte cuenta aunque sus avisos lleguen cuando ya ha acabado', async ({ page }) => {
  await prepare(page);
  await page.addInitScript(() => {
    const listen = HTMLMediaElement.prototype.addEventListener;
    HTMLMediaElement.prototype.addEventListener = function (this: HTMLMediaElement, type: string, listener: (event: Event) => void) {
      // En su orden, pero más tarde de lo que dura el corte.
      listen.call(this, type, (event) => void setTimeout(() => listener.call(this, event), 1_000));
    } as typeof listen;
  });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.button(/^Repetir: /).click();
  await expect(page.getByText('Ya habéis usado la repetición.')).toBeVisible();
});

test('si el fragmento falla una vez, se reintenta sin coste', async ({ page }) => {
  await prepare(page, { mainFault: 'una-vez' });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await expect(page.getByRole('alert')).toContainText('No se ha podido cargar el fragmento');
  await page.locator('.disco').click();
  await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  for (const team of TEAMS) expect(await mesa.score(team)).toEqual({ cards: 1, tokens: 2 });
});

test('si no hay forma de oírlo, se cambia la canción y el turno sigue', async ({ page }) => {
  await prepare(page, { mainFault: 'siempre' });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  const team = await page.locator('.placa b').textContent();
  const broken = await mesa.song();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(mesa.button('Cambiar canción por fallo de audio')).toHaveCount(0);
  await page.locator('.disco').click();
  await mesa.button('Cambiar canción por fallo de audio').click();
  await expect(page.getByText('Canción nueva. El turno sigue siendo vuestro.')).toBeVisible();
  expect((await mesa.song()).id).not.toBe(broken.id);
  await expect(page.locator('.placa b')).toHaveText(team!);
  for (const name of TEAMS) expect(await mesa.score(name)).toEqual({ cards: 1, tokens: 2 });
  await mesa.listen();
  await mesa.place(await mesa.gap(true));
  await mesa.reveal();
  await expect(mesa.heading(`Carta para ${team}`)).toBeVisible();
});

test('si la parte icónica no carga, se devuelve la ficha una sola vez', async ({ page }) => {
  await prepare(page, { hintFault: 'siempre', script: ['demo-08', 'demo-34', 'demo-19'] });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.button(/^Escuchar parte icónica/).click();
  await expect(page.getByRole('alert')).toBeVisible();
  expect(await mesa.score('Los Martes')).toEqual({ cards: 1, tokens: 1 });
  await page.locator('.disco').click();
  await expect(page.getByText('La parte icónica no carga. Os devolvemos la ficha')).toBeVisible();
  expect(await mesa.score('Los Martes')).toEqual({ cards: 1, tokens: 2 });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Confirmar', exact: true })).toBeVisible();
  expect(await mesa.score('Los Martes')).toEqual({ cards: 1, tokens: 2 });
  await mesa.place(await mesa.gap(true));
  await mesa.reveal();
  await expect(page.getByText('devuelta, la pista no cargó')).toBeVisible();
});
