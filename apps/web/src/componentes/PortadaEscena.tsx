import { AnimatePresence, useAnimationFrame, useMotionValue, useTransform } from 'motion/react';
import * as m from 'motion/react-m';
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { coverUrl } from '../caratulas';
import { BRAND } from '../marca';
import { demoSongs } from '../simulador/catalogo';

const IN_OUT = [0.77, 0, 0.175, 1] as const;
const song = (id: string) => demoSongs.find((item) => item.id === id)!;
/** Las tres fijas dejan un hueco entre 1978 y 1995, y todas las que caen encajan en él. */
const LEFT = [song('demo-08'), song('demo-19')];
const RIGHT = song('demo-37');
const FALLING = ['demo-30', 'demo-22', 'demo-26', 'demo-24', 'demo-28'].map(song);
const CRUISE = 70;
const EVERY = 4200;

/** Disco en marcha. Se puede empujar con el dedo y vuelve poco a poco a su velocidad. */
function Vinilo({ stopped }: { stopped: boolean }) {
  const angle = useMotionValue(0);
  const transform = useTransform(angle, (value) => `rotate(${value}deg)`);
  const speed = useRef(CRUISE);
  const grab = useRef<{ angle: number; at: number } | null>(null);

  useAnimationFrame((_, delta) => {
    if (stopped || grab.current) return;
    const dt = Math.min(delta, 50) / 1000;
    speed.current += (CRUISE - speed.current) * (1 - Math.exp(-1.3 * dt));
    angle.set(angle.get() + speed.current * dt);
  });

  const pointerAngle = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return (Math.atan2(event.clientY - box.top - box.height / 2, event.clientX - box.left - box.width / 2) * 180) / Math.PI;
  };
  const release = () => {
    if (!grab.current) return;
    if (performance.now() - grab.current.at > 80) speed.current = 0;
    grab.current = null;
  };

  return (
    <div
      className="portada-agarre"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        grab.current = { angle: pointerAngle(event), at: performance.now() };
        speed.current = 0;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!grab.current) return;
        const next = pointerAngle(event);
        // El salto de 180 a -180 grados no debe dar una vuelta entera.
        const turn = ((next - grab.current.angle + 540) % 360) - 180;
        const now = performance.now();
        speed.current = Math.max(-1600, Math.min(1600, (turn / Math.max(now - grab.current.at, 8)) * 1000));
        angle.set(angle.get() + turn);
        grab.current = { angle: next, at: now };
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <m.div className="portada-vinilo" style={{ transform }}>
        <svg viewBox="0 0 100 100">
          <path id="portada-arco" d="M50 50m-31 0a31 31 0 1 1 62 0a31 31 0 1 1 -62 0" fill="none" />
          <text>
            <textPath href="#portada-arco" textLength="188" lengthAdjust="spacing">
              {`${BRAND.name} ★ ${BRAND.edition} ★ `}
            </textPath>
          </text>
          <circle cx="50" cy="50" r="5" />
        </svg>
      </m.div>
    </div>
  );
}

function Cara({ item }: { item: (typeof demoSongs)[number] }) {
  return (
    <span className="portada-cara">
      <img src={coverUrl(item)!} alt="" draggable={false} />
      <b>{item.year}</b>
    </span>
  );
}

/** El juego en bucle: suena el disco, cae una carta en su hueco, descubre el año y deja sitio a otra. */
export function PortadaEscena({ still, paused }: { still: boolean; paused: boolean }) {
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (still || paused) return;
    const timer = setInterval(() => setTurn((value) => value + 1), EVERY);
    return () => clearInterval(timer);
  }, [still, paused]);
  const falling = FALLING[turn % FALLING.length]!;

  return (
    <div className="portada" aria-hidden="true">
      <div className="portada-plato">
        <span className="portada-rayos" />
        <Vinilo stopped={still || paused} />
        <span className="portada-brazo" />
      </div>
      <ol className="portada-linea">
        {LEFT.map((item) => (
          <li key={item.id} className="portada-baila">
            <Cara item={item} />
          </li>
        ))}
        <li className="portada-hueco">
          <AnimatePresence initial={!still}>
            <m.div
              key={turn}
              className="portada-carta"
              initial={{ opacity: 0, transform: 'translateY(-150%) rotate(-14deg)' }}
              animate={{ opacity: 1, transform: 'translateY(0%) rotate(0deg)', transition: { type: 'spring', duration: 0.8, bounce: 0.3, delay: 0.35 } }}
              exit={{ opacity: 0, transform: 'translateY(60%) rotate(10deg)', transition: { duration: 0.3, ease: IN_OUT } }}
            >
              <m.div
                className="portada-giro"
                initial={still ? false : { transform: 'rotateY(180deg)' }}
                animate={{ transform: 'rotateY(0deg)' }}
                transition={{ duration: 0.6, delay: 1.4, ease: IN_OUT }}
              >
                <Cara item={falling} />
                <span className="portada-cara portada-dorso">?</span>
              </m.div>
            </m.div>
          </AnimatePresence>
        </li>
        <li className="portada-baila">
          <Cara item={RIGHT} />
        </li>
      </ol>
    </div>
  );
}
