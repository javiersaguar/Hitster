/**
 * Carátulas originales para el repertorio inventado de la demo.
 * No hay discos reales que descargar: cada funda se dibuja a partir del id.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const songs = [
  ['demo-01', 1951, 'Vals de la Azotea', 'Orquesta Miramar'],
  ['demo-02', 1954, 'Cartas a Remedios', 'Trío Albahaca'],
  ['demo-03', 1956, 'El Tranvía de las Seis', 'Nico Bermejo'],
  ['demo-04', 1958, 'Moonlight Laundry', 'The Copper Kettles'],
  ['demo-05', 1958, 'Baila, Serafina', 'Trío Albahaca'],
  ['demo-06', 1959, 'Merienda en la Luna', 'Pilarín Cordero'],
  ['demo-07', 1961, 'Chaqueta Prestada', 'Los Faroles Verdes'],
  ['demo-08', 1963, 'Postal de Arena', 'Los Faroles Verdes'],
  ['demo-09', 1964, 'Umbrella Street', 'The Wet Pigeons'],
  ['demo-10', 1966, 'Ye-Yé por Correo', 'Maribel y los Sellos'],
  ['demo-11', 1967, 'Paper Kites Parade', 'Velvet Teapot'],
  ['demo-12', 1967, 'Domingo sin Reloj', 'Conjunto Alambre'],
  ['demo-13', 1969, 'Verano en Blanco y Negro', 'Maribel y los Sellos'],
  ['demo-14', 1971, 'Carretera de Alquitrán', 'Los Termos'],
  ['demo-15', 1973, 'Lantern Fish Blues', 'Harlan Moss'],
  ['demo-16', 1974, 'Pantalón de Campana', 'Marga Reyero'],
  ['demo-17', 1976, 'Doble Fondo', 'Marga Reyero'],
  ['demo-18', 1977, 'Saturday Elevator', 'Disco Meridian'],
  ['demo-19', 1978, 'Patines de Plata', 'Purpurina 78'],
  ['demo-20', 1978, 'Gasolina y Claveles', 'Los Termos'],
  ['demo-21', 1979, 'Mirrorball Tax', 'Disco Meridian'],
  ['demo-22', 1980, 'Teléfono Sin Hilo', 'Cabina 9'],
  ['demo-23', 1981, 'Cinta de Cromo', 'Cabina 9'],
  ['demo-24', 1982, 'Mundial en el Bar', 'Los Suplentes'],
  ['demo-25', 1983, 'Plastic Weather', 'Echo Motel'],
  ['demo-26', 1984, 'Neón en la Lluvia', 'Radio Polar'],
  ['demo-27', 1984, 'Hombreras', 'Las Modistas'],
  ['demo-28', 1985, 'Midnight Photocopy', 'Echo Motel'],
  ['demo-29', 1986, 'Laca', 'Las Modistas'],
  ['demo-30', 1987, 'Autopista del Norte Frío', 'Radio Polar'],
  ['demo-31', 1988, 'Corazón de Fósforo', 'Eva Lindón'],
  ['demo-32', 1989, 'Última Moneda', 'Los Recreativos'],
  ['demo-33', 1991, 'Kilómetro Cero y Medio', 'Los Inquilinos'],
  ['demo-34', 1992, 'Flannel Sunday', 'Gravel Choir'],
  ['demo-35', 1993, 'Grunge de Provincias', 'Barrio Lejos'],
  ['demo-36', 1994, 'Contestador Automático', 'Los Inquilinos'],
  ['demo-37', 1995, 'Orbit Cafeteria', 'Lazer Picnic'],
  ['demo-38', 1996, 'Ruta del Chicle', 'DJ Membrillo'],
  ['demo-39', 1997, 'Tamagotchi Triste', 'Pixel y Compañía'],
  ['demo-40', 1998, 'Bajo el Andamio', 'Barrio Lejos'],
  ['demo-41', 1998, 'Glitter Postcode', 'Sugar Alarm'],
  ['demo-42', 1999, 'Efecto 2000', 'Pixel y Compañía'],
  ['demo-43', 2000, 'Politono de Amor', 'Noa Villar'],
  ['demo-44', 2001, 'Dial-Up Romance', 'The Busy Signals'],
  ['demo-45', 2002, 'Operación Desayuno', 'Los Finalistas'],
  ['demo-46', 2003, 'Modo Avión', 'Clara Nadal'],
  ['demo-47', 2004, 'Skate Park Cathedral', 'Borrowed Amps'],
  ['demo-48', 2005, 'Reguero de Estrellas', 'MC Canela'],
  ['demo-49', 2006, 'Zumbido', 'Clara Nadal'],
  ['demo-50', 2007, 'Perfil Nuevo', 'Los Finalistas'],
  ['demo-51', 2008, 'Burbuja', 'Hipoteca Fija'],
  ['demo-52', 2009, 'Pixel Beach', 'Noa Villar'],
  ['demo-53', 2010, 'Vuvuzela Love', 'Sol y Sombra FC'],
  ['demo-54', 2011, 'Tejados de Cobre', 'Ukelele Norte'],
  ['demo-55', 2012, 'End of the Calendar', 'Maya Static'],
  ['demo-56', 2013, 'Bosque Eléctrico', 'Ukelele Norte'],
  ['demo-57', 2014, 'Selfie con Fantasma', 'Niña Vapor'],
  ['demo-58', 2016, 'Casi Verano', 'Luna Park Siete'],
  ['demo-59', 2016, 'Low Battery', 'Maya Static'],
  ['demo-60', 2017, 'Despacho a las Tres', 'Luna Park Siete'],
  ['demo-61', 2019, 'Patinete', 'Trapo Fino'],
  ['demo-62', 2020, 'Balcones a las Ocho', 'Vecinos del Quinto'],
  ['demo-63', 2021, 'Mute Button', 'Cloud Kitchen Club'],
  ['demo-64', 2022, 'Pantalla Partida', 'Niña Vapor'],
  ['demo-65', 2024, 'Notas de Voz', 'Iria Sanz'],
  ['demo-66', 2025, 'Sin Cobertura', 'Iria Sanz'],
  ['demo-67', 2026, 'Slow Elevator Summer', 'Cloud Kitchen Club'],
];

const grounds = ['#343079', '#ff6846', '#1f6f8a', '#2f6b3a', '#c98412', '#8a3d6b', '#245c8a'];
const pops = ['#fff5e5', '#d5ed86', '#b6dfff', '#ffb199', '#ffe08a', '#ffffff'];

function hash(text) {
  let n = 2166136261;
  for (const ch of text) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

function sleeve([id, year, title, artist]) {
  const seed = hash(`${id}|${title}|${artist}`);
  const ground = grounds[seed % grounds.length];
  const pop = pops[(seed >>> 3) % pops.length];
  const alt = pops[(seed >>> 7) % pops.length];
  const tilt = (seed % 18) - 9;
  const motif = seed % 5;
  const shape =
    motif === 0
      ? `<circle cx="168" cy="118" r="78" fill="${pop}"/><circle cx="168" cy="118" r="34" fill="${ground}"/><circle cx="168" cy="118" r="10" fill="${alt}"/>`
      : motif === 1
        ? `<rect x="36" y="48" width="168" height="168" rx="18" fill="${pop}" transform="rotate(${tilt} 120 132)"/><rect x="78" y="90" width="84" height="84" rx="8" fill="${alt}"/>`
        : motif === 2
          ? `<path d="M20 210 120 36 220 210Z" fill="${pop}"/><circle cx="120" cy="148" r="28" fill="${alt}"/>`
          : motif === 3
            ? `<rect x="0" y="0" width="240" height="86" fill="${pop}"/><circle cx="188" cy="168" r="62" fill="${alt}"/><rect x="28" y="128" width="92" height="18" rx="9" fill="${ground}"/>`
            : `<path d="M0 168c48-62 96-62 144 0s96 62 96 0v72H0Z" fill="${pop}"/><circle cx="64" cy="78" r="36" fill="${alt}"/>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" role="img" aria-label="${title}, ${artist}">
  <rect width="240" height="240" fill="${ground}"/>
  ${shape}
</svg>
`;
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'public', 'caratulas');
await mkdir(out, { recursive: true });
const index = {};
for (const song of songs) {
  const file = `${song[0]}.svg`;
  await writeFile(join(out, file), sleeve(song));
  index[song[0]] = `/caratulas/${file}`;
}
await writeFile(join(out, 'indice.json'), JSON.stringify({ songs: songs.map(([id, year, title, artist]) => ({ id, year, title, artist, cover: `/caratulas/${id}.svg` })) }, null, 2));
console.log(`${songs.length} carátulas en ${out}`);
