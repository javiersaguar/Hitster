import { ArrowLeftIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { usePaleta } from '../componentes/Paquetes';
import { Rayos } from '../componentes/Rotulo';
import { cameraProblem, createReader, readLink } from '../mandos/lector';

const LOOK_MS = 160;

type Status = { kind: 'opening' } | { kind: 'looking'; hint: string | null } | { kind: 'found' } | { kind: 'failed'; message: string };

/** Escanea el QR de la pantalla grande sin salir de la app y une este móvil a esa partida. */
export function Unirse({ onBack, onRoom }: { onBack: () => void; onRoom: (room: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [status, setStatus] = useState<Status>({ kind: 'opening' });
  const [attempt, setAttempt] = useState(0);
  const join = useRef(onRoom);
  join.current = onRoom;
  usePaleta(null);

  useEffect(() => {
    let alive = true;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());

    setStatus({ kind: 'opening' });
    void (async () => {
      try {
        // Fuera de https el navegador ni siquiera ofrece la cámara.
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('sin cámara');
        const [read, opened] = await Promise.all([
          createReader(),
          navigator.mediaDevices
            .getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } })
            .then((opened) => (stream = opened)),
        ]);
        if (!alive) return stop();
        const view = video.current!;
        view.srcObject = opened;
        await view.play();
        if (!alive) return;
        setStatus({ kind: 'looking', hint: null });

        const look = () => {
          if (!alive) return;
          const text = read(view);
          const scan = text ? readLink(text, location.origin) : null;
          if (scan && 'room' in scan) {
            navigator.vibrate?.(60);
            setStatus({ kind: 'found' });
            stop();
            return join.current(scan.room);
          }
          if (scan) setStatus({ kind: 'looking', hint: scan.problem });
          timer = setTimeout(look, LOOK_MS);
        };
        look();
      } catch (error) {
        stop();
        if (alive) setStatus({ kind: 'failed', message: cameraProblem(error) });
      }
    })();

    // Con el móvil bloqueado o en otra app la cámara se corta: al volver se abre otra vez.
    const onVisible = () => {
      if (document.hidden) stop();
      else setAttempt((n) => n + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      stop();
    };
  }, [attempt]);

  return (
    <main className="vacio mando-conexion unirse">
      <Rayos />
      <button type="button" className="boton-plano tele-volver" onClick={onBack}>
        <ArrowLeftIcon aria-hidden /> <span>Inicio</span>
      </button>
      <h1>{status.kind === 'found' ? '¡Lo tengo!' : status.kind === 'failed' ? 'Sin cámara' : 'Apuntad al código'}</h1>
      <div className="unirse-visor" data-estado={status.kind}>
        <video ref={video} playsInline muted aria-label="Lo que ve la cámara" />
      </div>
      {status.kind === 'failed' ? (
        <>
          <p role="alert">{status.message}</p>
          <button type="button" className="boton-principal" onClick={() => setAttempt((n) => n + 1)}>
            Reintentar
          </button>
        </>
      ) : (
        <p role="status">
          {status.kind === 'opening'
            ? 'Abriendo la cámara. Si pide permiso, aceptadlo.'
            : status.kind === 'found'
              ? 'Conectando con la pantalla.'
              : (status.hint ?? 'Está en la pantalla grande, en «Jugar en la tele» o en «Mandos».')}
        </p>
      )}
    </main>
  );
}
