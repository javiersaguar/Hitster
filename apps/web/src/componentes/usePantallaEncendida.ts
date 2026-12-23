import { useEffect } from 'react';

/**
 * Durante la partida nadie toca la tele: sin esto, el ordenador apagaría la pantalla a media canción.
 * En un móvil, bloquearse lo desconecta de la mesa mientras juegan los demás.
 */
export function usePantallaEncendida(on: boolean): void {
  useEffect(() => {
    if (!on || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let alive = true;
    // El navegador lo suelta al ocultar la página: se pide otra vez al volver.
    const ask = async () => {
      if (document.hidden) return;
      const next = await navigator.wakeLock.request('screen').catch(() => null);
      if (alive) lock = next;
      else void next?.release();
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release();
    };
  }, [on]);
}
