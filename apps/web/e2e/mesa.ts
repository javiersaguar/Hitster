import { expect, type Locator, type Page } from '@playwright/test';
import type { CatalogSong } from '../src/simulador/catalogo';
import type { SimOptions } from '../src/simulador/opciones';

declare global {
  interface Window {
    microsurcoSim: { peek(): CatalogSong | null };
  }
}

export const SHORT = 700;

/** Deja listo el simulador antes de abrir la página. Al recargar respeta lo que ya haya cambiado. */
export async function prepare(page: Page, options: Partial<SimOptions> = {}) {
  await page.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key!)) localStorage.setItem(key!, value!);
    },
    ['microsurco.sim.opciones', JSON.stringify({ seed: 11, clipMs: SHORT, latencyMs: 0, ...options })],
  );
}

/** Adelanta la partida guardada hasta nueve cartas, para no repetir todos los turnos. */
export async function fillLine(page: Page, teams: number) {
  await page.evaluate((count) => {
    const key = 'microsurco.sim.partida';
    const state = JSON.parse(localStorage.getItem(key)!);
    for (const team of state.teams.slice(0, count)) {
      for (const songId of state.deck.splice(0, 8)) team.cards.push({ songId, source: 'placement' });
      // El catálogo está numerado por año, así que ordenar por id ordena la línea.
      team.cards.sort((a: { songId: string }, b: { songId: string }) => a.songId.localeCompare(b.songId));
    }
    localStorage.setItem(key, JSON.stringify(state));
  }, teams);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Empezar turno' })).toBeVisible();
}

/** La mesa vista por quien maneja la pantalla: solo usa lo que se ve y se oye. */
export class Mesa {
  constructor(readonly page: Page) {}

  button = (name: string | RegExp) => this.page.getByRole('button', { name });
  heading = (name: string | RegExp) => this.page.getByRole('heading', { name, level: 1 });
  gaps = () => this.page.locator('.linea').getByRole('radio');

  async create(
    names: string[],
    mode: 'Primeros 10 s' | '10 s icónicos' = 'Primeros 10 s',
    options: { seconds?: number; hintSeconds?: number; years?: [number, number]; genres?: string[] } = {},
  ) {
    await this.page.goto('/');
    await this.button('Crear partida').click();
    for (let i = 2; i < names.length; i++) await this.button('Añadir equipo').click();
    for (const [i, name] of names.entries()) await this.page.getByLabel(`Equipo ${i + 1}`, { exact: true }).fill(name);
    // El modo primero: su nombre cambia con los segundos elegidos.
    await this.page.getByRole('radio', { name: mode }).check();
    if (options.seconds) await this.page.getByLabel('Cada canción').fill(String(options.seconds));
    if (options.hintSeconds) await this.page.getByLabel(/^La parte icónica/).fill(String(options.hintSeconds));
    if (options.genres) {
      for (const box of await this.page.locator('.genero input').all()) {
        const name = (await box.locator('..').innerText()).split('\n')[0]!.replace(/\d+$/, '').trim();
        await box.setChecked(options.genres.includes(name));
      }
    }
    if (options.years) {
      await this.page.getByLabel('Desde').selectOption(String(options.years[0]));
      await this.page.getByLabel('Hasta').selectOption(String(options.years[1]));
    }
    await this.button('Empezar').click();
    await expect(this.button('Empezar turno')).toBeVisible();
  }

  async buy(team: string) {
    await this.button(new RegExp(`^Comprar carta.*${team}$`)).click();
    await this.page.getByRole('alertdialog').getByRole('button', { name: /^Comprar/ }).click();
    await expect(this.page.getByRole('alertdialog')).toBeHidden();
  }

  /** Escucha entera del fragmento principal. */
  async listen() {
    await this.button(/^Escuchar: /).click();
    await expect(this.heading('¿Dónde va esta canción?')).toBeVisible({ timeout: 20_000 });
  }

  song = async () => (await this.page.evaluate(() => window.microsurcoSim.peek()))!;

  /** Los huecos libres que valen, o los que no, según el año real. */
  async gap(valid: boolean): Promise<Locator> {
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

  async place(gap: Locator) {
    await gap.check();
    await this.page.getByRole('button', { name: 'Confirmar', exact: true }).click();
    await expect(this.heading(/HITSTER|Carta para|Nadie se lleva la carta|Se revela la canción/)).toBeVisible();
  }

  /** Sin hueco concreto, elige el primero libre. */
  async challenge(team: string, gap?: string) {
    await expect(this.page.locator('.cartel-kicker')).toHaveText(team);
    await this.button(/^Sí, HITSTER/).click();
    await (gap ? this.page.getByRole('radio', { name: gap, exact: true }) : this.gaps().first()).check();
    await this.button(/^Confirmar HITSTER/).click();
    await expect(this.page.locator('.cartel-solucion').or(this.page.locator('.cartel-kicker'))).toBeVisible();
    if (await this.page.locator('.cartel-kicker').isVisible()) {
      await expect(this.page.locator('.cartel-kicker')).not.toHaveText(team);
    }
  }

  async reveal() {
    await expect(async () => {
      if (await this.page.locator('.cartel-solucion').isVisible()) return;
      const no = this.page.getByRole('button', { name: 'No', exact: true });
      if ((await no.count()) > 0 && (await no.isEnabled())) await no.click();
      await expect(this.page.locator('.cartel-solucion')).toBeVisible({ timeout: 1_000 });
    }).toPass({ timeout: 15_000 });
  }

  /** Cartas y fichas de un equipo, tal y como las dice el marcador. */
  async score(team: string) {
    const row = this.page.getByRole('list', { name: 'Marcador' }).getByRole('listitem').filter({ hasText: team });
    const cards = await row.locator('.marcador-cartas b').textContent();
    const tokens = await row.locator('.fichas .solo-lector').textContent();
    return { cards: parseInt(cards!), tokens: parseInt(tokens!) };
  }
}
