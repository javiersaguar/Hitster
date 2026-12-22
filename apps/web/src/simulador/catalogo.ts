/** Canciones y artistas inventados para la demo. El audio se sintetiza a partir del id. */
export interface DemoSong {
  id: string;
  title: string;
  artist: string;
  year: number;
  /** Respuestas que también valen, además del nombre visible. */
  titleAliases?: string[];
  artistAliases?: string[];
  genre: string;
  /** Lo conocida que es, de 0 a 10. */
  fame: number;
}

const rows: [year: number, title: string, artist: string, titleAlias?: string, artistAlias?: string][] = [
  [1951, 'Vals de la Azotea', 'Orquesta Miramar'],
  [1954, 'Cartas a Remedios', 'Trío Albahaca'],
  [1956, 'El Tranvía de las Seis', 'Nico Bermejo'],
  [1958, 'Moonlight Laundry', 'The Copper Kettles', undefined, 'Copper Kettles'],
  [1958, 'Baila, Serafina', 'Trío Albahaca'],
  [1959, 'Merienda en la Luna', 'Pilarín Cordero'],
  [1961, 'Chaqueta Prestada', 'Los Faroles Verdes'],
  [1963, 'Postal de Arena', 'Los Faroles Verdes'],
  [1964, 'Umbrella Street', 'The Wet Pigeons', undefined, 'Wet Pigeons'],
  [1966, 'Ye-Yé por Correo', 'Maribel y los Sellos'],
  [1967, 'Paper Kites Parade', 'Velvet Teapot'],
  [1967, 'Domingo sin Reloj', 'Conjunto Alambre'],
  [1969, 'Verano en Blanco y Negro', 'Maribel y los Sellos'],
  [1971, 'Carretera de Alquitrán', 'Los Termos'],
  [1973, 'Lantern Fish Blues', 'Harlan Moss'],
  [1974, 'Pantalón de Campana', 'Marga Reyero'],
  [1976, 'Doble Fondo', 'Marga Reyero'],
  [1977, 'Saturday Elevator', 'Disco Meridian'],
  [1978, 'Patines de Plata', 'Purpurina 78'],
  [1978, 'Gasolina y Claveles', 'Los Termos'],
  [1979, 'Mirrorball Tax', 'Disco Meridian'],
  [1980, 'Teléfono Sin Hilo', 'Cabina 9', 'Teléfono Sin Hilos', 'Cabina Nueve'],
  [1981, 'Cinta de Cromo', 'Cabina 9', undefined, 'Cabina Nueve'],
  [1982, 'Mundial en el Bar', 'Los Suplentes'],
  [1983, 'Plastic Weather', 'Echo Motel'],
  [1984, 'Neón en la Lluvia', 'Radio Polar'],
  [1984, 'Hombreras', 'Las Modistas'],
  [1985, 'Midnight Photocopy', 'Echo Motel'],
  [1986, 'Laca', 'Las Modistas'],
  [1987, 'Autopista del Norte Frío', 'Radio Polar'],
  [1988, 'Corazón de Fósforo', 'Eva Lindón'],
  [1989, 'Última Moneda', 'Los Recreativos'],
  [1991, 'Kilómetro Cero y Medio', 'Los Inquilinos', 'Km Cero y Medio'],
  [1992, 'Flannel Sunday', 'Gravel Choir'],
  [1993, 'Grunge de Provincias', 'Barrio Lejos'],
  [1994, 'Contestador Automático', 'Los Inquilinos'],
  [1995, 'Orbit Cafeteria', 'Lazer Picnic'],
  [1996, 'Ruta del Chicle', 'DJ Membrillo'],
  [1997, 'Tamagotchi Triste', 'Pixel y Compañía'],
  [1998, 'Bajo el Andamio', 'Barrio Lejos'],
  [1998, 'Glitter Postcode', 'Sugar Alarm'],
  [1999, 'Efecto 2000', 'Pixel y Compañía', 'Efecto Dos Mil'],
  [2000, 'Politono de Amor', 'Noa Villar'],
  [2001, 'Dial-Up Romance', 'The Busy Signals', undefined, 'Busy Signals'],
  [2002, 'Operación Desayuno', 'Los Finalistas'],
  [2003, 'Modo Avión', 'Clara Nadal'],
  [2004, 'Skate Park Cathedral', 'Borrowed Amps'],
  [2005, 'Reguero de Estrellas', 'MC Canela'],
  [2006, 'Zumbido', 'Clara Nadal'],
  [2007, 'Perfil Nuevo', 'Los Finalistas'],
  [2008, 'Burbuja', 'Hipoteca Fija'],
  [2009, 'Pixel Beach', 'Noa Villar'],
  [2010, 'Vuvuzela Love', 'Sol y Sombra FC', undefined, 'Sol y Sombra'],
  [2011, 'Tejados de Cobre', 'Ukelele Norte'],
  [2012, 'End of the Calendar', 'Maya Static'],
  [2013, 'Bosque Eléctrico', 'Ukelele Norte'],
  [2014, 'Selfie con Fantasma', 'Niña Vapor'],
  [2016, 'Casi Verano', 'Luna Park Siete', undefined, 'Luna Park 7'],
  [2016, 'Low Battery', 'Maya Static'],
  [2017, 'Despacho a las Tres', 'Luna Park Siete'],
  [2019, 'Patinete', 'Trapo Fino'],
  [2020, 'Balcones a las Ocho', 'Vecinos del Quinto'],
  [2021, 'Mute Button', 'Cloud Kitchen Club'],
  [2022, 'Pantalla Partida', 'Niña Vapor'],
  [2024, 'Notas de Voz', 'Iria Sanz'],
  [2025, 'Sin Cobertura', 'Iria Sanz'],
  [2026, 'Slow Elevator Summer', 'Cloud Kitchen Club'],
];

