import { expect, test } from '@playwright/test';
import { fillLine, Mesa, prepare } from './mesa';

test('dos equipos juegan desde la configuración hasta la décima carta', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  for (const team of ['Los Martes', 'Cara Dura']) expect(await mesa.score(team)).toEqual({ cards: 1, tokens: 2 });

  // Los Martes acierta siempre. Cara Dura coloca mal y desafía una vez.
  let challenged = false;
  let purchases = 0;
  for (let turn = 0; turn < 40; turn++) {
    const before = await mesa.score('Los Martes');
    if (before.tokens >= 2 && before.cards < 9) {
      await mesa.buy('Los Martes');
      purchases++;
      expect(await mesa.score('Los Martes')).toEqual({ cards: before.cards + 1, tokens: before.tokens - 2 });
    }
    const line = await mesa.score('Los Martes');
    await mesa.button('Empezar turno').click();
    const mine = (await page.locator('.placa b').textContent()) === 'Los Martes';
    await mesa.listen();

    if (mine) {
      await mesa.place(await mesa.gap(true));
      if (!challenged && line.cards > 1) {
        await mesa.challenge('Cara Dura');
        challenged = true;
      }
      await mesa.reveal();
      await expect(mesa.heading('Carta para Los Martes')).toBeVisible();
      await mesa.button(/^Sumar 1 ficha/).click();
      await expect.poll(() => mesa.score('Los Martes')).toEqual({ cards: line.cards + 1, tokens: Math.min(5, line.tokens + 1) });
      if (line.cards === 9) break;
    } else {
      await mesa.place(await mesa.gap(false));
      await mesa.reveal();
      await expect(mesa.heading('Nadie se lleva la carta')).toBeVisible();
      expect(await mesa.score('Cara Dura')).toMatchObject({ cards: 1 });
    }
    await mesa.button('Aceptar').click();
    await expect(mesa.button('Empezar turno')).toBeVisible();
  }

  expect(challenged).toBe(true);
  expect(purchases).toBeGreaterThan(0);
  await mesa.button('Ver el final').click();
  await expect(mesa.heading('Victoria de Los Martes')).toBeVisible();
  const line = page.getByRole('list', { name: 'Línea de Los Martes' });
  const years = (await line.locator('.carta-anio').allTextContents()).map(Number);
  expect(years).toHaveLength(10);
  expect(years).toEqual([...years].sort((a, b) => a - b));

  await mesa.button('Revancha').click();
  await expect(mesa.button('Empezar')).toBeVisible();
  await expect(page.getByLabel('Equipo 1', { exact: true })).toHaveValue('Los Martes');
  expect(errors).toEqual([]);
});

test('la décima carta también gana si se compra', async ({ page }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  await fillLine(page, 1);
  expect(await mesa.score('Los Martes')).toEqual({ cards: 9, tokens: 2 });
  await mesa.button(/^Comprar carta.*Los Martes$/).click();
  await page.getByRole('alertdialog').getByRole('button', { name: /^Comprar/ }).click();
  await expect(mesa.heading('Victoria de Los Martes')).toBeVisible();
  await expect(page.getByText('La carta que faltaba llegó comprándola.')).toBeVisible();
});
