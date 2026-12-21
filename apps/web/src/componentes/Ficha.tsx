/**
 * Ficha de festival: moneda con canto de color, un vinilo marino dentro y el
 * valor en la galleta central. El 1 es coral, el 2 lima y el desafío cielo.
 */
export type Denominacion = 1 | 2 | 'desafio';

const INK = '#2d2960';
const VINYL = '#343079';
const COLORS: Record<string, string> = { 1: '#ff6846', 2: '#d5ed86', desafio: '#b6dfff' };

export function FichaIcono({ valor = 1 }: { valor?: Denominacion }) {
  const color = COLORS[String(valor)]!;
  return (
    <svg viewBox="0 0 24 24" className="ficha-icono" data-valor={valor} aria-hidden="true">
      {/* Canto con muescas, como el de una moneda. */}
      <circle cx="12" cy="12" r="11.4" fill={color} stroke={INK} strokeWidth="1" />
      <circle cx="12" cy="12" r="10.1" fill="none" stroke={INK} strokeWidth="0.9" strokeDasharray="0.7 1.4" strokeOpacity="0.55" />
      <circle cx="12" cy="12" r="8.3" fill={VINYL} stroke={INK} strokeWidth="0.6" />
      {/* Surcos del vinilo. */}
      <circle cx="12" cy="12" r="6.9" fill="none" stroke="#8d89c4" strokeWidth="0.35" strokeOpacity="0.8" />
      <circle cx="12" cy="12" r="5.6" fill="none" stroke="#8d89c4" strokeWidth="0.35" strokeOpacity="0.8" />
      <circle cx="12" cy="12" r="4.2" fill={color} />
      {valor === 'desafio' ? (
        <path d="M12.9 8.9 10.4 12.3h1.7l-1 2.8 2.6-3.6h-1.7z" fill={INK} />
      ) : (
        <text x="12" y="14.15" textAnchor="middle" fontSize="6" fontWeight="800" fontFamily="system-ui, sans-serif" fill={INK}>
          {valor}
        </text>
      )}
    </svg>
  );
}

export const fichas = (n: number) => `${n} ${n === 1 ? 'ficha' : 'fichas'}`;

export function Fichas({ n, label }: { n: number; label?: string }) {
  return (
    <span className="fichas">
      <FichaIcono />
      <span aria-hidden="true">{n}</span>
      <span className="solo-lector">{label ?? fichas(n)}</span>
    </span>
  );
}

/** Precio dentro de un botón: «1 ficha». La moneda enseña lo que se paga. */
export function Precio({ n, desafio }: { n: number; desafio?: boolean }) {
  return (
    <span className="precio">
      <FichaIcono valor={desafio ? 'desafio' : n === 2 ? 2 : 1} />
      {fichas(n)}
    </span>
  );
}
