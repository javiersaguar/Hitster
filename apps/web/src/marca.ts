/** Nombre del juego. También está en el título de `index.html`. */
export const BRAND = { name: 'HITSTER', edition: 'Festival edition' };

/**
 * Color de cada distintivo. Todos son claros para leer tinta encima y ninguno
 * coincide con los que ya significan algo: violeta, lima, coral y ámbar.
 * El dibujo de la galleta distingue a los equipos también sin color.
 */
export const BADGES = [
  { color: '#ffb199', name: 'diana' },
  { color: '#b6dfff', name: 'mitades' },
  { color: '#d5ed86', name: 'rayas' },
  { color: '#ffe08a', name: 'cuartos' },
  { color: '#f3c7a4', name: 'pétalos' },
  { color: '#9ee0d0', name: 'banda' },
  { color: '#f4b8c8', name: 'puntos' },
  { color: '#d7c4ff', name: 'triángulo' },
] as const;

export const badgeColor = (badge: number) => BADGES[badge % BADGES.length]!.color;
