/**
 * Audio propio de prueba. Compone y sintetiza en el navegador, a partir de una
 * semilla, los dos cortes de cada canción inventada. El estilo sigue la década
 * para que en la demo también se pueda deducir el año de oído.
 */
import type { AudioMode } from '../contrato/tipos';
import { createRandom, hash } from './azar';
import type { DemoSong } from './catalogo';

const RATE = 32_000;

interface Style {
  bpm: [number, number];
  /** Grados de la escala sobre los que se construye cada compás. */
  progressions: number[][];
  minor: boolean;
  chord: 'triplets' | 'strum' | 'pad' | 'stabs' | 'pump' | 'arpeggio';
  chordWave: OscillatorType;
  bass: 'walking' | 'root' | 'octaves' | 'sub';
  bassWave: OscillatorType;
  lead: OscillatorType;
  /** Patrones de 16 pasos: bombo, caja y charles. */
  kick: string;
  snare: string;
  hat: string;
  snareTone: 'brush' | 'snare' | 'gated' | 'clap';
  /** Corte del filtro general: las grabaciones antiguas suenan más cerradas. */
  cutoff: number;
  crackle: number;
}

const styles: Record<number, Style> = {
  1950: {
    bpm: [96, 112], progressions: [[0, 5, 3, 4]], minor: false, chord: 'triplets', chordWave: 'triangle',
    bass: 'walking', bassWave: 'triangle', lead: 'sine',
    kick: 'x.......x.......', snare: '....x.......x...', hat: 'x..xx..xx..xx..x', snareTone: 'brush', cutoff: 3200, crackle: 0.02,
  },
  1960: {
    bpm: [124, 142], progressions: [[0, 3, 4, 3], [0, 5, 3, 4]], minor: false, chord: 'strum', chordWave: 'sawtooth',
    bass: 'walking', bassWave: 'triangle', lead: 'square',
    kick: 'x.....x.x.......', snare: '....x..x....x...', hat: 'x.x.x.x.x.x.x.x.', snareTone: 'snare', cutoff: 4500, crackle: 0.012,
  },
  1970: {
    bpm: [112, 122], progressions: [[0, 3, 6, 2], [0, 5, 6, 4]], minor: true, chord: 'stabs', chordWave: 'sawtooth',
    bass: 'octaves', bassWave: 'sawtooth', lead: 'triangle',
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', snareTone: 'clap', cutoff: 7000, crackle: 0.006,
  },
  1980: {
    bpm: [108, 126], progressions: [[0, 5, 2, 6], [0, 6, 5, 6]], minor: true, chord: 'arpeggio', chordWave: 'sawtooth',
    bass: 'octaves', bassWave: 'square', lead: 'sawtooth',
    kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', snareTone: 'gated', cutoff: 10_000, crackle: 0,
  },
  1990: {
    bpm: [92, 108], progressions: [[0, 4, 5, 3], [0, 3, 0, 4]], minor: false, chord: 'strum', chordWave: 'square',
    bass: 'root', bassWave: 'sawtooth', lead: 'square',
    kick: 'x..x......x.....', snare: '....x..x.x..x...', hat: 'x.x.x.x.x.x.x.x.', snareTone: 'snare', cutoff: 12_000, crackle: 0,
  },
  2000: {
    bpm: [98, 112], progressions: [[0, 5, 3, 6], [0, 0, 5, 6]], minor: true, chord: 'stabs', chordWave: 'square',
    bass: 'sub', bassWave: 'square', lead: 'sawtooth',
    kick: 'x..x..x...x.....', snare: '....x.......x..x', hat: '..x...x...x...x.', snareTone: 'clap', cutoff: 14_000, crackle: 0,
  },
  2010: {
    bpm: [122, 130], progressions: [[5, 3, 0, 4]], minor: false, chord: 'pump', chordWave: 'sawtooth',
    bass: 'root', bassWave: 'sawtooth', lead: 'sawtooth',
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.', snareTone: 'clap', cutoff: 15_000, crackle: 0,
  },
  2020: {
    bpm: [136, 150], progressions: [[0, 5, 3, 4], [0, 2, 5, 4]], minor: true, chord: 'pad', chordWave: 'triangle',
    bass: 'sub', bassWave: 'sine', lead: 'sine',
    kick: 'x.........x.....', snare: '........x.......', hat: 'x.x.x.xxx.x.xxxx', snareTone: 'clap', cutoff: 15_000, crackle: 0,
  },
};

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const toHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function encodeWav(samples: Float32Array): Blob {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => [...value].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
  return new Blob([view], { type: 'audio/wav' });
}

