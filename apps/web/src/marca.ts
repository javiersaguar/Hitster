/** Nombre provisional. Es el único sitio donde aparece escrito. */
export const BRAND = 'Microsurco';

/**
 * Color de cada distintivo. Todos son claros para leer tinta encima y ninguno
 * coincide con los que ya significan algo: violeta, lima, coral y ámbar.
 * El dibujo de la galleta distingue a los equipos también sin color.
 */
export const BADGES = [
  { color: '#6ccbff', name: 'diana' },
  { color: '#ff9ed2', name: 'mitades' },
  { color: '#5de0bd', name: 'rayas' },
  { color: '#e6d3ae', name: 'cuartos' },
  { color: '#c3cde0', name: 'pétalos' },
  { color: '#d9a37c', name: 'banda' },
  { color: '#4fc0cf', name: 'puntos' },
  { color: '#e7b3ff', name: 'triángulo' },
] as const;

export const badgeColor = (badge: number) => BADGES[badge % BADGES.length]!.color;
