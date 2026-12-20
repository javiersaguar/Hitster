import { expect, test, type Page } from '@playwright/test';
import { Mesa, prepare } from './mesa';

/** El servidor aplica el siguiente comando, pero su respuesta no llega. */
const dropNextResponse = (page: Page) =>
  page.evaluate(() => {
    const key = 'microsurco.sim.opciones';
    localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), dropResponses: 1 }));
  });

test('recargar a media escucha y a medio desafío no pierde ni cobra nada', async ({ page }) => {
  await prepare(page, { clipMs: 3_000, script: ['demo-08', 'demo-34', 'demo-52', 'demo-19'] });
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura', 'Sofá Rojo']);
  await mesa.button('Empezar turno').click();
  await mesa.button(/^Escuchar: /).click();
  await page.waitForTimeout(1_400);
  await page.reload();
  // Tras recargar no suena solo: espera a que se pulse y sigue donde estaba.
  await expect(page.getByText('Está en pausa. Pulsad el disco para seguir.')).toBeVisible();
  await page.locator('.disco').click();
  const from = Date.now();
  await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible();
  expect(Date.now() - from).toBeLessThan(3_200);

  await mesa.place(page.getByRole('radio', { name: 'Antes de 1963' }));
  await mesa.challenge('Cara Dura', 'Después de 1963');
  // Con una carta solo había dos huecos, así que Sofá Rojo ya no puede hacer HITSTER.
  await expect(mesa.heading('Carta para Cara Dura')).toBeVisible();
  expect(await mesa.score('Cara Dura')).toEqual({ cards: 2, tokens: 1 });
  await page.reload();
  await expect(mesa.heading('Carta para Cara Dura')).toBeVisible();
  expect(await mesa.score('Cara Dura')).toEqual({ cards: 2, tokens: 1 });
});

test('si se pierde la respuesta de una compra, el reintento no cobra dos veces', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  await dropNextResponse(page);
  await mesa.buy('Los Martes');
  expect(await mesa.score('Los Martes')).toEqual({ cards: 2, tokens: 0 });
});

test('si se pierde la respuesta al empezar, la partida se reparte igual', async ({ page }) => {
  await prepare(page, { dropResponses: 1 });
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  expect(await mesa.score('Los Martes')).toEqual({ cards: 1, tokens: 2 });
});

test('si la conexión sigue caída, se avisa y se puede reintentar', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  await page.evaluate(() => {
    // Fallan el primer envío y el reintento automático.
    const sim = window.microsurcoSim as unknown as { send: (...args: unknown[]) => Promise<unknown> };
    const send = sim.send.bind(sim);
    let drops = 2;
    sim.send = (...args) => (drops-- > 0 ? Promise.reject(new Error('sin red')) : send(...args));
  });
  await mesa.button('Empezar turno').click();
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('Se ha perdido la conexión');
  await alert.getByRole('button', { name: 'Reintentar' }).click();
  await expect(mesa.button(/^Escuchar: /)).toBeVisible();
  await expect(alert).toHaveCount(0);
});

test('desde el inicio se puede continuar la partida guardada', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  await page.goto('/');
  await mesa.button(/Continuar/).click();
  await expect(mesa.button('Empezar turno')).toBeVisible();
});
