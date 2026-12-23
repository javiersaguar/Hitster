import { readFileSync } from 'node:fs';
import { PACKS } from '@hitster/contracts';
import { describe, expect, it } from 'vitest';
import { BADGES } from '../marca';

type Palette = Record<string, string>;

const css = readFileSync(new URL('./paquetes.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const palette = (id: string): Palette => {
  const block = css.match(new RegExp(`\\[data-paquete='${id}'\\]\\s*\\{([^}]*)\\}`))?.[1] ?? '';
  return Object.fromEntries([...block.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/g)].map((m) => [m[1]!, m[2]!]));
};
const base = palette('todo');
/** Las mesas oscuras se leen con la crema. Es la lista de `paquetes.css`. */
const DARK = ['discoteca', 'urbano', 'rock'];

const linear = (hex: string) => [1, 3, 5].map((i) => {
  const c = parseInt(hex.slice(i, i + 2), 16) / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}) as [number, number, number];
const luminance = ([r, g, b]: [number, number, number]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const contrast = (a: [number, number, number], b: [number, number, number]) => {
  const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (high + 0.05) / (low + 0.05);
};
/** `color-mix(in oklab, a p, b)` como lo calcula el navegador. */
function mix(a: string, b: string, p: number): [number, number, number] {
  const lab = (hex: string) => {
    const [r, g, bl] = linear(hex);
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
  };
  const [x, y] = [lab(a), lab(b)];
  const [L, A, B] = x.map((v, i) => v * p + y[i]! * (1 - p)) as [number, number, number];
  const l = (L + 0.3963377774 * A + 0.2158037573 * B) ** 3;
  const m = (L - 0.1055613458 * A - 0.0638541728 * B) ** 3;
  const s = (L - 0.0894841775 * A - 1.291485548 * B) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}

describe.each(['todo', ...PACKS])('paleta %s', (id) => {
  const own = palette(id);
  const p: Palette = { ...base, ...own };
  const dark = DARK.includes(id);

  it('define sus colores', () => {
    expect(Object.keys(own).length).toBeGreaterThan(20);
    if (id !== 'todo') expect([own.fondo, own.noche, own.violeta]).not.toEqual([base.fondo, base.noche, base.violeta]);
  });

  it('se lee en todas las superficies', () => {
    const text = dark ? p.crema! : p.tinta!;
    const soft = dark ? p['noche-suave']! : p['tinta-suave']!;
    const pairs: [string, string, [number, number, number], number][] = [
      ['texto en la mesa', text, linear(p.fondo!), 4.5],
      ['texto suave en la mesa', soft, linear(p.fondo!), 4.5],
      ['error en la mesa', dark ? p['error-noche']! : p.coral!, linear(p.fondo!), 4.5],
      ['foco en la mesa', dark ? p.sol! : p.marino!, linear(p.fondo!), 3],
      ...['papel', 'violeta', 'acento-rayo', 'sol', 'cielo', 'lima-fondo'].map((name) => [`tinta en ${name}`, p.tinta!, linear(p[name]!), 4.5] as [string, string, [number, number, number], number]),
      ...['tinta-suave', 'marino', 'lima', 'coral'].map((name) => [`${name} en papel`, p[name]!, linear(p.papel!), 4.5] as [string, string, [number, number, number], number]),
      ['marino en cielo', p.marino!, linear(p.cielo!), 4.5],
      ...['noche', 'tinta', 'marino', 'tono-acierto', 'tono-desafio'].map((name) => [`crema en ${name}`, p.crema!, linear(p[name]!), 4.5] as [string, string, [number, number, number], number]),
      ...['noche', 'tono-acierto', 'tono-desafio'].map((name) => [`noche suave en ${name}`, p['noche-suave']!, linear(p[name]!), 4.5] as [string, string, [number, number, number], number]),
      ['tarjeta del selector', p['noche-suave']!, mix(p['noche-alta']!, p.noche!, 0.45), 4.5],
      ['error de noche', p['error-noche']!, linear(p.noche!), 4.5],
      ...BADGES.flatMap(({ color, name }) => [
        [`tinta en ${name}`, p.tinta!, linear(color), 4.5],
        [`línea de ${name}`, soft, mix(color, p.fondo!, 0.28), 4.5],
      ] as [string, string, [number, number, number], number][]),
    ];
    const weak = pairs.map(([what, ink, paper, least]) => ({ what, ratio: contrast(linear(ink), paper), least })).filter(({ ratio, least }) => ratio < least);
    expect(weak).toEqual([]);
  });
});
