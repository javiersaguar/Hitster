/** Un disco cuyos surcos se estiran hasta ser líneas: el disco y la línea temporal son lo mismo. */
export function Surcos() {
  const rings = Array.from({ length: 9 }, (_, i) => 158 + i * 16);
  return (
    <svg className="surcos-arte" viewBox="0 0 1200 600" preserveAspectRatio="xMaxYMid slice" aria-hidden="true">
      <g fill="none" strokeWidth="2">
        {rings.map((r, i) => (
          <path key={r} className={i === 2 ? 'surco-vivo' : undefined} d={`M-400 ${300 - r}H900a${r} ${r} 0 0 1 0 ${2 * r}H-400`} />
        ))}
      </g>
      <circle cx="900" cy="300" r="104" className="arte-galleta" />
      <circle cx="900" cy="300" r="13" className="arte-agujero" />
    </svg>
  );
}
