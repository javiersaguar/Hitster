import clsx from 'clsx';
import { useState } from 'react';

/** Recuerda el valor anterior para que el cambio se vea. */
export function useCambio(value: number) {
  const [seen, setSeen] = useState({ now: value, before: value });
  if (seen.now !== value) setSeen({ now: value, before: seen.now });
  return { before: seen.before, changed: seen.before !== value };
}

/** Número del marcador: al cambiar, el viejo sube y el nuevo entra de un salto. */
export function Cifra({ value }: { value: number }) {
  const { before, changed } = useCambio(value);
  return (
    <span key={value} className={clsx('cifra', changed && 'es-cambio')} data-antes={before}>
      <span>{value}</span>
    </span>
  );
}
