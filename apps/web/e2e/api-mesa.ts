import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, type Page } from '@playwright/test';
import { Mesa } from './mesa';

const execFileAsync = promisify(execFile);
const BROKEN_WAV = Buffer.from('UklGRgAAAABXQVZF', 'base64');

export const API = process.env.HITSTER_E2E === 'api';

/** Acelera los clips de 10 s para que una partida entera quepa en la prueba. */
export async function prepareApi(page: Page, speed = true) {
  if (!speed) return;
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function playFast() {
      this.playbackRate = 8;
      return play.call(this);
    };
  });
}

export async function gameIdOf(page: Page) {
  const id = await page.evaluate(() => location.hash.split('/').pop() ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error(`No hay partida en la URL: ${id}`);
  return id;
}

/** Solo para las pruebas: la API no envía la canción oculta a la interfaz. */
/** La misma base que la API. Sin `DATABASE_URL`, la de desarrollo. */
const database = process.env.DATABASE_URL ? new URL(process.env.DATABASE_URL).pathname.slice(1) || 'hitster' : 'hitster';

export async function peekSong(page: Page) {
  const gameId = await gameIdOf(page);
  const sql = `SELECT id || E'\\t' || (metadata->>'title') || E'\\t' || (metadata->>'artist') || E'\\t' || (metadata->>'year') FROM catalog_songs WHERE id = (SELECT state->'round'->>'songId' FROM games WHERE id = '${gameId}')`;
  const { stdout } = await execFileAsync('docker', [
    'exec',
    'hitster-motor-db-1',
    'psql',
    '-U',
    'hitster',
    '-d',
    database,
    '-tAc',
    sql,
  ]);
  const [id, title, artist, year] = stdout.trim().split('\t');
  if (!id || !title || !artist || !year) throw new Error(`No se pudo leer la canción oculta de ${gameId}: ${stdout}`);
  return { id, title, artist, year: Number(year) };
}

export class MesaApi extends Mesa {
  song = () => peekSong(this.page);

  async gap(valid: boolean) {
    const { year } = await this.song();
    for (const gap of await this.gaps().all()) {
      const label = (await gap.getAttribute('aria-label'))!;
      const years = label.match(/\d{4}/g)!.map(Number);
      const fits = label.startsWith('Antes')
        ? year <= years[0]!
        : label.startsWith('Después')
          ? year >= years[0]!
          : year >= years[0]! && year <= years.at(-1)!;
      if (fits === valid) return gap;
    }
    throw new Error(`No hay un hueco ${valid ? 'válido' : 'erróneo'} para ${year}`);
  }
}

export async function breakAudio(page: Page, which: 'once' | 'always', clip: 'main' | 'hint' | 'any' = 'any') {
  let hits = 0;
  await page.route('**/games/*/audio/**', async (route) => {
    const url = route.request().url();
    const match = clip === 'any' || (clip === 'main' ? url.endsWith('-a') : url.endsWith('-b'));
    if (!match) return route.continue();
    hits += 1;
    if (which === 'once' && hits > 1) return route.continue();
    await route.fulfill({ status: 200, contentType: 'audio/wav', body: BROKEN_WAV });
  });
}

export async function activeName(page: Page) {
  return (await page.locator('.placa b').textContent())!;
}

export async function expectApiUp() {
  const response = await fetch('http://127.0.0.1:5174/health');
  expect(response.ok, 'La API tiene que estar en http://127.0.0.1:5174').toBeTruthy();
}
