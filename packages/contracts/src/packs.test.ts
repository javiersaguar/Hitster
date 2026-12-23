import { describe, expect, it } from 'vitest';
import { demoSongs } from '../../../fixtures/songs.ts';
import { PACK_SONGS } from './packs-data.ts';
import { inPack, KEY_LENGTH, PACKS, songKey } from './packs.ts';

describe('paquetes de canciones', () => {
  it('reconoce la canción aunque cambien tildes, mayúsculas o signos', () => {
    const key = songKey({ artist: 'Mecano', title: 'Hijo de la Luna' });
    expect(key).toHaveLength(KEY_LENGTH);
    expect(songKey({ artist: 'MECANO', title: '¡Hijo de la luna!' })).toBe(key);
    expect(songKey({ artist: 'Rocío Jurado', title: 'Señora' })).toBe(songKey({ artist: 'Rocio Jurado', title: 'Senora' }));
    expect(songKey({ artist: 'Mecano', title: 'Cruz de navajas' })).not.toBe(key);
  });

  it('las listas generadas están completas y sin repetir', () => {
    for (const keys of Object.values(PACK_SONGS)) {
      expect(keys.length % KEY_LENGTH).toBe(0);
      const list = keys.match(new RegExp(`.{${KEY_LENGTH}}`, 'g')) ?? [];
      expect(new Set(list).size).toBe(list.length);
      expect(list.length).toBeGreaterThanOrEqual(40);
    }
  });

  it('sin paquete entran todas y dos paquetes salen de una regla', () => {
    const song = { artist: 'Nadie', title: 'Ninguna', year: 1979 };
    expect(inPack(song)).toBe(true);
    expect(inPack(song, null)).toBe(true);
    expect(inPack(song, 'guateque')).toBe(true);
    expect(inPack({ ...song, year: 1980 }, 'guateque')).toBe(false);
    expect(inPack(song, 'temazos')).toBe(false);
    expect(inPack({ ...song, fame: 8 }, 'temazos')).toBe(true);
    expect(inPack({ ...song, fame: 7 }, 'temazos')).toBe(false);
    expect(inPack(song, 'rock')).toBe(false);
  });

  it('la demo trae canciones de todos los paquetes menos el de Navidad', () => {
    for (const pack of PACKS) {
      const count = demoSongs.filter((song) => inPack(song, pack)).length;
      if (pack === 'navidad') expect(count).toBe(0);
      else expect(count, pack).toBeGreaterThanOrEqual(12);
    }
  });
});
