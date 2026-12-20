import { useEffect, useRef, type ReactNode } from 'react';

/**
 * Título de la pantalla. Al cambiar de fase recibe el foco, para que el teclado
 * y el lector de pantalla sigan el juego aunque el botón pulsado desaparezca.
 */
export function Titular({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo(0, 0);
    ref.current?.focus({ preventScroll: true });
  }, []);
  return (
    <h1 ref={ref} tabIndex={-1} className="titular">
      {children}
    </h1>
  );
}
