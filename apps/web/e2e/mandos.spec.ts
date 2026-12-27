import { expect, test, type Locator } from '@playwright/test';
import { renderSVG } from 'uqr';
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
    await expect(page.locator('.mandos-lista li')).toContainText(way === 'directo' ? 'Eligiendo equipo' : 'por internet');
    await page.keyboard.press('Escape');

    const active = (await page.locator('.placa b').textContent())!;
    const rival = active === 'Los Martes' ? 'Cara Dura' : 'Los Martes';

    // Elige un equipo, pero es el único móvil: también empieza el turno del otro.
    await phone.getByRole('button', { name: rival }).click();
    await expect(phone.getByText('Mando de todos los equipos')).toBeVisible();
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

    // Y el HITSTER del rival, en el mismo móvil. La tele lo va enseñando.
    await phone.getByRole('button', { name: /^Sí, HITSTER/ }).click();
    await expect(page.getByRole('heading', { name: `HITSTER de ${rival}` })).toBeVisible();
    await phone.locator('.linea').getByRole('radio').first().check({ force: true });
    await phone.getByRole('button', { name: /^Confirmar HITSTER/ }).click();
    for (const screen of [page, phone]) await expect(screen.locator('.cartel-solucion')).toBeVisible({ timeout: 15_000 });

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
  await expect(page.locator('.mandos-lista li')).toContainText('Todos los equipos');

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
  await expect(phone.getByText('Mando de todos los equipos')).toBeVisible({ timeout: 25_000 });
  await expect(page.locator('.mandos-lista li')).toHaveCount(1);
  await expect(page.locator('.mandos-lista li')).toContainText('Todos los equipos');

  // Se cae la red del móvil para enviar: tras varios intentos vuelve a entrar sin tocar nada.
  await phone.route('**/relay/**', (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await phone.getByRole('button', { name: 'Empezar turno' }).click();
  await expect(phone.getByRole('heading', { name: 'Conectando con la pantalla…' })).toBeVisible({ timeout: 15_000 });
  await phone.unroute('**/relay/**');
  await expect(phone.getByText('Mando de todos los equipos')).toBeVisible({ timeout: 25_000 });
});