/** Deja el pico en 0,8 y funde los extremos para que no haya chasquidos. */
function master(buffer: AudioBuffer): Float32Array {
  const data = buffer.getChannelData(0);
  let peak = 0.0001;
  for (const s of data) peak = Math.max(peak, Math.abs(s));
  const gain = 0.8 / peak;
  const fade = Math.min(RATE * 0.03, data.length / 4);
  return data.map((s, i) => s * gain * Math.min(1, i / fade, (data.length - 1 - i) / fade));
}

export async function renderClip(song: Pick<DemoSong, 'id' | 'year'>, kind: AudioMode, durationMs: number): Promise<Blob> {
  const seconds = durationMs / 1000;
  const context = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  const random = createRandom(hash(song.id));
  const pick = <T>(items: readonly T[]) => items[Math.floor(random() * items.length)]!;
  const style = styles[Math.floor(song.year / 10) * 10]!;

  const bpm = style.bpm[0] + random() * (style.bpm[1] - style.bpm[0]);
  const step = 60 / bpm / 4;
  const root = 45 + Math.floor(random() * 8);
  const scale = style.minor ? MINOR : MAJOR;
  const progression = pick(style.progressions);
  const degree = (d: number) => scale[((d % 7) + 7) % 7]! + 12 * Math.floor(d / 7);
  // La melodía se decide una vez y es la misma en los dos cortes.
  const hook = Array.from({ length: 16 }, (_, i) => (i % 4 === 0 || random() > 0.52 ? Math.floor(random() * 8) : null));

  const output = context.createBiquadFilter();
  output.type = 'lowpass';
  output.frequency.value = style.cutoff;
  output.connect(context.destination);

  const tone = (wave: OscillatorType, midi: number, at: number, length: number, level: number, cutoff = 6000) => {
    if (at >= seconds) return;
    const osc = context.createOscillator();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    osc.type = wave;
    osc.frequency.value = toHz(midi);
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(level, at + Math.min(0.012, length / 4));
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
    osc.connect(filter).connect(envelope).connect(output);
    osc.start(at);
    osc.stop(at + length + 0.02);
  };

  const noise = context.createBuffer(1, RATE, RATE);
  noise.getChannelData(0).forEach((_, i, data) => (data[i] = random() * 2 - 1));
  const hit = (at: number, length: number, level: number, type: BiquadFilterType, frequency: number) => {
    if (at >= seconds) return;
    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = noise;
    filter.type = type;
    filter.frequency.value = frequency;
    envelope.gain.setValueAtTime(level, at);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + length);
    source.connect(filter).connect(envelope).connect(output);
    source.start(at, 0, length + 0.02);
  };
  const kick = (at: number) => {
    if (at >= seconds) return;
    const osc = context.createOscillator();
    const envelope = context.createGain();
    osc.frequency.setValueAtTime(130, at);
    osc.frequency.exponentialRampToValueAtTime(45, at + 0.09);
    envelope.gain.setValueAtTime(0.55, at);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
    osc.connect(envelope).connect(output);
    osc.start(at);
    osc.stop(at + 0.25);
  };
  const snare = (at: number) => {
    if (style.snareTone === 'brush') hit(at, 0.09, 0.12, 'bandpass', 3000);
    if (style.snareTone === 'snare') hit(at, 0.14, 0.3, 'highpass', 1500);
    if (style.snareTone === 'gated') hit(at, 0.26, 0.4, 'bandpass', 1700);
    if (style.snareTone === 'clap') hit(at, 0.11, 0.32, 'bandpass', 2100);
  };

  // La introducción arranca en silencio y entra por capas. El corte icónico va completo.
  const iconic = kind === 'iconic';
  const start = iconic ? 0 : 0.25 + random() * 0.5;
  const steps = Math.ceil((seconds - start) / step);

  for (let s = 0; s < steps; s++) {
    const at = start + s * step;
    const bar = Math.floor(s / 16);
    const i = s % 16;
    const layer = iconic ? 9 : bar;
    const chordRoot = progression[bar % progression.length]!;
    const chord = [0, 2, 4].map((d) => root + 12 + degree(chordRoot + d));
    const voice = (length: number, level: number) =>
      chord.forEach((note) => tone(style.chordWave, note, at, length, level, 2600));

    if (style.chord === 'triplets' && i % 4 === 0) {
      for (let t = 0; t < 3; t++) chord.forEach((n) => tone('triangle', n + 12, at + (t * step * 4) / 3, step * 1.2, 0.07));
    }
    if (style.chord === 'strum' && [0, 4, 6, 10, 12, 14].includes(i)) voice(step * 1.8, 0.05);
    if (style.chord === 'stabs' && [0, 3, 6, 10].includes(i)) voice(step * 0.9, 0.06);
    if (style.chord === 'pad' && i === 0) voice(step * 16, 0.08);
    if (style.chord === 'pump' && i % 4 === 2) voice(step * 1.9, 0.08);
    if (style.chord === 'arpeggio') tone('sawtooth', chord[s % 3]! + (i % 8 > 3 ? 12 : 0), at, step * 0.9, 0.07, 3000);

    if (layer >= 1) {
      const bass = root - 12 + degree(chordRoot);
      if (style.bass === 'walking' && i % 4 === 0) {
        tone(style.bassWave, root - 12 + degree(chordRoot + [0, 2, 4, 5][i / 4]!), at, step * 3.6, 0.22, 900);
      }
      if (style.bass === 'root' && i % 2 === 0) tone(style.bassWave, bass, at, step * 1.7, 0.16, 700);
      if (style.bass === 'octaves' && i % 2 === 0) tone(style.bassWave, bass + (i % 4 ? 12 : 0), at, step * 1.5, 0.14, 1000);
      if (style.bass === 'sub' && style.kick[i] === 'x') tone(style.bassWave, bass, at, step * 4, 0.24, 320);
      if (style.hat[i] === 'x') hit(at, 0.035, 0.07, 'highpass', 7500);
      if (style.kick[i] === 'x') kick(at);
    }
    if (layer >= 2 && style.snare[i] === 'x') snare(at);
    if (iconic && hook[i] !== null) {
      const note = root + 24 + degree(hook[i]! + (bar % 2 ? 1 : 0));
      tone(style.lead, note, at, step * 2.2, 0.15, 5200);
      if (style.lead === 'sawtooth') tone('sawtooth', note + 0.08, at, step * 2.2, 0.09, 4200);
    }
  }
  for (let c = 0; style.crackle > 0 && c < seconds * 14; c++) {
    hit(random() * seconds, 0.006, style.crackle * 4, 'highpass', 2500);
  }

  return encodeWav(master(await context.startRendering()));
}

/** Acorde corto y reconocible para la prueba de sonido. */
export async function renderSoundCheck(): Promise<Blob> {
  const context = new OfflineAudioContext(1, RATE * 2, RATE);
  [60, 64, 67, 72].forEach((midi, i) => {
    const osc = context.createOscillator();
    const envelope = context.createGain();
    const at = i * 0.22;
    osc.type = 'triangle';
    osc.frequency.value = toHz(midi);
    envelope.gain.setValueAtTime(0.0001, at);
    envelope.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
    envelope.gain.exponentialRampToValueAtTime(0.0001, at + 1.1);
    osc.connect(envelope).connect(context.destination);
    osc.start(at);
    osc.stop(at + 1.2);
  });
  return encodeWav(master(await context.startRendering()));
}
