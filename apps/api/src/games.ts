import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { inPack, type CatalogInfo, type CommandEnvelope, type CommandResult, type CreateGameInput, type ErrorCode, type GameView, type PackId } from '@hitster/contracts';
import { apply, createState, extraCards, familiesByFame, familiesByGenreYear, familiesByPack, familiesByYear, minimumDeck, newlyExposed, resolveClip, RuleError, toView, type GameState } from '@hitster/game';
import { loadCatalog } from './catalog.ts';
import { transaction } from './database.ts';

export const rejected = (code: ErrorCode, message: string, game: GameView | null = null): CommandResult =>
  ({ ok: false, error: { code, message }, game });
const notFound = () => rejected('not_found', 'No se encontró la partida de este grupo.');

export async function getGame(db: Pool | PoolClient, groupId: string, id?: string, lock = false): Promise<GameState | null> {
  const { rows } = id
    ? await db.query<{ state: GameState }>(
      `SELECT state FROM games WHERE group_id = $1 AND id = $2 ${lock ? 'FOR UPDATE' : ''}`, [groupId, id],
    )
    : await db.query<{ state: GameState }>(
      "SELECT state FROM games WHERE group_id = $1 AND state->>'phase' <> 'finished'", [groupId],
    );
  return rows[0]?.state ?? null;
}

export async function getView(pool: Pool, groupId: string, id?: string): Promise<GameView | null> {
  const game = await getGame(pool, groupId, id);
  if (!game) return null;
  const catalog = await loadCatalog(pool);
  return toView(game, catalog.songs, catalog.available);
}

export async function createGame(pool: Pool, groupId: string, input: CreateGameInput): Promise<CommandResult> {
  return transaction(pool, async (client) => {
    await client.query('INSERT INTO game_groups(id) VALUES ($1) ON CONFLICT DO NOTHING', [groupId]);
    await client.query('SELECT id FROM game_groups WHERE id = $1 FOR UPDATE', [groupId]);
    const catalog = await loadCatalog(client);
    const current = await getGame(client, groupId);
    const { rows } = await client.query<{ family_id: string }>(`
      SELECT family_id FROM group_exposures WHERE group_id = $1
      GROUP BY family_id ORDER BY max(sequence) DESC LIMIT 200
    `, [groupId]);
    try {
      const game = createState(input, {
        id: randomUUID(),
        seed: randomBytes(4).readUInt32LE(),
        songs: catalog.eligible,
        recent: rows.map((row) => row.family_id),
      });
      if (game.deck.ids.length < minimumDeck(input.teams.length, game.config.targetCards, game.config.startingCards, extraCards(input.teams))) {
        return rejected('deck_empty', input.pack || input.years || input.genres || input.fame
          ? `Con esa selección solo hay ${game.deck.ids.length} canciones. Ampliadla.`
          : 'El mazo es demasiado pequeño para que un equipo llegue a la meta.');
      }
      if (current) {
        // La mesa pidió otra partida: se cierra la abierta sin ganador y se conserva el grupo.
        const closed = structuredClone(current);
        closed.phase = 'finished';
        closed.version += 1;
        await client.query('UPDATE games SET state = $2 WHERE id = $1', [current.id, closed]);
      }
      await client.query('INSERT INTO games(id, group_id, state) VALUES ($1, $2, $3)', [game.id, groupId, game]);
      return { ok: true, game: toView(game, catalog.songs, catalog.available) };
    } catch (error) {
      if (error instanceof RuleError) return rejected(error.code, error.message);
      throw error;
    }
  });
}

