import type { Command, GameView } from '@hitster/contracts';

export interface TimedCommand {
  command: Command;
  at: Date;
}

export interface Summary {
  teams: number;
  turns: number;
  /** Segundos de «Empezar turno» a «Aceptar», de los turnos completos. */
  medianTurn: number | null;
  longestTurn: number | null;
  purchases: number;
  challenges: number;
  hints: number;
  spokenAnswers: number;
  audioFailures: number;
}

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
}

export function summarize(game: Pick<GameView, 'teams'>, commands: TimedCommand[]): Summary {
  const count = (type: Command['type']) => commands.filter(({ command }) => command.type === type).length;
  const durations: number[] = [];
  let started: Date | null = null;
  let judged = false;
  let spokenAnswers = 0;
  for (const { command, at } of [...commands].sort((a, b) => a.at.getTime() - b.at.getTime())) {
    if (command.type === 'StartTurn') {
      started = at;
      judged = false;
    }
    // Un segundo toque se guarda, pero no suma otra ficha.
    if (command.type === 'AwardSpokenAnswer' && !judged) {
      judged = true;
      spokenAnswers++;
    }
    if (command.type === 'Continue' && started) {
      durations.push((at.getTime() - started.getTime()) / 1000);
      started = null;
    }
  }
  return {
    teams: game.teams.length,
    turns: count('StartTurn'),
    medianTurn: median(durations),
    longestTurn: durations.length ? Math.max(...durations) : null,
    purchases: count('BuyCard'),
    challenges: count('Challenge'),
    hints: count('UnlockHint'),
    spokenAnswers,
    audioFailures: count('ReplaceCard') + count('ReportHintFailure'),
  };
}
