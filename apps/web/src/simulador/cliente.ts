import { inPack, PACKS } from '@hitster/contracts';
import type { GameClient } from '../contrato/cliente';
import type { CatalogInfo, CommandEnvelope, CommandResult, CreateGameInput, GameView, PackId } from '../contrato/tipos';
import type { AudioMode } from '../contrato/tipos';
import { catalogSongs, songById, type CatalogSong } from './catalogo';
import { apply, CLIP_MS, clipMsOf, clipRef, createState, RuleError, toView, type SimState } from './motor';
import { defaultOptions, readOptions, writeOptions } from './opciones';
import { renderClip, renderSoundCheck } from './sintetizador';

/** Dónde guarda la partida y la memoria del grupo. El modo sin conexión usa las suyas. */
export interface LocalKeys {
  game: string;
  history: string;
}

/** Devuelve una URL de `<audio>` con el corte de una canción. */
export type LocalAudio = (song: CatalogSong, kind: AudioMode) => Promise<string>;

const demoKeys: LocalKeys = { game: 'microsurco.sim.partida', history: 'microsurco.sim.historial' };
/** El audio de la demo se sintetiza a partir del id de la canción. */
const synthesized = (durationMs: number): LocalAudio => (song, kind) =>
  renderClip(song, kind, durationMs).then((blob) => URL.createObjectURL(blob));
/** Audio imposible de decodificar: provoca el mismo error que un clip dañado. */
const BROKEN_AUDIO = 'data:audio/wav;base64,UklGRgAAAABXQVZF';

const read = <T>(key: string, fallback: T): T => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') ?? fallback;
  } catch {
    return fallback;
  }
};

/**
 * Hace de servidor dentro del navegador: guarda la partida, valida versión e
 * idempotencia y entrega el audio. La interfaz solo lo conoce como GameClient.
 */
export class SimulatedClient implements GameClient {
  private clips = new Map<string, Promise<string>>();
  private broken = new Set<string>();

  /** Sin `audio`, sintetiza la demo. El modo sin conexión pasa el audio de su paquete. */
  constructor(
    private readonly keys: LocalKeys = demoKeys,
    private readonly audio?: LocalAudio,
  ) {}

  async catalog(pack: PackId | null = null): Promise<CatalogInfo> {
    const byYear: Record<string, number> = {};
    const byGenreYear: Record<string, Record<string, number>> = {};
    const byFame: CatalogInfo['byFame'] = {};
    const all = catalogSongs();
    const songs = all.filter((song) => inPack(song, pack));
    const byPack = Object.fromEntries(PACKS.map((id) => [id, all.filter((song) => inPack(song, id)).length]));
    for (const song of songs) {
      byYear[song.year] = (byYear[song.year] ?? 0) + 1;
      if (song.fame !== undefined) {
        const years = ((byFame[song.fame] ??= {})[song.genre ?? ''] ??= {});
        years[song.year] = (years[song.year] ?? 0) + 1;
      }
      if (!song.genre) continue;
      const row = (byGenreYear[song.genre] ??= {});
      row[song.year] = (row[song.year] ?? 0) + 1;
    }
    return { families: songs.length, byYear, byGenreYear, byFame, byPack };
  }

  async createGame(input: CreateGameInput): Promise<CommandResult> {
    await this.wait();
    const options = readOptions();
    try {
      const state = createState(input, {
        id: `partida-${Date.now().toString(36)}`,
        seed: options.seed ?? Math.floor(Math.random() * 2 ** 31),
        // Los 10 s de serie no pisan lo que elija la mesa. Otro valor es un ensayo del panel.
        clipMs: options.clipMs === defaultOptions.clipMs ? undefined : options.clipMs,
        recent: read<string[]>(this.keys.history, []),
        usedClues: read<string[]>(`${this.keys.history}.pistas`, []),
        script: options.script,
      });
      this.forgetClips();
      this.save(state);
      return { ok: true, game: toView(state) };
    } catch (error) {
      return this.rejection(error, null);
    }
  }

  async getGame(gameId: string): Promise<GameView | null> {
    await this.wait();
    const state = this.load(gameId);
    return state && toView(state);
  }

  async getCurrentGame(): Promise<GameView | null> {
    const state = read<SimState | null>(this.keys.game, null);
    return state && state.phase !== 'finished' && state.phase !== 'setup' ? toView(state) : null;
  }

