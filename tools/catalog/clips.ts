import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function durationMs(file: string): Promise<number> {
  const { stdout } = await run(process.env.HITSTER_FFPROBE ?? 'ffprobe', [
    '-v', 'error', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file,
  ]);
  const result = JSON.parse(stdout) as { streams?: { codec_type: string }[]; format?: { duration: string } };
  const seconds = Number(result.format?.duration);
  if (!result.streams?.some((stream) => stream.codec_type === 'audio') || !Number.isFinite(seconds)) {
    throw new Error('No se pudo verificar la duración de la pista.');
  }
  return Math.round(seconds * 1_000);
}

/** La mesa elige cuánto suena, hasta 30 s. Un corte más corto termina antes y la escucha cuenta igual. */
export const MAX_CLIP_MS = 30_000;
export const MIN_CLIP_MS = 10_000;

/** Largo del corte que cabe desde `offsetMs` hasta el final del archivo. */
export const clipLength = (fileMs: number, offsetMs: number) => Math.min(MAX_CLIP_MS, fileMs - offsetMs);

/** Fundido de entrada y de salida para que el corte no chasquee. */
export const FADE_MS = 10;

/** Filtros del corte: recorte, volumen igualado (EBU R128) y fundidos. */
export function clipFilters(offsetMs: number, lengthMs: number): string {
  const fade = FADE_MS / 1_000;
  return [
    `atrim=start=${offsetMs / 1_000}:duration=${lengthMs / 1_000}`,
    'asetpts=PTS-STARTPTS',
    'loudnorm=I=-16:TP=-1:LRA=11',
    `afade=t=in:d=${fade}`,
    `afade=t=out:st=${(lengthMs - FADE_MS) / 1_000}:d=${fade}`,
  ].join(',');
}

export async function renderClip(input: string, output: string, offsetMs: number, lengthMs = MAX_CLIP_MS): Promise<void> {
  await run(process.env.HITSTER_FFMPEG ?? 'ffmpeg', [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', input,
    '-map', '0:a:0', '-map_metadata', '-1', '-map_chapters', '-1',
    '-af', clipFilters(offsetMs, lengthMs),
    '-vn', '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '128k', output,
  ]);
  if (Math.abs(await durationMs(output) - lengthMs) > 100) {
    throw new Error(`El corte generado no dura ${lengthMs / 1_000} s dentro de la tolerancia de codificación.`);
  }
}

/** Lado de la funda cuadrada que se sirve a la mesa. */
export const COVER_SIZE = 320;

/** Recorta el centro de la imagen en cuadrado y la guarda como JPG ligero. */
export async function renderCover(input: string, output: string): Promise<void> {
  await run(process.env.HITSTER_FFMPEG ?? 'ffmpeg', [
    '-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', input,
    '-vf', `crop='min(iw,ih)':'min(iw,ih)',scale=${COVER_SIZE}:${COVER_SIZE}`,
    '-frames:v', '1', '-q:v', '4', output,
  ]);
}
