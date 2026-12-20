const sampleRate = 16_000;

/** Genera una melodía original breve para verificar la reproducción y los rangos HTTP. */
export function demoWave(index: number, iconic: boolean): Buffer {
  const count = sampleRate * 10;
  const bytes = Buffer.alloc(44 + count * 2);
  bytes.write('RIFF', 0);
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20);
  bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(sampleRate, 24);
  bytes.writeUInt32LE(sampleRate * 2, 28);
  bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36);
  bytes.writeUInt32LE(count * 2, 40);

  const notes = iconic ? [0, 7, 9, 7, 4, 9, 11, 12] : [0, 4, 7, 4, 2, 5, 9, 5];
  const noteLength = Math.floor(sampleRate * (0.25 + (index % 7) * 0.015));
  const root = 55 * 2 ** (index % 24 / 12);
  for (let i = 0; i < count; i++) {
    const position = i % noteLength;
    const note = notes[Math.floor(i / noteLength) % notes.length]!;
    const hz = root * 2 ** (note / 12);
    const angle = 2 * Math.PI * hz * position / sampleRate;
    const envelope = Math.min(1, position / 160, (noteLength - position) / 400, (count - i) / 400);
    const sample = (Math.sin(angle) + Math.sin(angle * 2) * 0.25) * envelope * 5_000;
    bytes.writeInt16LE(Math.round(sample), 44 + i * 2);
  }
  return bytes;
}
