import type { GameView, TeamView } from '../contrato/tipos';

export interface Dato {
  value: string;
  label: string;
}

const count = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** Lo más destacado de un equipo en la partida, para la pantalla final. */
export function teamFacts(team: TeamView): Dato[] {
  const from = (source: TeamView['cards'][number]['source']) => team.cards.filter((card) => card.source === source).length;
  const placed = from('placement');
  const stolen = from('challenge');
  const bought = from('purchase');
  const { stats } = team;
  return [
    stats?.turns
      ? { value: `${placed}/${stats.turns}`, label: count(stats.turns, 'turno acertado', 'turnos acertados') }
      : { value: String(placed), label: count(placed, 'carta acertada', 'cartas acertadas') },
    { value: String(stolen), label: count(stolen, 'HITSTER ganado', 'HITSTER ganados') },
    { value: String(bought), label: count(bought, 'carta comprada', 'cartas compradas') },
    stats
      ? { value: String(stats.spent), label: count(stats.spent, 'ficha gastada', 'fichas gastadas') }
      : { value: String(team.tokens), label: count(team.tokens, 'ficha sin gastar', 'fichas sin gastar') },
  ];
}

/** El ganador primero y luego los demás, de más a menos cartas. */
export function standings(game: GameView): TeamView[] {
  const winner = game.outcome?.kind === 'winner' ? game.outcome.teamId : null;
  return [...game.teams].sort((a, b) => Number(b.id === winner) - Number(a.id === winner) || b.cards.length - a.cards.length);
}