test('jugar en la tele: cada móvil elige equipo y nombre antes de empezar, y entra solo en la partida', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`tele: ${e.message}`));
  await prepare(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Jugar en la tele' }).click();
  await expect(page.locator('.tele-qr svg')).toBeVisible();
  const hash = new URL((await page.locator('.mandos-url').textContent())!).hash;
  const teams = page.locator('.tele-equipos li');

  // Un móvil habla directo y el otro, por una wifi que aísla los dispositivos.
  const phones = await Promise.all([true, false].map(async (direct, i) => {
    const phone = await context.newPage();
    if (!direct) await phone.addInitScript(() => Reflect.deleteProperty(window, 'RTCPeerConnection'));
    phone.on('pageerror', (e) => errors.push(`móvil ${i + 1}: ${e.message}`));
    await phone.goto(`/${hash}`);
    await phone.getByRole('button', { name: `Equipo ${i + 1}` }).click({ timeout: 25_000 });
    return phone;
  }));
  const [first, second] = phones as [typeof page, typeof page];
  // El que se quede en la sala con los dos dentro lleva solo el suyo.
  await expect(first.getByText(/Lleváis todos los equipos/)).toHaveCount(0);
  await expect(teams.filter({ hasText: '1 móvil' })).toHaveCount(2);
  await expect(page.getByRole('status')).toHaveText('Todos los equipos tienen su móvil.');

  // El nombre se escribe en el móvil y se ve en la tele. Uno repetido no llega.
  await first.getByLabel('Nombre del equipo').fill('Los Martes');
  await expect(teams.first()).toContainText('Los Martes');
  await second.getByLabel('Nombre del equipo').fill('los martes');
  await expect(second.getByRole('alert')).toHaveText('Este nombre ya lo tiene otro equipo.');
  await expect(teams.nth(1)).toContainText('Equipo 2');
  await second.getByLabel('Nombre del equipo').fill('Cara Dura');
  await expect(teams.nth(1)).toContainText('Cara Dura');

  // Ir a por las canciones y volver no pierde ni los equipos ni lo elegido.
  await page.getByRole('button', { name: 'Elegir canciones' }).click();
  await expect(page.getByLabel('Equipo 1')).toHaveValue('Los Martes');
  await page.getByRole('radio', { name: /icónicos/ }).check();
  await page.getByRole('button', { name: 'Móviles' }).click();
  await expect(teams.nth(1)).toContainText('Cara Dura');
  await page.getByRole('button', { name: 'Elegir canciones' }).click();
  await expect(page.getByRole('radio', { name: /icónicos/ })).toBeChecked();
  await page.getByRole('button', { name: 'Empezar' }).click();

  // Nadie toca los móviles: los dos aparecen en la partida, cada uno con su equipo.
  for (const [phone, name] of [[first, 'Los Martes'], [second, 'Cara Dura']] as const) {
    await expect(phone.getByText(`Mando de ${name}`)).toBeVisible();
    await expect(phone.getByRole('button', { name: 'Empezar turno' })).toBeVisible();
  }
  // Con un móvil por equipo, nadie empieza el turno del otro.
  const active = (await page.locator('.placa b').textContent())!;
  const [mine, theirs] = active === 'Los Martes' ? [first, second] : [second, first];
  await theirs.getByRole('button', { name: 'Empezar turno' }).click();
  await expect(theirs.getByRole('alert').filter({ hasText: 'Ahora decide el equipo en turno.' })).toBeVisible();
  await mine.getByRole('button', { name: 'Empezar turno' }).click();
  await expect(page.getByRole('heading', { name: 'Pulsad el disco', level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test('en la sala, si se quita el equipo de un móvil, ese móvil elige otro', async ({ page, context }) => {
  await prepare(page);
  await page.goto('/#/tele');
  await page.getByRole('button', { name: 'Añadir equipo' }).click();
  const hash = new URL((await page.locator('.mandos-url').filter({ hasText: 'mando' }).textContent())!).hash;
  const phone = await context.newPage();
  await phone.goto(`/${hash}`);
  await phone.getByRole('button', { name: 'Equipo 2' }).click({ timeout: 25_000 });
  await expect(page.locator('.tele-equipos li').nth(1)).toContainText('1 móvil');
  await page.getByRole('button', { name: 'Quitar Equipo 2' }).click();
  await expect(phone.getByRole('heading', { name: '¿Qué equipo sois?' })).toBeVisible();
  await expect(phone.getByRole('button', { name: 'Equipo 2' })).toHaveCount(0);
  await expect(page.getByRole('status')).toHaveText('1 móvil eligiendo equipo.');

  // Un móvil para todos también cuenta, y se puede cambiar de idea.
  await phone.getByRole('button', { name: 'Toda la mesa' }).click();
  await expect(page.getByRole('status')).toHaveText('1 móvil para toda la mesa.');
  await phone.getByRole('button', { name: 'Cambiar' }).click();

  // El tercero conserva su sitio aunque ahora sea el segundo de la lista, y lleva también el otro.
  await phone.getByRole('button', { name: 'Equipo 3' }).click();
  await expect(phone.getByText('Lleváis todos los equipos mientras no entre otro móvil.')).toBeVisible();
  await expect(page.getByRole('status')).toHaveText('Un móvil para todos los equipos. Si entra otro, cada uno lleva el suyo.');
  await expect(page.locator('.tele-equipos li').first()).toContainText('Comparte móvil');
  await page.getByRole('button', { name: 'Elegir canciones' }).click();
  await page.getByRole('button', { name: 'Empezar' }).click();
  await expect(phone.getByText('Mando de todos los equipos')).toBeVisible();
});

test('en la sala, si se quita un equipo mientras un móvil lo elige, la tele sabe que sigue eligiendo', async ({ page, context }) => {
  await prepare(page);
  await page.goto('/#/tele');
  await page.getByRole('button', { name: 'Añadir equipo' }).click();
  const hash = new URL((await page.locator('.mandos-url').filter({ hasText: 'mando' }).textContent())!).hash;
  const phone = await context.newPage();
  // Lo que dice el móvil tarda en llegar: el equipo se quita antes de que la tele sepa que lo ha elegido.
  await phone.addInitScript(() => {
    const send = RTCDataChannel.prototype.send;
    RTCDataChannel.prototype.send = function (this: RTCDataChannel, data: string) {
      setTimeout(() => (send as (data: string) => void).call(this, data), 1_500);
    } as typeof send;
  });
  await phone.goto(`/${hash}`);
  await phone.getByRole('button', { name: 'Equipo 2' }).click({ timeout: 25_000 });
  await page.getByRole('button', { name: 'Quitar Equipo 2' }).click();
  await expect(phone.getByRole('heading', { name: '¿Qué equipo sois?' })).toBeVisible();
  await page.waitForTimeout(2_000);
  await expect(page.getByRole('status')).toHaveText('1 móvil eligiendo equipo.');
  await phone.getByRole('button', { name: 'Equipo 3' }).click();
  await expect(page.locator('.tele-equipos li').nth(1)).toContainText('1 móvil');
});

for (const way of ['directo', 'por internet'] as const) {
  test(`la carta se ve moverse en la tele y en el otro móvil antes de confirmar (${way})`, async ({ page, context }) => {
    await prepare(page);
    const mesa = new Mesa(page);
    await mesa.create(['Los Martes', 'Cara Dura']);
    await mesa.button(/^Mandos/).click();
    const { hash } = new URL((await page.locator('.mandos-url').textContent())!);
    const active = (await page.locator('.placa b').textContent())!;
    const rival = active === 'Los Martes' ? 'Cara Dura' : 'Los Martes';
    const [mine, theirs] = (await Promise.all([active, rival].map(async (team) => {
      const phone = await context.newPage();
      if (way === 'por internet') await phone.addInitScript(() => Reflect.deleteProperty(window, 'RTCPeerConnection'));
      await phone.goto(`/${hash}`);
      await phone.getByRole('button', { name: team }).click({ timeout: 25_000 });
      return phone;
    }))) as [typeof page, typeof page];
    await page.keyboard.press('Escape');
    await mine.getByRole('button', { name: 'Empezar turno' }).click();
    await mine.getByRole('button', { name: /^Escuchar: / }).click();
    // El disco se pulsa en el móvil y tiene que sonar en la pantalla sin volver a tocarla.
    await expect(page.getByRole('heading', { name: '¿Dónde va esta canción?', level: 1 })).toBeVisible({ timeout: 20_000 });

    // Quien no coloca solo mira: sin huecos que elegir y sin botón de confirmar.
    await expect(theirs.locator('.accion p')).toHaveText(`${active} está pensando dónde va.`);
    await expect(theirs.locator('.linea').getByRole('radio')).toHaveCount(0);
    await expect(theirs.getByRole('button', { name: 'Confirmar' })).toHaveCount(0);

    // Elige un sitio y se arrepiente: los dos cambios se ven fuera sin haber confirmado.
    const gaps = mine.locator('.linea').getByRole('radio');
    for (const gap of [gaps.first(), gaps.last()]) {
      await gap.check({ force: true });
      const label = (await gap.getAttribute('aria-label'))!;
      const where = label.charAt(0).toLowerCase() + label.slice(1);
      await expect(page.locator('.accion p')).toContainText(where);
      await expect(page.locator('.linea').getByRole('radio', { name: label, exact: true })).toBeChecked();
      await expect(theirs.locator('.accion p')).toHaveText(`${active} la pone ${where}.`);
      await expect(theirs.locator('.linea [data-mueve="turno"]')).toContainText(label);
    }
    await mine.getByRole('button', { name: 'Confirmar' }).click();

    // El rival decide con la línea del otro equipo delante y la carta donde la han puesto.
    for (const screen of [page, theirs]) {
      await expect(screen.getByRole('heading', { name: '¿HITSTER?' })).toBeVisible();
      await expect(screen.getByRole('region', { name: `Línea de ${active}` }).locator('.hueco-puesta')).toContainText(active);
    }
    await expect(mine.getByText(`Lo decide ${rival}.`)).toBeVisible();
    await expect(mine.getByRole('button', { name: 'No', exact: true })).toHaveCount(0);

    // También se ve dónde la cambia él, y ya no puede cancelarlo.
    await theirs.getByRole('button', { name: /^Sí, HITSTER/ }).click();
    await expect(page.getByRole('heading', { name: `HITSTER de ${rival}` })).toBeVisible();
    // La carta se arrastra a la línea y ahí se queda.
    const drag = async (from: Locator, to: Locator | 'fuera') => {
      const a = (await from.boundingBox())!;
      const b = to === 'fuera' ? null : (await to.boundingBox())!;
      await theirs.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await theirs.mouse.down();
      await theirs.mouse.move(a.x + a.width / 2, a.y + a.height / 2 - 20, { steps: 3 });
      await theirs.mouse.move(b ? b.x + b.width / 2 : 200, b ? b.y + b.height / 2 : 120, { steps: 6 });
      if (!b) await expect(theirs.locator('.es-arrastrando')).toContainText('Soltadla para quitarla');
      await theirs.mouse.up();
    };
    const spots = theirs.locator('.linea .hueco');
    const loose = theirs.locator('.desafio .carta-oculta');
    const placed = theirs.locator('.linea .hueco.con-carta .carta-oculta');
    await drag(loose, spots.first());
    await expect(placed).toBeVisible();
    await expect(loose).toHaveCount(0);
    await expect(page.locator('.linea').getByRole('radio').first()).toBeChecked();
    await expect(mine.locator('.linea [data-mueve="turno"]')).toContainText(rival);

    // Al soltarla fuera vuelve al principio en todas las pantallas, y se puede volver a poner.
    await drag(placed, 'fuera');
    await expect(loose).toBeVisible();
    await expect(theirs.getByRole('button', { name: /^Confirmar HITSTER/ })).toBeDisabled();
    await expect(page.locator('.desafio .carta-oculta')).toBeVisible();
    await expect(page.locator('.linea').getByRole('radio', { checked: true })).toHaveCount(0);
    await expect(mine.locator('.linea [data-mueve="turno"]')).toHaveCount(0);
    await expect(mine.locator('.accion p')).toHaveText(`${rival} está pensando dónde va.`);
    await drag(loose, spots.first());
    await expect(page.locator('.linea').getByRole('radio').first()).toBeChecked();
    await expect(theirs.getByRole('button', { name: 'Cancelar' })).toHaveCount(0);
    await theirs.getByRole('button', { name: /^Confirmar HITSTER/ }).click();
    await expect(page.locator('.cartel-solucion')).toBeVisible({ timeout: 15_000 });
  });
}

test('desde la app instalada se escanea el QR de la tele sin pasar por la cámara del móvil', async ({ page, context }) => {
  await prepare(page);
  // En local el QR lleva la dirección de la red de casa. Aquí, la misma por la que entra el móvil.
  await page.route('**/signal/direcciones', (route) => route.fulfill({ json: { addresses: ['localhost'] } }));
  await page.goto('/#/tele');
  const code = await page.locator('.tele-qr svg').evaluate((svg) => svg.outerHTML);

  // La cámara ve primero un código de otra web y luego el de la tele, algo torcido.
  const phone = await context.newPage();
  await phone.addInitScript(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 960, height: 720 });
    const pen = canvas.getContext('2d')!;
    let picture: HTMLImageElement | null = null;
    setInterval(() => {
      pen.fillStyle = '#4a4470';
      pen.fillRect(0, 0, 960, 720);
      if (!picture) return;
      pen.save();
      pen.translate(480, 360);
      pen.rotate(0.12);
      pen.drawImage(picture, -190, -190, 380, 380);
      pen.restore();
    }, 60);
    Object.assign(window, {
      enfocar: async (svg: string) => {
        const next = new Image();
        next.src = `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg', '<svg width="380" height="380"'))}`;
        await next.decode();
        picture = next;
      },
      // Lo que se ve al copiar el vídeo, que es de donde lee la app.
      imagen: () => {
        const video = document.querySelector('video')!;
        const copy = document.createElement('canvas').getContext('2d')!;
        copy.drawImage(video, 0, 0, 40, 30);
        const { data } = copy.getImageData(0, 0, 40, 30);
        // El fondo es oscuro: solo hay algo claro cuando ya ha llegado el código.
        const light = Math.max(...data.filter((_, i) => i % 4 === 0));
        return { seen: light > 190, detail: `${video.videoWidth}x${video.videoHeight}, estado ${video.readyState}, segundo ${video.currentTime}, claro ${light}` };
      },
      // Pone el dibujo en lugar del vídeo.
      sinVideo: () => {
        const draw = CanvasRenderingContext2D.prototype.drawImage as (...args: unknown[]) => void;
        CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, source: unknown, ...rest: unknown[]) {
          draw.call(this, source instanceof HTMLVideoElement ? canvas : source, ...rest);
        } as typeof CanvasRenderingContext2D.prototype.drawImage;
        Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', { get: () => canvas.width });
        Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', { get: () => canvas.height });
      },
    });
    const devices = { getUserMedia: async () => canvas.captureStream(15) };
    Object.defineProperty(navigator, 'mediaDevices', { get: () => devices });
  });
  await phone.goto('/#/unirse');
  await expect(phone.getByRole('status')).toContainText('Está en la pantalla grande', { timeout: 15_000 });
  const show = (svg: string) => phone.evaluate((svg) => (window as unknown as { enfocar: (svg: string) => Promise<void> }).enfocar(svg), svg);
  await show(renderSVG('https://example.com/'));
  // Hay navegadores de prueba a los que no les llega imagen de una cámara simulada. El lector se prueba igual.
  type Camera = { imagen: () => { seen: boolean; detail: string }; sinVideo: () => void };
  const look = () => phone.evaluate(() => (window as unknown as Camera).imagen());
  await expect.poll(async () => (await look()).seen, { timeout: 4_000 }).toBe(true).catch(async () => {
    console.log(`Cámara simulada sin imagen: ${(await look()).detail}`);
    await phone.evaluate(() => (window as unknown as Camera).sinVideo());
  });
  await expect(phone.getByRole('status')).toContainText('Ese código no es de HITSTER', { timeout: 20_000 });
  await show(code);
  await expect(phone.getByRole('heading', { name: '¿Qué equipo sois?' })).toBeVisible({ timeout: 25_000 });
  await phone.getByRole('button', { name: 'Equipo 2' }).click();
  await expect(page.locator('.tele-equipos li').nth(1)).toContainText('1 móvil');
});
