/**
 * Un único elemento de audio para toda la partida. Guarda su propio estado y
 * avisa a quien se suscriba. No conoce las reglas: informa de que un clip
 * empieza, termina o falla, y la pantalla decide qué comando enviar.
 */
export type PlayerStatus = 'idle' | 'loading' | 'ready' | 'playing' | 'paused' | 'ended' | 'blocked' | 'error';

export interface PlayerState {
  ref: string | null;
  status: PlayerStatus;
  /** Segundo entero en curso. El avance fino va por `onFrame`. */
  second: number;
  /** Fallos seguidos del clip cargado. */
  failures: number;
  volume: number;
}

export interface ClipSource {
  ref: string;
  /** Pide la URL al cliente. Se vuelve a llamar en cada reintento. */
  url: () => Promise<string>;
  /** Segundo en el que se quedó una escucha a medias. */
  resume?: boolean;
  /** La escucha termina aquí aunque el archivo sea más largo. */
  limitMs?: number;
  onStarted: () => void;
  onCompleted: () => void;
  onFailed: (failures: number, reason: string) => void;
}

/** Sin sonido tras pulsar o con la descarga parada durante este tiempo, se da por fallo. */
const STALL_MS = 8_000;
const POSITION_KEY = 'microsurco.audio.posicion';
const VOLUME_KEY = 'microsurco.audio.volumen';

export class ClipPlayer {
  private audio = new Audio();
  private source: ClipSource | null = null;
  /** Crece con cada petición, para descartar la respuesta de una que ya no interesa. */
  private request = 0;
  /** El elemento ya tiene el archivo de la petición en curso. */
  private sourced = false;
  private wantsToPlay = false;
  /** Se ocultó la página y se anuló el sonido pedido, que podía estar a punto de empezar. */
  private hushed = false;
  private seeking = false;
  private stall: number | undefined;
  private frame = 0;
  private listeners = new Set<() => void>();
  private frameListeners = new Set<(seconds: number) => void>();
  private state: PlayerState;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private hooked = false;
  private gain: GainNode | null = null;
  /** Safari en iPhone ignora `audio.volume`. Allí manda la ganancia del grafo. */
  private ownVolume = true;

  constructor() {
    const saved = Number(localStorage.getItem(VOLUME_KEY) ?? 0.8);
    const volume = Number.isFinite(saved) ? Math.min(1, Math.max(0, saved)) : 0.8;
    this.state = { ref: null, status: 'idle', second: 0, failures: 0, volume };
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    this.audio.volume = 0.5;
    this.ownVolume = this.audio.volume === 0.5;
    this.audio.volume = volume;
    // Con la pestaña oculta no se oye el corte entero: se queda en pausa y no gasta nada.
    document.addEventListener('visibilitychange', () => document.hidden && this.hide());
    window.addEventListener('pagehide', () => this.hide());

    // Safari solo deja sonar si se toca esta pantalla, y con mandos el disco se pulsa desde un móvil.
    // Cargar durante un toque, aunque aún no haya canción, le da permiso para después.
    const unlock = () => {
      if (this.audio.getAttribute('src')) return;
      this.audio.load();
      for (const type of ['click', 'keydown']) document.removeEventListener(type, unlock, true);
    };
    for (const type of ['click', 'keydown']) document.addEventListener(type, unlock, true);

    // El sistema también puede pausar por su cuenta, al bloquear el móvil o quitar los cascos.
    this.audio.addEventListener('pause', () => {
      if (this.state.status === 'playing' && this.audio.paused && !this.audio.ended) this.rest();
    });
    this.audio.addEventListener('canplay', () => {
      if (this.state.status === 'loading' && !this.wantsToPlay) this.update({ status: 'ready' });
    });
    this.audio.addEventListener('playing', () => {
      if (!this.source) return;
      // Este aviso puede llegar tarde, con el sonido ya parado por ocultar la página.
      if (this.hushed && this.audio.paused) return;
      this.clearStall();
      const first = this.state.status !== 'playing';
      this.update({ status: 'playing', failures: 0 });
      this.tick();
      if (first) this.source.onStarted();
    });
    this.audio.addEventListener('waiting', () => this.watchStall());
    this.audio.addEventListener('ended', () => this.finish());
    // Con la pestaña delante manda `tick`. Este evento cubre los fotogramas que se salte.
    this.audio.addEventListener('timeupdate', () => this.checkLimit());
    this.audio.addEventListener('error', () => {
      if (this.source && this.audio.getAttribute('src')) this.fail(`media-${this.audio.error?.code ?? 0}`);
    });
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };
  getState = () => this.state;

