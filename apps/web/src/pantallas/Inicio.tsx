import { CloudSlashIcon, PauseIcon, PlayIcon, QrCodeIcon, TelevisionIcon } from '@phosphor-icons/react';
import { domAnimation, LazyMotion, useReducedMotion } from 'motion/react';
import * as m from 'motion/react-m';
import { useState, type CSSProperties } from 'react';
import { FuegosArtificiales } from '../componentes/FuegosArtificiales';
import { PortadaEscena } from '../componentes/PortadaEscena';
import { usePaleta } from '../componentes/Paquetes';
import { BotonPantalla } from '../componentes/PantallaCompleta';
import { Reglas } from '../componentes/Reglas';
import type { GameView } from '../contrato/tipos';
import { BRAND } from '../marca';

const listed = new Intl.ListFormat('es', { type: 'conjunction' });

interface Props {
  saved: GameView | null;
  onCreate: () => void;
  /** Esta pantalla hace de tele y se juega con los móviles. */
  onTele?: () => void;
  /** Este móvil se une a la partida de otra pantalla leyendo su QR. */
  onJoin?: () => void;
  onResume: () => void;
  /** Se juega con el paquete de canciones guardado en este dispositivo. */
  offline?: boolean;
  onSongs?: () => void;
}

export function Inicio({ saved, onCreate, onTele, onJoin, onResume, offline = false, onSongs }: Props) {
  const still = !!useReducedMotion();
  const [paused, setPaused] = useState(false);
  usePaleta(null);

  return (
    <LazyMotion features={domAnimation} strict>
      <main className="inicio" data-quieto={still || paused || undefined}>
        <FuegosArtificiales still={still} paused={paused} />
        <div className="inicio-ecualizador" aria-hidden="true">
          {Array.from({ length: 32 }, (_, i) => (
            <i key={i} style={{ '--i': i, '--alto': 0.35 + ((i * 37) % 60) / 100 } as CSSProperties} />
          ))}
        </div>
        <div className="inicio-texto">
          <h1>
            <span className="solo-lector">{`${BRAND.name}-${BRAND.edition}`}</span>
            <span className="inicio-letras" aria-hidden="true">
              {[...BRAND.name].map((letter, i) => (
                <m.span
                  key={i}
                  initial={still ? false : { opacity: 0, transform: 'translateY(-90%) rotate(-18deg) scale(0.9)' }}
                  animate={{ opacity: 1, transform: 'translateY(0%) rotate(0deg) scale(1)' }}
                  transition={{ type: 'spring', duration: 0.7, bounce: 0.3, delay: i * 0.06 }}
                >
                  <span style={{ '--i': i } as CSSProperties}>{letter}</span>
                </m.span>
              ))}
            </span>
            <m.span
              className="inicio-edicion"
              aria-hidden="true"
              initial={still ? false : { opacity: 0, transform: 'translateX(-12%)' }}
              animate={{ opacity: 1, transform: 'translateX(0%)' }}
              transition={{ type: 'spring', duration: 0.7, bounce: 0.2, delay: 0.45 }}
            >
              <span>{BRAND.edition}</span>
            </m.span>
          </h1>
          <div className="inicio-botones">
            {saved && (
              <button type="button" className="boton-principal" onClick={onResume}>
                Continuar partida
              </button>
            )}
            <button type="button" className={saved ? 'boton' : 'boton-principal'} onClick={onCreate}>
              Crear partida
            </button>
            {onTele && (
              <button type="button" className="boton" onClick={onTele}>
                <TelevisionIcon aria-hidden /> Jugar en la tele
              </button>
            )}
            {onJoin && (
              <button type="button" className="boton inicio-unirse" onClick={onJoin}>
                <QrCodeIcon aria-hidden /> Unirse con el QR
              </button>
            )}
            <Reglas
              trigger={
                <button type="button" className="boton">
                  Ver las reglas
                </button>
              }
            />
            {onSongs && (
              <button type="button" className="boton-plano" onClick={onSongs}>
                <CloudSlashIcon aria-hidden /> <span>Canciones sin conexión</span>
              </button>
            )}
          </div>
          {offline && <p className="nota">Sin conexión: se juega con las canciones guardadas en este dispositivo.</p>}
          {saved && <p className="nota">Guardada: {listed.format(saved.teams.map((t) => `${t.name} (${t.cards.length})`))}.</p>}
        </div>
        <PortadaEscena still={still} paused={paused} />
        {!still && (
          <button
            type="button"
            className="inicio-pausa"
            aria-label={paused ? 'Reanudar la animación' : 'Pausar la animación'}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? <PlayIcon weight="fill" aria-hidden /> : <PauseIcon weight="fill" aria-hidden />}
          </button>
        )}
        <BotonPantalla className="inicio-pausa inicio-completa" />
      </main>
    </LazyMotion>
  );
}
