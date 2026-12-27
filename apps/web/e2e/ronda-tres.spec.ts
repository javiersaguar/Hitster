import { expect, test } from '@playwright/test';
import { Mesa, prepare } from './mesa';

// Posiciones del catálogo inventado: 08 es de 1963, 34 de 1992, 52 de 2009, 36 de 1994 y 19 de 1978.
const START = ['demo-08', 'demo-34', 'demo-52', 'demo-36'];
const TEAMS = ['Los Martes', 'Cara Dura', 'Sofá Rojo'];

test('tres equipos: con dos desafíos, la carta es del rival que acierta', async ({ page }) => {
  await prepare(page, { script: [...START, 'demo-19'] });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.buy('Los Martes'); // Línea: 1963 y 1994.
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.place(page.getByRole('radio', { name: 'Antes de 1963' }));

  await expect(mesa.heading('¿HITSTER?')).toBeVisible();
  await mesa.challenge('Cara Dura', 'Después de 1994');
  // Un hueco ya elegido deja de estar disponible para el siguiente rival.
  await expect(page.locator('.cartel-kicker')).toHaveText('Sofá Rojo');
  await mesa.button(/^Sí, HITSTER/).click();
  await expect(mesa.gaps()).toHaveCount(1);
  // La ficha se paga al aceptar y no hay forma de cancelarlo.
  expect((await mesa.score('Sofá Rojo')).tokens).toBe(1);
  await expect(mesa.button('Cancelar')).toHaveCount(0);
  await page.getByRole('radio', { name: 'Entre 1963 y 1994', exact: true }).check();
  await mesa.button(/^Confirmar HITSTER/).click();

  await expect(mesa.heading('Carta para Sofá Rojo')).toBeVisible();
  await expect(page.getByText('Es de 1978 y estaba puesta antes de 1963. No encaja.')).toBeVisible();
  expect(await mesa.score('Los Martes')).toEqual({ cards: 2, tokens: 0 });
  expect(await mesa.score('Cara Dura')).toEqual({ cards: 1, tokens: 1 });
  expect(await mesa.score('Sofá Rojo')).toEqual({ cards: 2, tokens: 1 });

  await mesa.button('Aceptar').click();
  await expect(page.locator('.placa')).toContainText('Cara Dura');
});

test('si dos desafíos valen por empate de año, gana el que se confirmó antes', async ({ page }) => {
  // 40 y 41 son de 1998: la canción encaja a ambos lados de la carta de su mismo año.
  await prepare(page, { script: ['demo-08', 'demo-34', 'demo-52', 'demo-40', 'demo-41'] });
  const mesa = new Mesa(page);
  await mesa.create(TEAMS);
  await mesa.buy('Los Martes'); // Línea: 1963 y 1998.
  await mesa.button('Empezar turno').click();
  await mesa.listen();
  await mesa.place(page.getByRole('radio', { name: 'Antes de 1963' }));
  // Cara Dura decide primero, en el orden de mesa.
  await mesa.challenge('Cara Dura', 'Entre 1963 y 1998');
  await mesa.challenge('Sofá Rojo', 'Después de 1998');

  await expect(mesa.heading('Carta para Cara Dura')).toBeVisible();
  await expect(page.getByText('El hueco de Sofá Rojo también valía, pero se confirmó después.')).toBeVisible();
  expect(await mesa.score('Cara Dura')).toEqual({ cards: 2, tokens: 1 });
  expect(await mesa.score('Sofá Rojo')).toEqual({ cards: 1, tokens: 1 });
});
