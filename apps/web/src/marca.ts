/** Nombre del juego. También está en el título de `index.html`. */
export const BRAND = { name: 'HITSTER', edition: 'Festival edition' };

/**
 * Distintivo de cada equipo: un dibujo y un fondo claro para leer tinta encima.
 * Ningún fondo repite el color del dibujo que lleva. El dibujo distingue a los
 * equipos también sin color.
 */
export const BADGES = [
  { color: '#ffe08a', name: 'vinilo con cascos', icon: 'vinilo-cascos' },
  { color: '#d5ed86', name: 'megáfono', icon: 'megafono' },
  { color: '#ffb199', name: 'radiocasete', icon: 'radiocasete' },
  { color: '#b6dfff', name: 'altavoz', icon: 'altavoz' },
  { color: '#f4b8c8', name: 'casete con gafas', icon: 'casete' },
  { color: '#9ee0d0', name: 'disco radiante', icon: 'disco-sol' },
] as const;

const badgeOf = (badge: number) => BADGES[badge % BADGES.length]!;
export const badgeColor = (badge: number) => badgeOf(badge).color;
export const badgeIcon = (badge: number) => `/equipos/${badgeOf(badge).icon}.png`;

/** Colores de confeti y cohetes: los de la paleta que esté puesta. */
export const partyColors = () => {
  const palette = getComputedStyle(document.documentElement);
  return ['--violeta', '--sol', '--cielo', '--lima-fondo', '--fiesta', '--crema'].map((name) => palette.getPropertyValue(name).trim());
};