export async function sendCommand(
  pool: Pool,
  groupId: string,
  gameId: string,
  envelope: CommandEnvelope,
  canRead: (file: string) => Promise<boolean>,
): Promise<CommandResult> {
  return transaction(pool, async (client) => {
    const current = await getGame(client, groupId, gameId, true);
    if (!current) return notFound();

    const catalog = await loadCatalog(client);
    const view = (state: GameState) => toView(state, catalog.songs, catalog.available);
    const payload = JSON.stringify(envelope.command);
    const repeated = await client.query<{ same: boolean }>(
      'SELECT command = $3::jsonb AS same FROM game_commands WHERE game_id = $1 AND command_id = $2',
      [gameId, envelope.commandId, payload],
    );
    if (repeated.rows[0]) {
      return repeated.rows[0].same
        ? { ok: true, game: view(current) }
        : rejected('not_allowed', 'Este identificador ya corresponde a otra acción.', view(current));
    }
    if (envelope.expectedVersion !== current.version) {
      return rejected('version_conflict', 'La partida cambió. Vuelve a confirmar la acción.', view(current));
    }

    try {
      if (envelope.command.type === 'UnlockHint' && current.phase === 'placing' && current.round?.hint?.status === 'locked') {
        const row = catalog.rows.get(current.round.songId);
        if (!row?.available || !await canRead(row.iconic_file)) {
          return rejected('not_allowed', 'La pista icónica no está disponible. Conserváis la ficha.', view(current));
        }
      }
      const next = apply(current, envelope.command, catalog.songs, catalog.available);
      await client.query('UPDATE games SET state = $2 WHERE id = $1', [gameId, next]);
      await client.query('INSERT INTO game_commands(game_id, command_id, command) VALUES ($1, $2, $3::jsonb)',
        [gameId, envelope.commandId, payload]);

      for (const familyId of newlyExposed(current, next, catalog.songs)) {
        await client.query(`
          INSERT INTO group_exposures(group_id, game_id, family_id) VALUES ($1, $2, $3)
          ON CONFLICT (game_id, family_id) DO NOTHING
        `, [groupId, gameId, familyId]);
      }
      return { ok: true, game: view(next) };
    } catch (error) {
      if (error instanceof RuleError) return rejected(error.code, error.message, view(current));
      throw error;
    }
  });
}

/** Recuentos del catálogo elegible, o solo los de un paquete. */
export async function catalogInfo(pool: Pool, pack: PackId | null = null): Promise<CatalogInfo> {
  const { eligible } = await loadCatalog(pool);
  const songs = eligible.filter((song) => inPack(song, pack));
  return {
    families: new Set(songs.map((song) => song.familyId)).size,
    byYear: familiesByYear(songs),
    byGenreYear: familiesByGenreYear(songs),
    byFame: familiesByFame(songs),
    byPack: familiesByPack(eligible),
  };
}

export async function getClip(pool: Pool, groupId: string, gameId: string, ref: string) {
  const game = await getGame(pool, groupId, gameId);
  return game ? resolveClip(game, ref) : undefined;
}

/** La carta está en alguna línea o es la solución que se está viendo. */
export async function isRevealed(pool: Pool, groupId: string, gameId: string, songId: string): Promise<boolean> {
  const game = await getGame(pool, groupId, gameId);
  return !!game && (game.round?.result?.card.id === songId || game.teams.some((team) => team.cards.some((card) => card.songId === songId)));
}

export async function reportAnswer(
  pool: Pool,
  groupId: string,
  gameId: string,
  report: { roundId: string; field: 'artist' | 'title' },
): Promise<CommandResult> {
  return transaction(pool, async (client) => {
    const game = await getGame(client, groupId, gameId, true);
    if (!game) return notFound();
    const catalog = await loadCatalog(client);
    const view = toView(game, catalog.songs, catalog.available);
    const round = game.round;
    if (round?.id !== report.roundId || !round.result) {
      return rejected('not_allowed', 'Solo puedes avisar sobre una respuesta revelada en esta ronda.', view);
    }
    const answer = round.result.answer.submitted[report.field];
    // Sin respuesta escrita se dijo en voz alta y la mesa decide si valía.
    if (answer && round.result.answer[report.field === 'artist' ? 'artistCorrect' : 'titleCorrect']) {
      return rejected('not_allowed', 'No hay una respuesta pendiente de revisar en ese campo.', view);
    }
    await client.query(`
      INSERT INTO answer_reports(game_id, round_id, song_id, field, answer)
      VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING
    `, [gameId, report.roundId, round.songId, report.field, answer]);
    return { ok: true, game: view };
  });
}
