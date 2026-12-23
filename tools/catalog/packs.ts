/**
 * Genera `packages/contracts/src/packs-data.ts` con las canciones de cada
 * paquete, a partir de un CSV con una columna por paquete y una `x` donde toca.
 *
 *   tsx tools/catalog/packs.ts /mnt/d/Hitster/paquetes.csv
 *
 * Solo se guardan huellas de artista y título: cambiar un paquete no obliga a
 * volver a importar las canciones, basta con publicar la web.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { demoSongs } from '../../fixtures/songs.ts';
import { songKey, type ListedPack } from '../../packages/contracts/src/packs.ts';

const COLUMNS: readonly ListedPack[] = ['espanol', 'discoteca', 'urbano', 'ninos', 'verbena', 'rock', 'navidad'];

/** Artistas inventados de la demo en cada paquete. En Navidad no hay ninguno. */
const DEMO: Record<ListedPack, readonly string[]> = {
  espanol: ['Orquesta Miramar', 'Trío Albahaca', 'Nico Bermejo', 'Pilarín Cordero', 'Los Faroles Verdes', 'Maribel y los Sellos', 'Conjunto Alambre', 'Los Termos', 'Marga Reyero', 'Cabina 9', 'Los Suplentes', 'Radio Polar', 'Las Modistas', 'Los Recreativos', 'Los Inquilinos', 'Barrio Lejos', 'Noa Villar', 'Clara Nadal', 'Iria Sanz'],
  discoteca: ['Disco Meridian', 'Purpurina 78', 'Echo Motel', 'Lazer Picnic', 'DJ Membrillo', 'Maya Static', 'Cloud Kitchen Club', 'Sugar Alarm', 'Noa Villar'],
  urbano: ['MC Canela', 'Niña Vapor', 'Trapo Fino', 'Iria Sanz', 'Sol y Sombra FC', 'Luna Park Siete', 'Pixel y Compañía', 'Clara Nadal'],
  ninos: ['Pixel y Compañía', 'Ukelele Norte', 'Los Recreativos', 'Los Finalistas', 'Sol y Sombra FC', 'Conjunto Alambre', 'Pilarín Cordero', 'DJ Membrillo', 'Clara Nadal', 'Sugar Alarm'],
  verbena: ['Trío Albahaca', 'Orquesta Miramar', 'Conjunto Alambre', 'Los Termos', 'Los Suplentes', 'Las Modistas', 'Maribel y los Sellos', 'Marga Reyero', 'Sol y Sombra FC'],
  rock: ['The Wet Pigeons', 'Velvet Teapot', 'Los Termos', 'Los Suplentes', 'Los Recreativos', 'Los Inquilinos', 'Gravel Choir', 'Barrio Lejos', 'The Busy Signals', 'Borrowed Amps', 'Hipoteca Fija'],
  navidad: [],
};

/** CSV con comillas dobles, como el que guardan Excel y Python. */
function parse(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = '';
  let quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === ';') (rows.at(-1)!.push(cell), (cell = ''));
    else if (c === '\n') (rows.at(-1)!.push(cell), (cell = ''), rows.push([]));
    else if (c !== '\r') cell += c;
  }
  if (cell || rows.at(-1)!.length) rows.at(-1)!.push(cell);
  return rows.filter((row) => row.length > 1);
}

const source = process.argv[2];
if (!source) throw new Error('Falta la ruta de paquetes.csv.');
const [header, ...rows] = parse(await readFile(source, 'utf8'));
const column = (name: string) => {
  const at = header!.indexOf(name);
  if (at < 0) throw new Error(`Falta la columna ${name}.`);
  return at;
};
const songs = [
  ...rows.map((row) => ({
    artist: row[column('artista')]!,
    title: row[column('titulo')]!,
    packs: COLUMNS.filter((pack) => row[column(pack)]!.trim()),
  })),
  ...demoSongs.map(({ artist, title }) => ({ artist, title, packs: COLUMNS.filter((pack) => DEMO[pack].includes(artist)) })),
];

// Dos canciones distintas con la misma huella entrarían juntas en un paquete.
const seen = new Map<string, string>();
for (const song of songs) {
  const key = songKey(song);
  const name = `${song.artist}: ${song.title}`;
  if (seen.has(key)) console.warn(`Misma huella ${key}: ${seen.get(key)} / ${name}`);
  seen.set(key, name);
}

const lines = COLUMNS.map((pack) => {
  const keys = [...new Set(songs.filter((song) => song.packs.includes(pack)).map(songKey))].sort();
  console.log(`${pack}: ${keys.length}`);
  return `  ${pack}: '${keys.join('')}',`;
});
await writeFile(
  new URL('../../packages/contracts/src/packs-data.ts', import.meta.url),
  `/** Generado por tools/catalog/packs.ts. No se edita a mano. */\nexport const PACK_SONGS = {\n${lines.join('\n')}\n};\n`,
);
