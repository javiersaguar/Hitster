import { useEffect, useRef } from 'react';
import { partyColors } from '../marca';

const GRAVITY = 190;
const MAX_SPARKS = 1400;

interface Rocket { x: number; y: number; vy: number; top: number; color: string }
interface Spark { x: number; y: number; vx: number; vy: number; age: number; life: number; color: string; size: number }

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!;

/**
 * Cohetes en un lienzo tras la portada. Estallan uno a uno y nunca iluminan la
 * pantalla entera, para no producir destellos molestos. Un toque lanza otro.
 * Con `seconds`, dejan de salir solos pasado ese tiempo.
 */
export function FuegosArtificiales({ still, paused, seconds = Infinity }: { still: boolean; paused: boolean; seconds?: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stopped = useRef(paused);
  stopped.current = paused;

  useEffect(() => {
    const element = canvas.current!;
    const host = element.parentElement!;
    const context = element.getContext('2d')!;
    const colors = partyColors();
    const rockets: Rocket[] = [];
    let sparks: Spark[] = [];
    let width = 0;
    let height = 0;
    let frame = 0;
    let last = 0;
    let next = 0.2;
    let elapsed = 0;

    const burst = (x: number, y: number, color: string) => {
      const scale = Math.min(width, height) / 800;
      const ring = Math.random() < 0.35;
      const second = pick(colors);
      const count = Math.min(150, MAX_SPARKS - sparks.length);
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2;
        const speed = (ring ? 520 - (i % 2) * 190 : 90 + Math.random() * 520) * Math.max(scale, 0.5);
        sparks.push({
          x, y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          life: 1.3 + Math.random() * 1.1,
          color: i % 3 ? color : second,
          size: 2.5 + Math.random() * 2.5,
        });
      }
    };
    const launch = (x: number, top: number) =>
      rockets.push({ x, y: height, top, vy: Math.max(height - top, 120) / 0.75, color: pick(colors) });

    const step = (dt: number) => {
      for (let i = rockets.length - 1; i >= 0; i--) {
        const rocket = rockets[i]!;
        rocket.y -= rocket.vy * dt;
        if (rocket.y <= rocket.top) {
          rockets.splice(i, 1);
          burst(rocket.x, rocket.top, rocket.color);
        }
      }
      const drag = Math.exp(-1.7 * dt);
      for (const spark of sparks) {
        spark.age += dt;
        spark.vx *= drag;
        spark.vy = spark.vy * drag + GRAVITY * dt;
        spark.x += spark.vx * dt;
        spark.y += spark.vy * dt;
      }
      sparks = sparks.filter((spark) => spark.age < spark.life);
    };
    const draw = () => {
      context.clearRect(0, 0, width, height);
      context.lineCap = 'round';
      for (const rocket of rockets) {
        context.globalAlpha = 0.9;
        context.strokeStyle = rocket.color;
        context.lineWidth = 4;
        context.beginPath();
        context.moveTo(rocket.x, rocket.y);
        context.lineTo(rocket.x, rocket.y + 60);
        context.stroke();
      }
      for (const spark of sparks) {
        context.globalAlpha = Math.max(0, 1 - (spark.age / spark.life) ** 2);
        context.strokeStyle = spark.color;
        context.lineWidth = spark.size;
        context.beginPath();
        context.moveTo(spark.x, spark.y);
        context.lineTo(spark.x - spark.vx * 0.11, spark.y - spark.vy * 0.11);
        context.stroke();
      }
      context.globalAlpha = 1;
    };
    /** Con movimiento reducido queda una foto fija del cielo. */
    const photo = () => {
      sparks = [];
      for (const [x, y] of [[0.12, 0.18], [0.44, 0.12], [0.3, 0.86]] as const) burst(width * x, height * y, pick(colors));
      for (let i = 0; i < 24; i++) step(1 / 60);
      draw();
    };
    const resize = () => {
      const ratio = Math.min(devicePixelRatio, 2);
      width = element.clientWidth;
      height = element.clientHeight;
      element.width = width * ratio;
      element.height = height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      if (still) photo();
      else draw();
    };
    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!stopped.current) {
        next -= dt;
        elapsed += dt;
        if (next <= 0 && elapsed < seconds) {
          launch(width * (0.06 + Math.random() * 0.88), height * (0.08 + Math.random() * 0.42));
          next = 0.35 + Math.random() * 0.35;
        }
        step(dt);
        draw();
      }
      frame = requestAnimationFrame(tick);
    };
    const tap = (event: PointerEvent) => {
      if (stopped.current || rockets.length > 6 || (event.target as Element).closest('button, .portada-agarre')) return;
      const box = element.getBoundingClientRect();
      launch(event.clientX - box.left, event.clientY - box.top);
    };

    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    if (!still) {
      host.addEventListener('pointerdown', tap);
      frame = requestAnimationFrame((now) => {
        last = now;
        tick(now);
      });
    }
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      host.removeEventListener('pointerdown', tap);
    };
  }, [still, seconds]);

  return <canvas ref={canvas} className="fuegos" aria-hidden="true" />;
}
