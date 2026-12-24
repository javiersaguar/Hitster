import { describe, expect, it } from 'vitest';
import { CLUES } from './clues-data.ts';
import { pickClue } from './clues.ts';

const years = Object.entries(CLUES).map(([year, text]) => [Number(year), text.trim().split('\n')] as const);
const song = { year: 1975, title: 'Canción inventada', artist: 'Nadie' };

describe('pistas del año', () => {
  it('hay unas veinte por año desde 1950, sin repetir y sin decir el año', () => {
    expect(years.map(([year]) => year)).toEqual(Array.from({ length: 77 }, (_, i) => 1950 + i));
    for (const [year, clues] of years) {
      expect(clues.length, String(year)).toBeGreaterThanOrEqual(20);
      expect(new Set(clues).size, String(year)).toBe(clues.length);
      for (const clue of clues) {
        expect(clue).not.toContain(String(year));
        expect(clue).not.toMatch(new RegExp(`['’]${String(year).slice(2)}\\b`));
        expect(clue.length, clue).toBeLessThan(130);
      }
    }
  });

  it('no repite ninguna hasta haberlas visto todas, y después empieza por las más antiguas', () => {
    const used: string[] = [];
    const total = years.find(([year]) => year === song.year)![1].length;
    for (let i = 0; i < total; i++) used.push(pickClue(song, used, Math.random)!.id);
    expect(new Set(used).size).toBe(total);
    expect(used.slice(0, Math.ceil(total / 2))).toContain(pickClue(song, used, Math.random)!.id);
  });

  it('no nombra la canción ni a su artista', () => {
    const all = (artist: string, title: string, year: number) => {
      const used: string[] = [];
      const total = years.find(([y]) => y === year)![1].length;
      return Array.from({ length: total }, () => {
        const clue = pickClue({ year, title, artist }, used, Math.random)!;
        used.push(clue.id);
        return clue.text;
      }).join('\n');
    };
    expect(all('Nadie', 'Otra', 1975)).toContain('Bruce Springsteen');
    expect(all('Bruce Springsteen & The E Street Band', 'Thunder Road', 1975)).not.toContain('Springsteen');
    expect(all('Nadie', 'Born to Run (Remastered)', 1975)).not.toContain('Born to Run');
  });

  it('sin pistas de ese año devuelve null', () => {
    expect(pickClue({ ...song, year: 1900 }, [], Math.random)).toBeNull();
  });
});