/** Género de cada artista inventado, con los nombres del catálogo real. */
const genreOf: Record<string, string> = {
  'Orquesta Miramar': 'Jazz, blues, country y folk',
  'Trío Albahaca': 'Canción de autor, flamenco y copla',
  'Nico Bermejo': 'Canción de autor, flamenco y copla',
  'The Copper Kettles': 'Jazz, blues, country y folk',
  'Pilarín Cordero': 'Canción de autor, flamenco y copla',
  'Los Faroles Verdes': 'Pop',
  'The Wet Pigeons': 'Rock y alternativo',
  'Maribel y los Sellos': 'Pop',
  'Velvet Teapot': 'Rock y alternativo',
  'Conjunto Alambre': 'Música latina',
  'Los Termos': 'Rock y alternativo',
  'Harlan Moss': 'Jazz, blues, country y folk',
  'Marga Reyero': 'Pop',
  'Disco Meridian': 'Soul, R&B, funk y disco',
  'Purpurina 78': 'Soul, R&B, funk y disco',
  'Cabina 9': 'Pop',
  'Los Suplentes': 'Rock y alternativo',
  'Echo Motel': 'Electrónica y dance',
  'Radio Polar': 'Pop',
  'Las Modistas': 'Pop',
  'Eva Lindón': 'Soul, R&B, funk y disco',
  'Los Recreativos': 'Rock y alternativo',
  'Los Inquilinos': 'Rock y alternativo',
  'Gravel Choir': 'Rock y alternativo',
  'Barrio Lejos': 'Rock y alternativo',
  'Lazer Picnic': 'Electrónica y dance',
  'DJ Membrillo': 'Electrónica y dance',
  'Pixel y Compañía': 'Pop',
  'Sugar Alarm': 'Pop',
  'Noa Villar': 'Pop',
  'The Busy Signals': 'Rock y alternativo',
  'Los Finalistas': 'Pop',
  'Clara Nadal': 'Pop',
  'Borrowed Amps': 'Rock y alternativo',
  'MC Canela': 'Hip-hop, rap y trap',
  'Hipoteca Fija': 'Rock y alternativo',
  'Sol y Sombra FC': 'Música latina',
  'Ukelele Norte': 'Jazz, blues, country y folk',
  'Maya Static': 'Electrónica y dance',
  'Niña Vapor': 'Hip-hop, rap y trap',
  'Luna Park Siete': 'Pop',
  'Trapo Fino': 'Hip-hop, rap y trap',
  'Vecinos del Quinto': 'Canción de autor, flamenco y copla',
  'Cloud Kitchen Club': 'Electrónica y dance',
  'Iria Sanz': 'Música latina',
};

export const demoSongs: readonly DemoSong[] = rows.map(([year, title, artist, titleAlias, artistAlias], i) => ({
  id: `demo-${String(i + 1).padStart(2, '0')}`,
  title,
  artist,
  year,
  titleAliases: titleAlias ? [titleAlias] : undefined,
  artistAliases: artistAlias ? [artistAlias] : undefined,
  genre: genreOf[artist]!,
  // Reparto inventado, el mismo que fixtures/songs.ts.
  fame: (i * 7) % 11,
}));

/** Canción que reparte el motor del navegador: la demo o la de un paquete sin conexión. */
export interface CatalogSong extends Omit<DemoSong, 'genre' | 'fame'> {
  /** Sin género solo sale cuando la mesa deja todos los géneros. */
  genre?: string;
  /** Sin índice solo sale cuando la mesa no lo acota. */
  fame?: number;
  /** Ruta pública de la funda. Sin ella se usa la de la demo. */
  cover?: string;
}

let active: readonly CatalogSong[] = demoSongs;
let index = new Map(active.map((song) => [song.id, song]));

/** Canciones con las que juega ahora el motor del navegador. */
export const catalogSongs = (): readonly CatalogSong[] => active;

/** Cambia el catálogo del motor. El modo sin conexión pasa aquí las canciones de su paquete. */
export function setCatalog(songs: readonly CatalogSong[]): void {
  active = songs;
  index = new Map(songs.map((song) => [song.id, song]));
}

export const songById = (id: string): CatalogSong => {
  const song = index.get(id);
  if (!song) throw new Error(`Canción desconocida: ${id}`);
  return song;
};