  /** Avance continuo para el anillo, sin volver a pintar React en cada fotograma. */
  onFrame(listener: (seconds: number) => void) {
    this.frameListeners.add(listener);
    listener(this.audio.currentTime || 0);
    return () => void this.frameListeners.delete(listener);
  }

  /** Niveles del ecualizador. Si el analizador no está listo, deja las barras en reposo. */
  levels(target: Uint8Array<ArrayBuffer>) {
    if (!this.analyser || this.state.status !== 'playing') {
      target.fill(0);
      return;
    }
    this.analyser.getByteFrequencyData(target);
  }

  /** Deja un clip preparado. Repetir la misma referencia no hace nada. */
  load(source: ClipSource) {
    if (this.source?.ref === source.ref) {
      this.source = source;
      return;
    }
    this.stop();
    this.source = source;
    this.update({ ref: source.ref, failures: 0 });
    void this.fetch();
  }

  async play() {
    if (!this.source || this.state.status === 'playing') return;
    this.wantsToPlay = true;
    if (this.state.status === 'error') return this.fetch();
    if (this.state.status === 'ended') this.audio.currentTime = 0;
    // Con el archivo puesto se arranca ya, salvo si aún se está recuperando la posición.
    if ((this.state.status !== 'loading' || this.sourced) && !this.seeking) await this.start();
  }

  pause() {
    if (this.state.status !== 'playing') return;
    this.audio.pause();
    this.rest();
  }

  private rest() {
    this.wantsToPlay = false;
    this.clearStall();
    this.savePosition();
    this.update({ status: 'paused', second: Math.floor(this.audio.currentTime) });
  }

  private hide() {
    if (!this.source) return;
    this.pause();
    this.wantsToPlay = false;
    this.clearStall();
    if (this.state.status === 'loading' && !this.sourced) return;
    // También si ya se le había pedido sonar y aún no había empezado.
    this.hushed = !this.audio.ended;
    this.audio.pause();
    if (this.state.status === 'loading' && this.audio.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) this.update({ status: 'ready' });
  }

  /** Corta el sonido y suelta la descarga pendiente. */
  stop() {
    this.wantsToPlay = false;
    this.clearStall();
    this.request++;
    this.source = null;
    this.audio.pause();
    if (this.audio.getAttribute('src')) {
      this.audio.removeAttribute('src');
      this.audio.load();
    }
    this.emitFrame(0);
    this.update({ ref: null, status: 'idle', second: 0, failures: 0 });
  }

  setVolume(volume: number) {
    this.audio.volume = volume;
    if (this.gain && !this.ownVolume) this.gain.gain.value = volume;
    localStorage.setItem(VOLUME_KEY, String(volume));
    this.update({ volume });
  }

  private async fetch() {
    const source = this.source;
    if (!source) return;
    const request = ++this.request;
    this.sourced = false;
    this.update({ status: 'loading', second: 0 });
    this.emitFrame(0);
    // Si se carga y se suelta en el mismo instante, no llega a pedirse nada.
    await Promise.resolve();
    if (request !== this.request) return;
    try {
      const url = await source.url();
      if (request !== this.request) return;
      this.audio.src = url;
      this.audio.load();
      this.sourced = true;
      const saved = JSON.parse(sessionStorage.getItem(POSITION_KEY) ?? 'null') as { ref: string; at: number } | null;
      if (source.resume && saved?.ref === source.ref) {
        this.seeking = true;
        await this.seekWhenReady(saved.at, request);
        this.seeking = false;
        if (request !== this.request) return;
      }
      if (this.wantsToPlay) await this.start();
    } catch {
      if (request === this.request) this.fail('sin-respuesta');
    }
  }

  /** `currentTime` solo se sostiene cuando el archivo ya tiene duración. */
  private seekWhenReady(at: number, request: number) {
    const apply = () => {
      if (request !== this.request) return;
      this.audio.currentTime = at;
      this.emitFrame(at);
      this.update({ second: Math.floor(at) });
    };
    if (this.audio.readyState >= 1) {
      apply();
      return Promise.resolve();
    }
    return new Promise<void>((done) => {
      const onReady = () => {
        this.audio.removeEventListener('loadedmetadata', onReady);
        apply();
        done();
      };
      this.audio.addEventListener('loadedmetadata', onReady);
    });
  }

