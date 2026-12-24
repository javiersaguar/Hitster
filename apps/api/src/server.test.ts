import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Command, CommandResult, GameView } from '@hitster/contracts';
import { demoSongs } from '../../../fixtures/songs.ts';
import { demoWave } from '../../../fixtures/wave.ts';
import { migrate } from './database.ts';
import { buildServer } from './server.ts';

const url = process.env.HITSTER_TEST_DATABASE_URL;

describe.skipIf(!url)('API con PostgreSQL', () => {
  const schema = `hitster_test_${randomUUID().replaceAll('-', '')}`;
  let admin: Pool;
  let pool: Pool;
  let dir: string;
  let app: FastifyInstance;

  beforeAll(async () => {
    admin = new Pool({ connectionString: url });
    await admin.query(`CREATE SCHEMA ${schema}`);
    pool = new Pool({ connectionString: url, options: `-c search_path=${schema}` });
    await migrate(pool);
    dir = await mkdtemp(join(tmpdir(), 'hitster-audio-test-'));
    await writeFile(join(dir, 'test-intro.wav'), demoWave(1, false));
    await writeFile(join(dir, 'test-iconic.wav'), demoWave(1, true));
    for (const song of demoSongs) {
      await pool.query(`
        INSERT INTO catalog_songs (id, family_id, metadata, intro_file, iconic_file)
        VALUES ($1, $2, $3, $4, $5)
      `, [song.id, song.familyId, { ...song, familyFriendly: true }, 'test-intro.wav', 'test-iconic.wav']);
    }
    app = await buildServer(pool, dir);
  });

  afterAll(async () => {
    await app?.close();
    await pool?.end();
    if (admin) {
      await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
      await admin.end();
    }
    if (dir) await rm(dir, { recursive: true, force: true });
  });

  it('conserva estado, distingue sesiones, sirve audio por rango y evita doble gasto o revelación', async () => {
    const input = {
      mode: 'intro',
      teams: [{ name: 'Salón', badge: 0 }, { name: 'Cocina', badge: 1 }, { name: 'Terraza', badge: 2 }],
    };
    expect((await app.inject('/games/current')).json()).toBeNull();

    const creation = await app.inject({ method: 'POST', url: '/games', payload: input });
    expect(creation.statusCode).toBe(201);
    const cookie = (creation.headers['set-cookie'] as string).split(';')[0]!;
    const headers = { cookie };
    let game = creation.json<{ game: GameView }>().game;
    const gamePath = `/games/${game.id}`;

    const send = async (command: Command, commandId = randomUUID() as string, version = game.version) =>
      app.inject({
        method: 'POST',
        url: `${gamePath}/commands`,
        headers,
        payload: { commandId, expectedVersion: version, command },
      });
    const commit = async (command: Command): Promise<void> => {
      const result = (await send(command)).json<CommandResult>();
      if (!result.ok) throw new Error(result.error.message);
      game = result.game;
    };

    expect((await app.inject(gamePath)).statusCode).toBe(404);
    expect((await app.inject({ url: '/games/current', headers })).json().id).toBe(game.id);
    expect((await app.inject('/catalog')).json()).toMatchObject({ families: demoSongs.length });
    expect(Object.values((await app.inject('/catalog')).json().byYear as Record<string, number>).reduce((a, b) => a + b, 0)).toBe(demoSongs.length);
    const byGenre = (await app.inject('/catalog')).json().byGenreYear as Record<string, Record<string, number>>;
    expect(Object.values(byGenre).flatMap((row) => Object.values(row)).reduce((a, b) => a + b, 0)).toBe(demoSongs.length);
    const { byPack } = (await app.inject('/catalog')).json();
    const spanish = (await app.inject('/catalog?pack=espanol')).json();
    expect(spanish.families).toBe(byPack.espanol);
    expect(spanish.families).toBeLessThan(demoSongs.length);
    expect(spanish.byPack).toEqual(byPack);
    expect((await app.inject('/catalog?pack=otro')).json().families).toBe(demoSongs.length);
    await commit({ type: 'StartGame' });
    expect(game.catalogFamilies).toBe(demoSongs.length);
    expect(game.teams[0]!.cards[0]!.cover).toMatch(/^\/caratulas\/demo-\d+\.svg$/);

    const teamId = game.activeTeamId;
    const version = game.version;
    const commandId = 'purchase-once';
    const buy: Command = { type: 'BuyCard', teamId };
    const [left, right] = await Promise.all([send(buy, commandId, version), send(buy, commandId, version)]);
    expect(left.json()).toEqual(right.json());
    game = left.json<{ game: GameView }>().game;
    expect(game.teams.find((team) => team.id === teamId)?.tokens).toBe(0);
    expect(game.teams.find((team) => team.id === teamId)?.cards).toHaveLength(2);
    expect((await send({ type: 'StartTurn' }, 'old-version', version)).statusCode).toBe(409);

    await commit({ type: 'StartTurn' });
    expect((await pool.query('SELECT count(*)::int AS count FROM group_exposures WHERE game_id = $1', [game.id])).rows[0].count).toBe(4);
    const clip = `${gamePath}/audio/${game.round!.main.ref}`;
    expect(game.round?.hint?.ref).toBeNull();
    expect((await app.inject(clip)).statusCode).toBe(404);
    const audio = await app.inject({ url: clip, headers: { ...headers, range: 'bytes=0-43' } });
    expect(audio.statusCode).toBe(206);
    expect(audio.rawPayload.length).toBe(44);
    expect(audio.rawPayload.subarray(0, 4).toString()).toBe('RIFF');
    expect((await app.inject({ url: clip, headers: { ...headers, range: 'bytes=900000-' } })).statusCode).toBe(416);

    await commit({ type: 'ReportPlayback', clip: 'main', event: 'started' });
    expect((await pool.query('SELECT count(*)::int AS count FROM group_exposures WHERE game_id = $1', [game.id])).rows[0].count).toBe(5);
    const restored = await buildServer(pool, dir);
    try {
      expect((await restored.inject({ url: gamePath, headers })).json().round.main.status).toBe('in_progress');
    } finally {
      await restored.close();
    }
    await commit({ type: 'ReportPlayback', clip: 'main', event: 'completed' });
    const visible = game.teams.find((team) => team.id === teamId)!.cards;
    await commit({
      type: 'SubmitPlacement',
      gap: { leftCardId: visible[0]!.id, rightCardId: visible[1]!.id },
      answer: { artist: 'posible artista', title: 'posible título' },
    });
    expect((await app.inject({ url: clip, headers })).statusCode).toBe(404);
    const hidden = (await pool.query("SELECT state->'round'->>'songId' AS id FROM games WHERE id = $1", [game.id])).rows[0].id as string;
    const iconic = `${gamePath}/cards/${hidden}/audio`;
    expect((await app.inject({ url: iconic, headers })).statusCode).toBe(404);
    expect(game.round?.result).toBeNull();
    expect(JSON.stringify(game)).not.toContain('posible artista');
    const [rival1, rival2] = game.round!.pendingRivals;
    await commit({ type: 'Challenge', teamId: rival1!, gap: { leftCardId: null, rightCardId: visible[0]!.id } });
    await commit({ type: 'PassChallenge', teamId: rival2! });
    await commit({ type: 'Reveal' });
    expect(game.round?.result?.card.year).toBeGreaterThanOrEqual(1950);
    expect(game.round?.result?.challenges).toHaveLength(1);
    // Revelada, la parte icónica suena para este grupo y para nadie más.
    expect((await app.inject({ url: iconic, headers })).statusCode).toBe(200);
    expect((await app.inject(iconic)).statusCode).toBe(404);

    const report = { method: 'POST' as const, url: `${gamePath}/answer-reports`, headers, payload: { roundId: game.round!.id, field: 'title' } };
    expect((await app.inject(report)).statusCode).toBe(200);
    expect((await app.inject(report)).statusCode).toBe(200);
    expect((await pool.query('SELECT count(*)::int AS count FROM answer_reports')).rows[0].count).toBe(1);

    // Lo dicho en voz alta no llega escrito, y la mesa también puede avisar.
    await pool.query(`UPDATE games SET state = jsonb_set(state, '{round,result,answer,submitted,artist}', '""') WHERE id = $1`, [game.id]);
    expect((await app.inject({ ...report, payload: { roundId: game.round!.id, field: 'artist' } })).statusCode).toBe(200);
    expect((await pool.query("SELECT answer FROM answer_reports WHERE field = 'artist'")).rows[0].answer).toBe('');

    const times = await pool.query('SELECT count(*)::int AS count FROM game_commands WHERE created_at IS NULL');
    expect(times.rows[0].count).toBe(0);

    const counts = await pool.query('SELECT count(*)::int AS count FROM group_exposures WHERE game_id = $1', [game.id]);
    expect(counts.rows[0].count).toBe(5);

    const tokens = game.teams.find((team) => team.id === teamId)!.tokens;
    await commit({ type: 'AwardSpokenAnswer' });
    await commit({ type: 'AwardSpokenAnswer' });
    expect(game.teams.find((team) => team.id === teamId)!.tokens).toBe(Math.min(5, tokens + 1));
    expect(game.round?.result?.answer.tokenAwarded).toBe(true);

    const previousId = game.id;
    const replacement = await app.inject({ method: 'POST', url: '/games', headers, payload: input });
    expect(replacement.statusCode).toBe(201);
    const next = replacement.json<{ game: GameView }>().game;
    expect(next.id).not.toBe(previousId);
    expect((await app.inject({ url: '/games/current', headers })).json().id).toBe(next.id);
    const closed = await pool.query(`SELECT state->>'phase' AS phase FROM games WHERE id = $1`, [previousId]);
    expect(closed.rows[0].phase).toBe('finished');
  });
});
