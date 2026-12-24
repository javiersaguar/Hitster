import type { GameClient } from '../contrato/cliente';
import type { CatalogInfo, CommandEnvelope, CommandResult, CreateGameInput, GameView, PackId } from '../contrato/tipos';
import { renderSoundCheck } from '../simulador/sintetizador';

const jsonHeaders = { Accept: 'application/json', 'Content-Type': 'application/json' };

const network = (game: GameView | null = null): CommandResult => ({
  ok: false,
  error: { code: 'network', message: 'Se ha perdido la conexión.' },
  game,
});

async function readResult(response: Response): Promise<CommandResult> {
  try {
    const body = (await response.json()) as CommandResult;
    if (body && typeof body === 'object' && 'ok' in body) return body;
  } catch {
    /* El cuerpo no es un CommandResult. */
  }
  if (response.status === 404) {
    return { ok: false, error: { code: 'not_found', message: 'No se encontró la partida de este grupo.' }, game: null };
  }
  return network();
}

async function request(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(path, { credentials: 'include', ...init });
}

/**
 * Cliente de la API local. Las pantallas siguen hablando con GameClient:
 * cookie de grupo, CommandResult incluso en 4xx y audio del mismo origen.
 */
export class HttpClient implements GameClient {
  async createGame(input: CreateGameInput): Promise<CommandResult> {
    return this.postGame(input);
  }

  async catalog(pack?: PackId | null): Promise<CatalogInfo> {
    const empty: CatalogInfo = { families: 0, byYear: {}, byGenreYear: {}, byFame: {}, byPack: {} };
    try {
      const response = await request(pack ? `/catalog?pack=${pack}` : '/catalog', { headers: { Accept: 'application/json' } });
      if (!response.ok) return empty;
      const body = (await response.json()) as Partial<CatalogInfo>;
      return {
        families: typeof body.families === 'number' ? body.families : 0,
        byYear: body.byYear && typeof body.byYear === 'object' ? body.byYear : {},
        byGenreYear: body.byGenreYear && typeof body.byGenreYear === 'object' ? body.byGenreYear : {},
        byFame: body.byFame && typeof body.byFame === 'object' ? body.byFame : {},
        byPack: body.byPack && typeof body.byPack === 'object' ? body.byPack : {},
      };
    } catch {
      return empty;
    }
  }

  async getGame(gameId: string): Promise<GameView | null> {
    try {
      const response = await request(`/games/${encodeURIComponent(gameId)}`, { headers: { Accept: 'application/json' } });
      if (response.status === 404) return null;
      if (!response.ok) return null;
      return (await response.json()) as GameView;
    } catch {
      return null;
    }
  }

  async getCurrentGame(): Promise<GameView | null> {
    try {
      const response = await request('/games/current', { headers: { Accept: 'application/json' } });
      if (!response.ok) return null;
      const game = (await response.json()) as GameView | null;
      if (!game || game.phase === 'setup' || game.phase === 'finished') return null;
      return game;
    } catch {
      return null;
    }
  }

  async send(gameId: string, envelope: CommandEnvelope): Promise<CommandResult> {
    try {
      const response = await request(`/games/${encodeURIComponent(gameId)}/commands`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(envelope),
      });
      return readResult(response);
    } catch {
      return network();
    }
  }

  async clipUrl(gameId: string, clipRef: string): Promise<string> {
    return `/games/${encodeURIComponent(gameId)}/audio/${encodeURIComponent(clipRef)}`;
  }

  async songUrl(gameId: string, songId: string): Promise<string> {
    return `/games/${encodeURIComponent(gameId)}/cards/${encodeURIComponent(songId)}/audio`;
  }

  async soundCheckUrl(): Promise<string> {
    return URL.createObjectURL(await renderSoundCheck());
  }

  async reportAnswer(gameId: string, report: { roundId: string; field: 'artist' | 'title' }): Promise<CommandResult> {
    try {
      const response = await request(`/games/${encodeURIComponent(gameId)}/answer-reports`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(report),
      });
      return readResult(response);
    } catch {
      return network();
    }
  }

  private async postGame(input: CreateGameInput): Promise<CommandResult> {
    try {
      const response = await request('/games', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(input),
      });
      return readResult(response);
    } catch {
      return network();
    }
  }
}
