import type { Command, GameView } from '@hitster/contracts';
import { makePool, migrate } from '../../apps/api/src/database.ts';
import { summarize } from './summary.ts';

/** Datos de las últimas partidas para la hoja de apps/web/PRUEBAS-MESA.md. */
const limit = Number(process.argv[2] ?? 12);
if (!Number.isInteger(limit) || limit < 1) throw new Error('Indica cuántas partidas quieres ver, por ejemplo 12.');

const pool = makePool();
try {
  await migrate(pool);
  const { rows: games } = await pool.query<{ id: string; created_at: Date; state: Pick<GameView, 'teams' | 'mode' | 'phase'> & { config: Partial<GameView['config']> }; reports: number }>(`
    SELECT id, created_at, state, (SELECT count(*)::int FROM answer_reports WHERE game_id = games.id) AS reports
    FROM games ORDER BY created_at DESC LIMIT $1
  `, [limit]);
  const table = [];
  for (const game of games.reverse()) {
    const { rows } = await pool.query<{ command: { command?: Command } & Command; at: Date }>(
      'SELECT command, created_at AS at FROM game_commands WHERE game_id = $1 AND created_at IS NOT NULL ORDER BY created_at', [game.id],
    );
    // Se guarda el sobre entero del comando.
    const s = summarize(game.state, rows.map((row) => ({ at: row.at, command: row.command.command ?? row.command })));
    const seconds = (value: number | null) => (value === null ? '-' : `${Math.round(value)} s`);
    table.push({
      Fecha: game.created_at.toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' }),
      Equipos: s.teams,
      Modo: `${game.state.mode === 'intro' ? 'Primeros' : 'Icónicos'} ${game.state.config.clipSeconds ?? 10} s`,
      Años: game.state.config.years ? `${game.state.config.years.from}-${game.state.config.years.to}` : 'todos',
      Terminada: game.state.phase === 'finished' ? 'sí' : 'no',
      Turnos: s.turns,
      'Turno típico': seconds(s.medianTurn),
      'Más largo': seconds(s.longestTurn),
      Compras: s.purchases,
      HITSTER: s.challenges,
      Pistas: s.hints,
      'Artista y título': s.spokenAnswers,
      'Fallos de audio': s.audioFailures,
      Avisos: game.reports,
    });
  }
  if (table.length) console.table(table);
  else console.log('Todavía no hay partidas guardadas.');
} finally {
  await pool.end();
}
