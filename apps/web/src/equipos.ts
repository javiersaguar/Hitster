import { BADGES } from './marca';

/** Un equipo antes de empezar. El dibujo lo identifica: no hay dos iguales en la misma mesa. */
export interface TeamSetup {
  name: string;
  badge: number;
  /** Cartas de más con las que empieza. */
  headStart?: number;
  /** Quiénes lo forman, si se han sorteado. Solo se enseña al preparar la mesa. */
  members?: string[];
}

export const MIN_TEAMS = 2;
export const MAX_TEAMS = 6;
export const MAX_NAME = 20;

export const DEFAULT_TEAMS: TeamSetup[] = [
  { name: 'Equipo 1', badge: 0 },
  { name: 'Equipo 2', badge: 1 },
];

/** Uno más, con el primer dibujo libre y un nombre que nadie tenga. */
export function addTeam(teams: readonly TeamSetup[]): TeamSetup[] {
  const badge = BADGES.findIndex((_, b) => !teams.some((team) => team.badge === b));
  let n = teams.length + 1;
  while (teams.some((team) => team.name === `Equipo ${n}`)) n++;
  return [...teams, { name: `Equipo ${n}`, badge }];
}

const plain = (name: string) => name.trim().toLowerCase();

/** null si el nombre de ese equipo vale; si no, qué le pasa. */
export function nameProblem(teams: readonly TeamSetup[], index: number): string | null {
  const name = plain(teams[index]!.name);
  if (!name) return 'Escribid un nombre.';
  return teams.some((team, i) => i !== index && plain(team.name) === name) ? 'Este nombre ya lo tiene otro equipo.' : null;
}