  async send(gameId: string, { commandId, expectedVersion, command }: CommandEnvelope): Promise<CommandResult> {
    await this.wait();
    const state = this.load(gameId);
    if (!state) return { ok: false, error: { code: 'not_found', message: 'Esta partida ya no existe.' }, game: null };
    // Un reintento del mismo comando devuelve lo ya registrado, sin aplicarlo otra vez.
    if (state.applied.includes(commandId)) return { ok: true, game: toView(state) };
    if (expectedVersion !== state.version) {
      return {
        ok: false,
        error: { code: 'version_conflict', message: 'La partida había cambiado. Ya está actualizada.' },
        game: toView(state),
      };
    }
    try {
      const next = apply(state, command);
      next.applied = [...state.applied.slice(-40), commandId];
      this.save(next);
      this.remember(state, next);
      const { dropResponses } = readOptions();
      if (dropResponses > 0) {
        writeOptions({ dropResponses: dropResponses - 1 });
        return { ok: false, error: { code: 'network', message: 'Se ha perdido la conexión.' }, game: null };
      }
      return { ok: true, game: toView(next) };
    } catch (error) {
      return this.rejection(error, toView(state));
    }
  }

  async clipUrl(gameId: string, ref: string): Promise<string> {
    await this.wait();
    const state = this.load(gameId);
    const round = state?.round;
    const clip = round && (['main', 'hint'] as const).find((name) => clipRef(round, name) === ref);
    if (!state || !round || !clip) throw new Error('Ese fragmento ya no está disponible.');

    const fault = clip === 'main' ? 'mainFault' : 'hintFault';
    const pending = readOptions()[fault];
    if (pending !== 'ninguno') {
      writeOptions({ [fault]: 'ninguno' });
      if (pending === 'siempre') this.broken.add(ref);
      return BROKEN_AUDIO;
    }
    if (this.broken.has(ref)) return BROKEN_AUDIO;

    const kind = clip === 'main' ? round.main.kind : 'iconic';
    let url = this.clips.get(ref);
    if (!url) {
      url = (this.audio ?? synthesized(clipMsOf(state, clip)))(songById(round.songId), kind);
      this.clips.set(ref, url);
    }
    return url;
  }

  async songUrl(gameId: string, songId: string): Promise<string> {
    const state = this.load(gameId);
    const view = state && toView(state);
    const shown = view && [...view.teams.flatMap((team) => team.cards), ...(view.round?.result ? [view.round.result.card] : [])];
    if (!shown?.some((card) => card.id === songId)) throw new Error('Esa canción todavía no se ha revelado.');
    let url = this.clips.get(songId);
    if (!url) {
      url = (this.audio ?? synthesized(CLIP_MS))(songById(songId), 'iconic');
      this.clips.set(songId, url);
    }
    return url;
  }

  async soundCheckUrl(): Promise<string> {
    return URL.createObjectURL(await renderSoundCheck());
  }

  async reportAnswer(gameId: string, report: { roundId: string; field: 'artist' | 'title' }): Promise<CommandResult> {
    await this.wait();
    const state = this.load(gameId);
    if (!state) return { ok: false, error: { code: 'not_found', message: 'Esta partida ya no existe.' }, game: null };
    const round = state.round;
    const view = toView(state);
    if (round?.id !== report.roundId || !round.result) {
      return { ok: false, error: { code: 'not_allowed', message: 'Solo puedes avisar sobre una respuesta revelada en esta ronda.' }, game: view };
    }
    const answer = round.result.answer.submitted[report.field];
    const correct = report.field === 'artist' ? round.result.answer.artistCorrect : round.result.answer.titleCorrect;
    if (answer && correct) {
      return { ok: false, error: { code: 'not_allowed', message: 'No hay una respuesta pendiente de revisar en ese campo.' }, game: view };
    }
    return { ok: true, game: view };
  }

  /** Solo para la demo y las pruebas: la canción oculta del turno. */
  peek(): CatalogSong | null {
    const state = read<SimState | null>(this.keys.game, null);
    return state?.round ? songById(state.round.songId) : null;
  }

  private load(gameId: string): SimState | null {
    const state = read<SimState | null>(this.keys.game, null);
    return state?.id === gameId ? state : null;
  }

  private save(state: SimState): void {
    localStorage.setItem(this.keys.game, JSON.stringify(state));
  }

  private wait(): Promise<void> {
    return new Promise((done) => setTimeout(done, readOptions().latencyMs));
  }

  private rejection(error: unknown, game: GameView | null): CommandResult {
    if (error instanceof RuleError) return { ok: false, error: { code: error.code, message: error.message }, game };
    throw error;
  }

  private forgetClips(): void {
    for (const url of this.clips.values()) void url.then((value) => URL.revokeObjectURL(value));
    this.clips.clear();
    this.broken.clear();
  }

  /** Memoria mínima del grupo: las cartas vistas van al final del siguiente mazo. */
  private remember(before: SimState, after: SimState): void {
    if (after.usedClues && after.usedClues.length !== before.usedClues?.length) {
      localStorage.setItem(`${this.keys.history}.pistas`, JSON.stringify(after.usedClues.slice(-1_000)));
    }
    const gone = before.deck.filter((id) => !after.deck.includes(id));
    if (!gone.length) return;
    const history = read<string[]>(this.keys.history, []).filter((id) => !gone.includes(id));
    localStorage.setItem(this.keys.history, JSON.stringify([...history, ...gone].slice(-200)));
  }
}
