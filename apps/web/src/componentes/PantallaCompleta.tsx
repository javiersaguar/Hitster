import { CornersInIcon, CornersOutIcon } from '@phosphor-icons/react';
import { useSyncExternalStore } from 'react';

/**
 * En el iPhone una web no puede ocupar la pantalla, y en el iPad se sale al deslizar
 * el dedo hacia abajo, justo lo que se hace al colocar una carta. Ahí la salida es la app.
 */
const isAppleTouch = () => navigator.maxTouchPoints > 1 && 'standalone' in navigator;
const alone = '(display-mode: standalone), (display-mode: fullscreen)';

export const isInstalled = () => matchMedia(alone).matches || (navigator as { standalone?: boolean }).standalone === true;
/** iPhone o iPad con el juego abierto en el navegador: solo desde la app se ve entero. */
export const needsApp = () => isAppleTouch() && !isInstalled();
const canFill = () => document.fullscreenEnabled && !isAppleTouch();

export const enterFullscreen = () => {
  if (canFill() && !document.fullscreenElement) void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined);
};

/** Android enseña la barra del navegador al llegar por el QR: se quita con el primer toque. */
export const fillPhone = () => {
  if (/Android/.test(navigator.userAgent) && !isInstalled()) enterFullscreen();
};

type Fill = 'off' | 'on' | 'none';
const read = (): Fill => {
  if (document.fullscreenElement) return 'on';
  // Con F11 o en la app a pantalla completa ya está todo ocupado.
  return canFill() && !matchMedia('(display-mode: fullscreen)').matches ? 'off' : 'none';
};
const subscribe = (listener: () => void) => {
  const media = matchMedia('(display-mode: fullscreen)');
  document.addEventListener('fullscreenchange', listener);
  media.addEventListener('change', listener);
  return () => {
    document.removeEventListener('fullscreenchange', listener);
    media.removeEventListener('change', listener);
  };
};

/** Botón redondo para ocupar toda la pantalla y para salir. No aparece donde no se puede. */
export function BotonPantalla({ className = 'boton-plano' }: { className?: string }) {
  const fill = useSyncExternalStore(subscribe, read);
  if (fill === 'none') return null;
  const on = fill === 'on';
  return (
    <button
      type="button"
      className={className}
      aria-label={on ? 'Salir de pantalla completa' : 'Pantalla completa'}
      onClick={() => (on ? void document.exitFullscreen() : enterFullscreen())}
    >
      {on ? <CornersInIcon weight="bold" aria-hidden /> : <CornersOutIcon weight="bold" aria-hidden />}
    </button>
  );
}
