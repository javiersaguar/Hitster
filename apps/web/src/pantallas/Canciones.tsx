import { ArrowLeftIcon, CheckCircleIcon, FileArrowUpIcon, TrashIcon } from '@phosphor-icons/react';
import { useEffect, useId, useState } from 'react';
import { usePaleta } from '../componentes/Paquetes';
import {
  importPack,
  installedPack,
  packSupported,
  removePack,
  storageEstimate,
  type PackCatalog,
  type PackProgress,
} from '../paquete/almacen';

const numbers = new Intl.NumberFormat('es-ES');
const gigas = (bytes: number) =>
  bytes >= 1e9
    ? `${new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1 }).format(bytes / 1e9)} GB`
    : `${numbers.format(Math.round(bytes / 1e6))} MB`;

type Status =
  | { kind: 'loading' }
  | { kind: 'ready'; pack: PackCatalog | null; usage: number | null }
  | { kind: 'importing'; progress: PackProgress }
  | { kind: 'error'; message: string; pack: PackCatalog | null };

/**
 * Paquete de canciones para jugar sin conexión. Se elige el archivo .tar que
 * genera el ordenador de casa y se copia al dispositivo. Al terminar, la app se
 * recarga y juega con esas canciones.
 */
export function Canciones({ onBack, onChanged }: { onBack: () => void; onChanged: () => void }) {
  usePaleta(null);
  const [status, setStatus] = useState<Status>({ kind: 'loading' });
  const [confirming, setConfirming] = useState(false);
  const input = useId();

  const refresh = async () => {
    const [pack, estimate] = await Promise.all([installedPack(), storageEstimate()]);
    setStatus({ kind: 'ready', pack, usage: estimate?.usage ?? null });
  };

  useEffect(() => {
    void refresh();
  }, []);

  const pack = status.kind === 'ready' || status.kind === 'error' ? status.pack : null;
  const busy = status.kind === 'importing' || status.kind === 'loading';

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setConfirming(false);
    setStatus({ kind: 'importing', progress: { bytes: 0, total: file.size, files: 0 } });
    try {
      await importPack(file, (progress) => setStatus({ kind: 'importing', progress }));
      onChanged();
    } catch (error) {
      setStatus({ kind: 'error', message: error instanceof Error ? error.message : String(error), pack: await installedPack() });
    }
  };

  const remove = async () => {
    if (!confirming) return setConfirming(true);
    setStatus({ kind: 'loading' });
    await removePack();
    onChanged();
  };

  return (
    <main className="configuracion canciones">
      <header>
        <button type="button" className="boton-plano" onClick={onBack} disabled={status.kind === 'importing'}>
          <ArrowLeftIcon aria-hidden /> <span>Inicio</span>
        </button>
        <h1 tabIndex={-1}>Canciones sin conexión</h1>
      </header>

      <section aria-labelledby="titulo-paquete">
        <h2 id="titulo-paquete">Paquete de este dispositivo</h2>
        {!packSupported() ? (
          <p className="campo-error" role="alert">Este navegador no permite guardar canciones. Abre la app instalada o usa Safari o Chrome.</p>
        ) : status.kind === 'loading' ? (
          <p className="nota">Comprobando…</p>
        ) : pack ? (
          <p className="canciones-estado">
            <CheckCircleIcon weight="fill" aria-hidden />
            <span>
              <b>{numbers.format(pack.songs.length)} canciones</b> guardadas
              {status.kind === 'ready' && status.usage ? `, ${gigas(status.usage)}` : ''}. Se juega con ellas sin red.
            </span>
          </p>
        ) : (
          <p className="nota">
            Todavía no hay canciones en este dispositivo. Mientras tanto se juega con las canciones de demostración.
          </p>
        )}
      </section>

      {packSupported() && (
        <section aria-labelledby="titulo-importar">
          <h2 id="titulo-importar">{pack ? 'Actualizar el paquete' : 'Importar un paquete'}</h2>
          <p className="nota">
            Elige el archivo <b>.tar</b> que genera el ordenador de casa. En el iPad, pásalo antes con AirDrop o por
            cable a la app Archivos y abre esta app desde la pantalla de inicio para tener espacio suficiente.
          </p>
          {status.kind === 'importing' ? (
            <div className="canciones-progreso">
              <progress value={status.progress.bytes} max={status.progress.total} aria-labelledby="texto-progreso" />
              <p id="texto-progreso" aria-live="polite">
                {gigas(status.progress.bytes)} de {gigas(status.progress.total)}, {numbers.format(status.progress.files)} archivos.
                No cierres la app.
              </p>
            </div>
          ) : (
            <>
              <input
                id={input}
                className="solo-lector"
                type="file"
                accept=".tar,application/x-tar"
                disabled={busy}
                onChange={(event) => {
                  void choose(event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
              />
              <label htmlFor={input} className="boton-principal" aria-disabled={busy || undefined}>
                <FileArrowUpIcon aria-hidden /> <span>Elegir paquete</span>
              </label>
            </>
          )}
          {status.kind === 'error' && (
            <p className="campo-error" role="alert">
              {status.message} Puedes volver a elegir el archivo: lo ya copiado no se repite.
            </p>
          )}
        </section>
      )}

      {pack && status.kind !== 'importing' && (
        <section aria-labelledby="titulo-borrar">
          <h2 id="titulo-borrar">Liberar espacio</h2>
          <button type="button" className="boton" onClick={() => void remove()} disabled={busy}>
            <TrashIcon aria-hidden /> <span>{confirming ? 'Sí, borrar las canciones' : 'Borrar el paquete'}</span>
          </button>
          {confirming && <p className="nota">Se borran todas las canciones de este dispositivo. Las partidas guardadas también.</p>}
        </section>
      )}
    </main>
  );
}
