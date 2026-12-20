/** Canciones y artistas inventados para la demo. El audio se sintetiza a partir del id. */
export interface DemoSong {
  id: string;
  title: string;
  artist: string;
  year: number;
  /** Respuestas que también valen, además del nombre visible. */
  titleAliases?: string[];
  artistAliases?: string[];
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

export const demoSongs: readonly DemoSong[] = rows.map(([year, title, artist, titleAlias, artistAlias], i) => ({
  id: `demo-${String(i + 1).padStart(2, '0')}`,
  title,
  artist,
  year,
  titleAliases: titleAlias ? [titleAlias] : undefined,
  artistAliases: artistAlias ? [artistAlias] : undefined,
}));

export const songById = (id: string): DemoSong => {
  const song = demoSongs.find((s) => s.id === id);
  if (!song) throw new Error(`Canción de demo desconocida: ${id}`);
  return song;
};
