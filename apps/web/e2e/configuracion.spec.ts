import { expect, test } from '@playwright/test';
import { Mesa, prepare } from './mesa';

test('la mesa elige los años y cuántos segundos suena cada canción', async ({ page }) => {
  // Los 10 s de serie del simulador no pisan lo que elija la mesa.
  await prepare(page, { clipMs: 10_000 });
  const mesa = new Mesa(page);
  await page.goto('/');
  await mesa.button('Crear partida').click();
  await expect(page.getByText('Todos los años: 67 canciones.')).toBeVisible();

  // Un rango corto avisa antes de empezar.
  await page.getByLabel('Desde').selectOption('1980');
  await page.getByLabel('Hasta').selectOption('1989');
  await expect(page.getByText('11 canciones entre 1980 y 1989.')).toBeVisible();
  await expect(page.getByText(/^En esos años hay 11 canciones/)).toBeVisible();

  // La barra de la parte icónica solo aparece en el modo de los primeros segundos.
  await page.getByRole('radio', { name: /icónicos/ }).check();
  await expect(page.getByLabel(/^La parte icónica/)).toHaveCount(0);
  await page.getByRole('radio', { name: /^Primeros/ }).check();
  await expect(page.getByLabel(/^La parte icónica/)).toBeVisible();

  await mesa.create(['Los Martes', 'Cara Dura'], 'Primeros 10 s', { seconds: 5, hintSeconds: 3, years: [1980, 1999] });
  await expect(page.getByText('Quedan 19 canciones en el mazo.')).toBeVisible();

  await mesa.button('Empezar turno').click();
  await mesa.button(/^Escuchar: /).click();
  await expect(mesa.button(/^Pausar: /)).toBeVisible();
  const from = Date.now();
  await expect(mesa.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 10_000 });
  const seconds = (Date.now() - from) / 1000;
  expect(seconds).toBeGreaterThan(4);
  expect(seconds).toBeLessThan(8);
  // La parte icónica pagada suena los 3 s elegidos para ella.
  await mesa.button(/^Escuchar parte icónica/).click();
  await expect(mesa.button('Pausar: la parte icónica')).toBeVisible();
  const hintFrom = Date.now();
  await expect(mesa.button('Repetir: la parte icónica')).toBeVisible({ timeout: 10_000 });
  const hintSeconds = (Date.now() - hintFrom) / 1000;
  expect(hintSeconds).toBeGreaterThan(2);
  expect(hintSeconds).toBeLessThan(6);
});

test('la mesa marca los géneros que quiere oír', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await page.goto('/');
  await mesa.button('Crear partida').click();
  const genre = (name: string) => page.locator('.genero').filter({ hasText: name }).getByRole('checkbox');
  await expect(genre('Pop')).toBeChecked();
  await expect(page.locator('.genero').filter({ hasText: 'Pop' })).toContainText('23');

  await genre('Pop').uncheck();
  await expect(page.getByText('44 canciones de esos géneros.')).toBeVisible();
  await mesa.button('Marcar todos').click();
  await expect(page.getByText('Todos los años: 67 canciones.')).toBeVisible();

  // Sin ningún género no se puede empezar.
  for (const box of await page.locator('.genero input').all()) await box.uncheck();
  await mesa.button('Empezar').click();
  await expect(page.getByText('Marcad al menos un género.')).toBeVisible();
  await expect(mesa.button('Empezar turno')).toHaveCount(0);

  await mesa.create(['Los Martes', 'Cara Dura'], 'Primeros 10 s', { genres: ['Pop', 'Rock y alternativo'] });
  await expect(page.getByText('Quedan 35 canciones en el mazo.')).toBeVisible();
});
