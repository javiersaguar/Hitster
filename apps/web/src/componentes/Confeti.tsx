import { useEffect, useRef } from 'react';
import { partyColors } from '../marca';
import { sinMovimiento } from './Vuelo';

const GRAVITY = 900;

interface Paper { x: number; y: number; vx: number; vy: number; w: number; h: number; angle: number; spin: number; flip: number; color: string }

interface Props {
  /** Segundos hasta cada disparo. */
  shots?: number[];
  /** Papeles de cada cañón. */
  amount?: number;
}

/**
 * Dos cañones de papelillos, uno en cada esquina de abajo. El lienzo deja de
 * dibujar cuando cae el último. Con movimiento reducido no se pinta.
 */
export function Confeti({ shots = [0], amount = 70 }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const plan = shots.join();

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const context = element.getContext('2d')!;
    const colors = partyColors();
    const ratio = Math.min(devicePixelRatio, 2);
    const width = element.clientWidth;
    const height = element.clientHeight;
    element.width = width * ratio;
    element.height = height * ratio;
    const pending = plan.split(',').map(Number).sort((a, b) => a - b);
    const size = Math.max(7, Math.min(width, height) / 65);
    let papers: Paper[] = [];
    let time = 0;
    let last = performance.now();

    const fire = () => {
      for (const side of [0, 1]) {
        for (let i = 0; i < amount; i++) {
          // Abanico hacia dentro. La fuerza sale de la altura para llenar cualquier pantalla.
          const angle = ((side ? 105 : 75) + (Math.random() - 0.5) * 50) * (Math.PI / 180);
          const force = Math.sqrt(2 * GRAVITY * height) * (0.75 + Math.random() * 0.85);
          papers.push({
            x: side ? width + 10 : -10,
            y: height * 0.96,
            vx: Math.cos(angle) * force * Math.max(1, width / height / 1.1),
            vy: -Math.sin(angle) * force,
            w: size * (0.7 + Math.random() * 0.6),
            h: size * (1 + Math.random() * 0.9),
            angle: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 9,
            flip: Math.random() * Math.PI * 2,
            color: colors[i % colors.length]!,
          });
        }
      }
    };

    let frame = requestAnimationFrame(function tick(now) {
      const dt = Math.min(Math.max(now - last, 0) / 1000, 0.05);
      last = now;
      time += dt;
      while (pending.length && time >= pending[0]!) {
        pending.shift();
        fire();
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      const drag = Math.exp(-1.5 * dt);
      for (const paper of papers) {
        paper.vx *= drag;
        // El papel frena al caer: baja planeando y no a plomo.
        paper.vy = Math.min(paper.vy * drag + GRAVITY * dt, 260);
        paper.x += paper.vx * dt;
        paper.y += paper.vy * dt;
        paper.angle += paper.spin * dt;
        paper.flip += 7 * dt;
        context.setTransform(ratio, 0, 0, ratio, paper.x * ratio, paper.y * ratio);
        context.rotate(paper.angle);
        context.scale(1, Math.cos(paper.flip));
        context.fillStyle = paper.color;
        context.fillRect(-paper.w / 2, -paper.h / 2, paper.w, paper.h);
      }
      papers = papers.filter((paper) => paper.y < height + 30);
      if (papers.length || pending.length) frame = requestAnimationFrame(tick);
      else context.clearRect(0, 0, width, height);
    });
    return () => cancelAnimationFrame(frame);
  }, [plan, amount]);

  return sinMovimiento() ? null : <canvas ref={canvas} className="confeti" aria-hidden="true" />;
}
