import { currentPlayer } from './useReproductor';

export interface Track {
  id: string;
  url: () => Promise<string>;
}

const FADE_S = 0.7;

/** Baraja las canciones sin que la primera de una vuelta repita la última de la anterior. */
export function nextLap<T extends { id: string }>(tracks: readonly T[], last: string | null, random = Math.random): T[] {
  const lap = [...tracks];
  for (let i = lap.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [lap[i], lap[j]] = [lap[j]!, lap[i]!];
  }
  if (lap.length > 1 && lap[0]!.id === last) lap.push(lap.shift()!);
  return lap;
}

/**
 * Música de la solución y del final, y el tictac del contador. Va aparte del disco:
 * no gasta escuchas ni la manejan los mandos. Suena con Web Audio porque así el
 * bucle no tiene cortes, se puede fundir y Safari no pide un toque por canción.
 */
export class Music {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private playing: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Crece con cada petición, para descartar lo que llegue tarde. */
  private request = 0;

  /** El primer toque en la pantalla da permiso al sonido: luego la música la puede empezar un mando. */
  prepare(): void {
    document.addEventListener('click', () => this.ready(), { capture: true, once: true });
  }

  private ready(): AudioContext {
    if (this.context) return this.context;
    const context = new AudioContext();
    const master = context.createGain();
    const volume = () => void (master.gain.value = currentPlayer().getState().volume);
    volume();
    currentPlayer().subscribe(volume);
    master.connect(context.destination);
    // Al recargar, el navegador no deja sonar hasta el primer toque: entonces sigue sola.
    const wake = () => void (!document.hidden && context.state !== 'running' && context.resume().catch(() => undefined));
    for (const type of ['click', 'keydown']) document.addEventListener(type, wake, true);
    // Con la pestaña oculta calla, igual que el disco.
    document.addEventListener('visibilitychange', () => (document.hidden ? void context.suspend() : wake()));
    this.context = context;
    this.master = master;
    wake();
    return context;
  }

  /** Una canción en bucle, entera. */
  async loop(track: Track): Promise<void> {
    const request = this.stop();
    const buffer = await this.fetch(track);
    if (request === this.request && buffer) this.begin(buffer, true);
  }

  /** Un trozo de cada canción, en orden aleatorio y sin parar. `onTrack` dice cuál suena. */
  async medley(tracks: readonly Track[], seconds: number, onTrack: (id: string | null) => void): Promise<void> {
    const request = this.stop();
    let last: string | null = null;
    let failures = 0;
    let lap: Track[] = [];
    let upcoming: Promise<AudioBuffer | null> | null = null;
    while (request === this.request && tracks.length && failures < tracks.length) {
      if (!lap.length) lap = nextLap(tracks, last);
      const track = lap.shift()!;
      const buffer = await (upcoming ?? this.fetch(track));
      if (request !== this.request) return;
      // La siguiente se prepara mientras suena esta, para que no haya hueco.
      if (!lap.length) lap = nextLap(tracks, track.id);
      upcoming = this.fetch(lap[0]!);
      last = track.id;
      if (!buffer) {
        failures += 1;
        continue;
      }
      failures = 0;
      this.begin(buffer, tracks.length === 1);
      onTrack(track.id);
      if (tracks.length === 1) return;
      await this.pause(Math.min(seconds, buffer.duration) - FADE_S);
    }
    if (request === this.request) onTrack(null);
  }

  /** Se va con un fundido. Devuelve el número de la petición siguiente. */
  stop(): number {
    clearTimeout(this.timer);
    this.fade();
    return ++this.request;
  }

  /** Un golpe seco del contador. Los últimos suenan más agudos. */
  tick(urgent: boolean): void {
    const context = this.ready();
    if (context.state !== 'running') return;
    const at = context.currentTime;
    const osc = context.createOscillator();
    const gain = context.createGain();
    osc.type = 'square';
    osc.frequency.value = urgent ? 1_320 : 880;
    gain.gain.setValueAtTime(0.35, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.07);
    osc.connect(gain).connect(this.master!);
    osc.start(at);
    osc.stop(at + 0.08);
  }

  private pause(seconds: number): Promise<void> {
    return new Promise((done) => {
      this.timer = setTimeout(() => {
        if (!document.hidden) return done();
        document.addEventListener('visibilitychange', () => done(), { once: true });
      }, Math.max(0.5, seconds) * 1_000);
    });
  }

  private async fetch(track: Track): Promise<AudioBuffer | null> {
    try {
      const response = await fetch(await track.url());
      if (!response.ok) return null;
      return await this.ready().decodeAudioData(await response.arrayBuffer());
    } catch {
      return null;
    }
  }

  private begin(buffer: AudioBuffer, loop: boolean): void {
    this.fade();
    const context = this.ready();
    const at = context.currentTime;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    source.loop = loop;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(1, at + FADE_S);
    source.connect(gain).connect(this.master!);
    source.start(at);
    this.playing = { source, gain };
  }

  private fade(): void {
    if (!this.playing || !this.context) return;
    const { source, gain } = this.playing;
    const at = this.context.currentTime;
    gain.gain.cancelScheduledValues(at);
    gain.gain.setValueAtTime(gain.gain.value, at);
    gain.gain.linearRampToValueAtTime(0, at + FADE_S);
    source.stop(at + FADE_S);
    this.playing = null;
  }
}

export const music = new Music();
