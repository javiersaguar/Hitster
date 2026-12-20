/** Ficha: el adaptador que se encaja en el centro de un single de 45 rpm. */
export function FichaIcono() {
  return (
    <svg viewBox="0 0 24 24" className="ficha-icono" aria-hidden="true">
      <circle cx="12" cy="12" r="11" fill="currentColor" />
      <g fill="#14183c">
        <circle cx="12" cy="12" r="2.6" />
        {[0, 120, 240].map((a) => (
          <rect key={a} x="10.9" y="3.4" width="2.2" height="5" rx="1.1" transform={`rotate(${a} 12 12)`} />
        ))}
      </g>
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

/** Precio dentro de un botón: «1 ficha». */
export function Precio({ n }: { n: number }) {
  return (
    <span className="precio">
      <FichaIcono />
      {fichas(n)}
    </span>
  );
}
