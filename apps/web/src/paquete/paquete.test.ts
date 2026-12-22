import { describe, expect, it } from 'vitest';
import { packSongs, parseCatalog } from './almacen';
import { readTar } from './tar';
import { padding, tarEnd, tarHeader } from '../../../../tools/catalog/tar.ts';

const entry = (name: string, data: Buffer) => [tarHeader(name, data.length), data, padding(data.length)];

/** Trocea el archivo en pedazos irregulares, como llega de un File grande. */
const streamOf = (bytes: Buffer, size: number) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (let at = 0; at < bytes.length; at += size) controller.enqueue(new Uint8Array(bytes.subarray(at, at + size)));
      controller.close();
    },
  });

describe('paquete sin conexión', () => {
  const catalog = {
    version: 1,
    created: '2026-12-21T12:00:00.000Z',
    songs: [{ id: 'abc', title: 'Canción', artist: 'Grupo', year: 1984, genre: 'Pop', fame: 7, intro: 'audio/abc-intro.mp3', iconic: 'audio/abc-iconic.mp3', cover: 'covers/abc-cover.jpg' }],
  };
  const audio = Buffer.alloc(1300, 7);
  const tar = Buffer.concat([
    ...entry('catalogo.json', Buffer.from(JSON.stringify(catalog))),
    ...entry('audio/abc-intro.mp3', audio),
    ...entry('audio/abc-iconic.mp3', Buffer.alloc(0)),
    ...entry('covers/abc-cover.jpg', Buffer.from('jpg')),
    tarEnd(),
  ]);

  it('el lector de la web recupera lo que escribe el generador, venga como venga troceado', async () => {
    for (const size of [1, 97, 512, 4096, tar.length]) {
      const names: string[] = [];
      let first: Uint8Array | null = null;
      for await (const file of readTar(streamOf(tar, size))) {
        names.push(file.name);
        if (file.name === 'audio/abc-intro.mp3') first = file.data;
      }
      expect(names).toEqual(['catalogo.json', 'audio/abc-intro.mp3', 'audio/abc-iconic.mp3', 'covers/abc-cover.jpg']);
      expect(Buffer.from(first!).equals(audio)).toBe(true);
    }
  });

  it('detecta un paquete cortado', async () => {
    const cut = tar.subarray(0, 512 + 700);
    await expect(async () => {
      for await (const _ of readTar(streamOf(cut, 300))) void _;
    }).rejects.toThrow('incompleto');
  });

  it('valida el catálogo y da a las fundas su ruta pública', () => {
    const parsed = parseCatalog(JSON.stringify(catalog));
    expect(packSongs(parsed)).toEqual([{ id: 'abc', title: 'Canción', artist: 'Grupo', year: 1984, genre: 'Pop', fame: 7, cover: '/paquete/covers/abc-cover.jpg' }]);
    expect(() => parseCatalog('{"version":1,"songs":[{"id":"x","title":"t","artist":"a","year":1,"intro":"../../etc","iconic":"audio/x.mp3"}]}')).toThrow();
    expect(() => parseCatalog('{"songs":[]}')).toThrow('no es un paquete');
  });

  it('rechaza nombres que no caben en una cabecera', () => {
    expect(() => tarHeader('a'.repeat(101), 1)).toThrow();
  });
});
