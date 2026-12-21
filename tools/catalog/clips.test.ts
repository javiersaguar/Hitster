import { describe, expect, it } from 'vitest';
import { clipFilters, clipLength } from './clips.ts';

describe('cortes del catálogo', () => {
  it('recorta, iguala el volumen y funde 10 ms a cada lado', () => {
    expect(clipFilters(42_000, 30_000)).toBe(
      'atrim=start=42:duration=30,asetpts=PTS-STARTPTS,loudnorm=I=-16:TP=-1:LRA=11,'
      + 'afade=t=in:d=0.01,afade=t=out:st=29.99:d=0.01',
    );
  });

  it('el fundido de salida acaba con un corte más corto', () => {
    expect(clipFilters(0, clipLength(18_500, 0))).toMatch(/afade=t=out:st=18\.49:d=0\.01$/);
  });
});
