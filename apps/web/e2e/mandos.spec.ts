import { expect, test } from '@playwright/test';
import { Mesa, prepare } from './mesa';

for (const way of ['directo', 'por internet'] as const) {
  test(`un móvil se conecta por el QR (${way}) y maneja la partida; suena en la pantalla`, async ({ page, context }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(`pantalla: ${e.message}`));
    await prepare(page);
    const mesa = new Mesa(page);
    await mesa.create(['Los Martes', 'Cara Dura']);

    // La pantalla abre la sala y enseña el QR con la dirección del mando.
    await mesa.button(/^Mandos/).click();
    const url = (await page.locator('.mandos-url').textContent())!;
    expect(url).toMatch(/\/#\/mando\/[a-z0-9]{8,40}$/);
    await expect(page.locator('.mandos-qr svg')).toBeVisible();

    const phone = await context.newPage();
    // Una wifi que aísla los dispositivos: el móvil no puede abrir el canal directo.
    if (way === 'por internet') await phone.addInitScript(() => Reflect.deleteProperty(window, 'RTCPeerConnection'));
    phone.on('pageerror', (e) => errors.push(`mando: ${e.message}`));
    await phone.goto(new URL(url).hash.replace(/^/, '/'));
    await expect(phone.getByRole('heading', { name: '¿Quién lleva este mando?' })).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('.mandos-lista li')).toHaveCount(1);
    await expect(page.locator('.mandos-lista li')).toContainText(way === 'directo' ? 'Toda la mesa' : 'por internet');
    await page.keyboard.press('Escape');

    const active = (await page.locator('.placa b').textContent())!;
    const rival = active === 'Los Martes' ? 'Cara Dura' : 'Los Martes';

    // Un mando de equipo no puede empezar el turno del otro.
    await phone.getByRole('button', { name: rival }).click();
    await expect(phone.getByText(`Mando de ${rival}`)).toBeVisible();
    await expect(phone.getByRole('button', { name: 'Empezar turno' })).toBeVisible();
    await phone.getByRole('button', { name: 'Empezar turno' }).click();
    await expect(phone.getByRole('alert').filter({ hasText: 'Ahora decide el equipo en turno.' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Empezar turno' })).toBeVisible();

    // El equipo en turno sí: la pantalla cambia sola y el disco del móvil hace sonar la pantalla.
    await phone.getByRole('button', { name: 'Cambiar' }).click();
    await phone.getByRole('button', { name: active }).click();
    await phone.getByRole('button', { name: 'Empezar turno' }).click();
    await expect(page.getByRole('heading', { name: 'Pulsad el disco', level: 1 })).toBeVisible();
    await phone.getByRole('button', { name: /^Escuchar: / }).click();
    await expect(page.getByRole('heading', { name: '¿Dónde va esta canción?', level: 1 })).toBeVisible({ timeout: 20_000 });
    await expect(phone.getByRole('heading', { name: '¿Dónde va esta canción?', level: 1 })).toBeVisible();

    // Colocar desde el móvil también llega a la pantalla.
    const gap = phone.locator('.linea').getByRole('radio').first();
    await gap.click();
    await phone.getByRole('button', { name: 'Confirmar' }).click();
    await expect(page.locator('.mesa')).not.toHaveAttribute('data-fase', /listening|placing/);

    expect(errors).toEqual([]);
  });
}

test('el mando por internet vuelve solo a su sitio si se corta, y no deja otro repetido al recargar', async ({ page, context }) => {
  await prepare(page);
  const mesa = new Mesa(page);
  await mesa.create(['Los Martes', 'Cara Dura']);
  await mesa.button(/^Mandos/).click();
  const url = (await page.locator('.mandos-url').textContent())!;
  const phone = await context.newPage();
  await phone.addInitScript(() => Reflect.deleteProperty(window, 'RTCPeerConnection'));
  await phone.goto(`/${new URL(url).hash}`);
  await phone.getByRole('button', { name: 'Cara Dura' }).click({ timeout: 25_000 });
  await expect(page.locator('.mandos-lista li')).toHaveCount(1);
  await expect(page.locator('.mandos-lista li')).toContainText('Cara Dura');

  // Las carátulas del paquete solo las tiene la pantalla: el mando se las pide.
  const image = await page.screenshot({ type: 'jpeg' });
  await page.route('**/paquete/covers/prueba.jpg', (route) => route.fulfill({ contentType: 'image/jpeg', body: image }));
  const cover = await phone.evaluate(async () => {
    const path = '/src/caratulas.ts';
    const module = (await import(/* @vite-ignore */ path)) as { remoteCover: (cover: string) => Promise<string | null> | null };
    return module.remoteCover('/paquete/covers/prueba.jpg');
  });
  expect(cover).toMatch(/^data:image\/jpeg;base64,/);

  await phone.reload();
  await expect(phone.getByText('Mando de Cara Dura')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.mandos-lista li')).toHaveCount(1);
  await expect(page.locator('.mandos-lista li')).toContainText('Cara Dura');

  // Se cae la red del móvil para enviar: tras varios intentos vuelve a entrar sin tocar nada.
  await phone.route('**/relay/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await phone.getByRole('button', { name: 'Empezar turno' }).click();
  await expect(phone.getByRole('heading', { name: 'Conectando con la pantalla…' })).toBeVisible({ timeout: 15_000 });
  await phone.unroute('**/relay/**');
  await expect(phone.getByText('Mando de Cara Dura')).toBeVisible({ timeout: 25_000 });
});
