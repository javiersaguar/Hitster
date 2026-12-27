import { MAX_NAME } from './equipos';

/** Con más, los nombres ya no se leen en la ruleta. */
export const MAX_PEOPLE = 30;

/** Un sorteo a medias o acabado. La persona `i` de `drawn` va al equipo `i % teams`. */
export interface Draw {
  /** Quienes siguen en la ruleta. */
  waiting: string[];
  /** Quienes ya han salido, en orden. */
  drawn: string[];
  /** Con cuántos equipos se empezó a repartir. */
  teams: number;
}

export const emptyDraw = (teams: number): Draw => ({ waiting: [], drawn: [], teams });

const plain = (name: string) => name.normalize('NFC').trim().toLowerCase();

/** Mete los nombres escritos, sueltos o separados por comas o líneas. `error` dice cuáles no entran. */
export function addPeople(draw: Draw, text: string): { draw: Draw; error: string | null } {
  const waiting = [...draw.waiting];
  const repeated: string[] = [];
  let full = false;
  for (const raw of text.split(/[,;\n]/)) {
    const name = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME).trim();
    if (!name) continue;
    if ([...waiting, ...draw.drawn].some((other) => plain(other) === plain(name))) repeated.push(name);
    else if (waiting.length + draw.drawn.length >= MAX_PEOPLE) full = true;
    else waiting.push(name);
  }
  const error = full
    ? `Caben ${MAX_PEOPLE} personas como mucho.`
    : repeated.length
      ? `${repeated.join(', ')} ya está. Si hay dos, añadid el apellido.`
      : null;
  return { draw: { ...draw, waiting }, error };
}

export const removePerson = (draw: Draw, name: string): Draw => ({ ...draw, waiting: draw.waiting.filter((other) => other !== name) });

/** Quien ha salido deja la ruleta y va al equipo que tocaba. */
export const settle = (draw: Draw, name: string): Draw => ({ ...removePerson(draw, name), drawn: [...draw.drawn, name] });

/** Todos vuelven a la ruleta. */
export const restart = (draw: Draw, teams = draw.teams): Draw => ({ waiting: [...draw.drawn, ...draw.waiting], drawn: [], teams });

/** Las personas de cada equipo, por turnos. */
export const members = ({ drawn, teams }: Draw): string[][] =>
  Array.from({ length: teams }, (_, team) => drawn.filter((_, i) => i % teams === team));

/** Grados que gira la ruleta, desde cero, para parar con ese sector en la flecha de la derecha. */
export function spinTo(index: number, count: number, random: () => number): number {
  const sector = 360 / count;
  const turns = 5 + Math.floor(random() * 2);
  // No para siempre en el centro del sector, pero tampoco en la raya.
  const off = (random() - 0.5) * 0.7 * sector;
  return turns * 360 - (index + 0.5) * sector + off;
}

/** Sector que queda en la flecha con ese giro. */
export const sectorAt = (degrees: number, count: number): number =>
  Math.floor(((((-degrees % 360) + 360) % 360) / 360) * count) % count;

const KEY = 'hitster.sorteo';

/** El sorteo guardado en este dispositivo. Si ha cambiado el número de equipos, se reparte de nuevo. */
export function savedDraw(teams: number): Draw {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Draw | null;
    if (!saved || !Array.isArray(saved.waiting) || !Array.isArray(saved.drawn)) return emptyDraw(teams);
    return saved.teams === teams ? saved : restart(saved, teams);
  } catch {
    return emptyDraw(teams);
  }
}

export function saveDraw(draw: Draw): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(draw));
  } catch {
    // Sin sitio para guardar, el sorteo sigue igual hasta cerrar.
  }
}
