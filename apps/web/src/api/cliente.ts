import type { GameClient } from '../contrato/cliente';
import type { CommandEnvelope, CommandResult, CreateGameInput, GameView } from '../contrato/tipos';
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
    const first = await this.postGame(input);
    // Una partida abierta impide crear otra en el mismo grupo. Un grupo nuevo
    // deja seguir; la revancha, con la anterior ya cerrada, conserva el grupo.
    if (first.ok || first.error.code !== 'not_allowed' || !first.game) return first;
    try {
      const opened = await request('/groups', { method: 'POST', headers: { Accept: 'application/json' } });
      if (!opened.ok) return first;
    } catch {
      return network();
    }
    return this.postGame(input);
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