  /**
   * El elemento solo se enruta al analizador cuando el contexto ya está en marcha.
   * Si se conecta con el contexto suspendido, el disco deja de sonar.
   */
  private async prepareAnalyser() {
    try {
      this.context ??= new AudioContext();
      if (this.context.state !== 'running') {
        await Promise.race([this.context.resume(), new Promise((resolve) => window.setTimeout(resolve, this.hooked ? 1_000 : 250))]);
      }
      if (this.hooked || this.context.state !== 'running') return;
      const source = this.context.createMediaElementSource(this.audio);
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      this.gain = this.context.createGain();
      this.gain.gain.value = this.ownVolume ? 1 : this.state.volume;
      analyser.connect(this.gain);
      this.gain.connect(this.context.destination);
      this.analyser = analyser;
      this.hooked = true;
    } catch {
      // Si el grafo no se puede montar, el elemento sigue sonando por su cuenta.
    }
  }

  private async start() {
    this.watchStall();
    try {
      await this.prepareAnalyser();
      if (!this.wantsToPlay) return;
      if (this.hooked && this.context?.state !== 'running') {
        // Sonaría en silencio y gastaría la escucha. Mejor pedir otro toque.
        this.wantsToPlay = false;
        this.clearStall();
        this.update({ status: 'blocked' });
        return;
      }
      this.hushed = false;
      await this.audio.play();
    } catch (error) {
      const name = error instanceof DOMException ? error.name : '';
      if (name !== 'NotAllowedError') return; // El evento `error` ya cuenta los fallos del archivo.
      this.wantsToPlay = false;
      this.clearStall();
      this.update({ status: 'blocked' });
    }
  }

  /**
   * Solo corta si el archivo es más largo que los segundos elegidos. Si no, manda el final
   * del propio archivo: Safari ordena distinto sus avisos cuando se corta justo al acabar.
   */
  private limit() {
    const ms = this.source?.limitMs;
    const duration = this.audio.duration;
    if (!ms || !Number.isFinite(duration) || ms / 1_000 >= duration - 0.05) return Infinity;
    return ms / 1_000;
  }

  private checkLimit() {
    if (this.state.status === 'playing' && this.audio.currentTime >= this.limit()) this.finish();
  }

  /** Fin del corte: el del archivo o el de los segundos elegidos, lo que llegue antes. */
  private finish() {
    if (this.state.status === 'ended') return;
    this.wantsToPlay = false;
    this.clearStall();
    sessionStorage.removeItem(POSITION_KEY);
    const end = Math.min(this.limit(), this.audio.duration || Infinity);
    // Primero el estado: así la pausa que sigue no se toma por una pausa del sistema.
    this.update({ status: 'ended', second: Math.round(end) });
    if (!this.audio.paused) this.audio.pause();
    this.emitFrame(end);
    this.source?.onCompleted();
  }

  private fail(reason: string) {
    this.wantsToPlay = false;
    this.clearStall();
    this.audio.pause();
    const failures = this.state.failures + 1;
    this.update({ status: 'error', failures });
    this.source?.onFailed(failures, reason);
  }

  private watchStall() {
    this.clearStall();
    this.stall = window.setTimeout(() => this.fail('sin-sonido'), STALL_MS);
  }
  private clearStall() {
    window.clearTimeout(this.stall);
  }

  private tick = () => {
    cancelAnimationFrame(this.frame);
    if (this.state.status !== 'playing') return;
    const at = this.audio.currentTime;
    if (at >= this.limit()) return this.finish();
    this.emitFrame(at);
    if (Math.floor(at) !== this.state.second) {
      this.update({ second: Math.floor(at) });
      this.savePosition();
    }
    this.frame = requestAnimationFrame(this.tick);
  };
  private savePosition() {
    if (this.source) sessionStorage.setItem(POSITION_KEY, JSON.stringify({ ref: this.source.ref, at: this.audio.currentTime }));
  }
  private emitFrame(seconds: number) {
    for (const listener of this.frameListeners) listener(seconds);
  }
  private update(changes: Partial<PlayerState>) {
    this.state = { ...this.state, ...changes };
    for (const listener of this.listeners) listener();
  }
}
