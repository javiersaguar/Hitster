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

test('la mesa elige las cartas y compra la canción que suena', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await page.goto('/');
  await mesa.button('Crear partida').click();
  // Bajar la meta arrastra las cartas de salida.
  await page.getByLabel('Con las que empieza cada equipo').fill('5');
  await page.getByLabel('Para ganar').fill('4');
  await expect(page.getByLabel('Con las que empieza cada equipo')).toHaveValue('3');
  await expect(page.getByText('Cada equipo recibe 2 fichas y 3 cartas. Gana el primero que reúna 4.')).toBeVisible();
  await page.getByRole('radio', { name: /^Mientras suena/ }).check();
  await mesa.button('Empezar').click();

  await expect(mesa.button('Empezar turno')).toBeVisible();
  await expect(mesa.button(/^Comprar/)).toHaveCount(0);
  await mesa.button('Empezar turno').click();
  await expect(mesa.button(/^Comprar esta canción/)).toBeDisabled();
  await mesa.listen();
  const active = (await page.locator('.placa b').textContent())!;
  expect(await mesa.score(active)).toEqual({ cards: 3, tokens: 2 });
  const song = await mesa.song();
  await mesa.button(/^Comprar esta canción/).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^Comprar/ }).click();

  // Se revela, no hay HITSTER ni ficha por acertarla, y era la que faltaba.
  await expect(page.getByText('Carta comprada', { exact: true })).toBeVisible();
  await expect(page.locator('.cartel-solucion')).toContainText(song.title);
  await expect(mesa.button(/^Sumar 1 ficha/)).toHaveCount(0);
  await expect(mesa.heading(`Carta para ${active}`)).toBeFocused();
  expect(await mesa.score(active)).toEqual({ cards: 4, tokens: 0 });
  await mesa.button('Ver el final').click();
  await expect(mesa.heading(`Victoria de ${active}`)).toBeVisible();

  // La revancha conserva los ajustes.
  await mesa.button('Revancha').click();
  await expect(page.getByLabel('Para ganar')).toHaveValue('4');
  await expect(page.getByLabel('Con las que empieza cada equipo')).toHaveValue('3');
  await expect(page.getByRole('radio', { name: /^Mientras suena/ })).toBeChecked();
});

test('la mesa elige cómo de conocidas son las canciones', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await page.goto('/');
  await mesa.button('Crear partida').click();
  await expect(page.getByText('Todos los años: 67 canciones.')).toBeVisible();
  await page.getByLabel('Como máximo').fill('4');
  // El mínimo empuja al máximo si lo pasa.
  await page.getByLabel('Como mínimo').fill('6');
  await expect(page.getByLabel('Como máximo')).toHaveValue('6');
  await page.getByLabel('Como máximo').fill('10');
  await expect(page.getByText(/^De 6 .* a 10 .* 30 canciones\.$/)).toBeVisible();
  await mesa.button('Empezar').click();
  await expect(page.getByText('Quedan 28 canciones en el mazo.')).toBeVisible();
});

test('cada paquete trae sus canciones y su paleta', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await page.goto('/');
  const palette = () => page.evaluate(() => document.documentElement.dataset.paquete ?? null);
  await mesa.button('Crear partida').click();
  const pack = (name: RegExp) => page.getByRole('radio', { name });
  await expect(pack(/^Todo/)).toBeChecked();
  await expect(pack(/^Navidad/)).toBeDisabled();

  // Se marca con la onda de color, un momento después de pulsar.
  await pack(/^En español/).click();
  await expect(pack(/^En español/)).toBeChecked();
  await expect.poll(palette).toBe('espanol');
  await expect(page.getByText('Todos los años: 32 canciones.')).toBeVisible();
  // Con el teclado se cambia igual, sin la onda.
  await pack(/^En español/).press('ArrowRight');
  await expect(pack(/^Discoteca/)).toBeChecked();
  await expect.poll(palette).toBe('discoteca');
  await expect(page.getByText('Todos los años: 14 canciones.')).toBeVisible();
  // Es corto para diez cartas: avisa. Con cuatro ya da.
  await expect(page.getByText(/^Con esa selección hay 14 canciones/)).toBeVisible();
  await page.getByLabel('Para ganar').fill('4');
  await mesa.button('Empezar').click();

  await expect(page.getByText('Quedan 12 canciones en el mazo.')).toBeVisible();
  await expect(page.locator('.sello')).toHaveText('Discoteca');
  expect(await palette()).toBe('discoteca');
  // La paleta vuelve al recargar y se quita en la portada.
  await page.reload();
  await expect(mesa.button('Empezar turno')).toBeVisible();
  expect(await palette()).toBe('discoteca');
  await page.goto('/#/');
  await expect(mesa.button('Crear partida')).toBeVisible();
  expect(await palette()).toBeNull();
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
