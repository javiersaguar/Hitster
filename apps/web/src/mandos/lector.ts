/**
 * Lee el QR de la pantalla con la cámara, desde dentro de la app. Hace falta en el
 * iPhone: su cámara abre el código en Safari, nunca en la app instalada.
 */

const LINK = /#\/mando\/([a-z0-9]{8,40})$/;

export type Scan = { room: string } | { problem: string };

/** La sala de un QR del juego. Uno de otra web o de otra copia del juego no vale aquí. */
export function readLink(text: string, origin: string): Scan {
  const room = text.match(LINK)?.[1];
  if (!room || !URL.canParse(text)) return { problem: 'Ese código no es de HITSTER. Buscad el de la pantalla grande.' };
  const from = new URL(text);
  // Cada dirección tiene sus salas: desde otra no se encontraría.
  if (from.origin !== origin) return { problem: `Ese código es de ${from.host}. Abridlo con la cámara del móvil.` };
  return { room };
}

/** Lado de la imagen que se analiza. El segundo tamaño salva códigos que de cerca se resisten. */
const SIDES = [640, 420];

/** Prepara el lector y devuelve cómo mirar un fotograma. Solo se descarga al abrir la cámara. */
export async function createReader(): Promise<(video: HTMLVideoElement) => string | null> {
  const { default: jsQR } = await import('jsqr');
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  return (video) => {
    // El centro cuadrado, que es lo que se ve en el visor.
    const side = Math.min(video.videoWidth, video.videoHeight);
    if (!side) return null;
    for (const size of SIDES) {
      canvas.width = canvas.height = size;
      context.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2, side, side, 0, 0, size, size);
      const found = jsQR(context.getImageData(0, 0, size, size).data, size, size, { inversionAttempts: 'dontInvert' });
      if (found?.data) return found.data;
    }
    return null;
  };
}

/** Por qué no se abre la cámara, dicho para poder arreglarlo. */
export function cameraProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'La cámara está bloqueada. Dadle permiso en los ajustes del móvil y volved a intentarlo.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Este dispositivo no tiene cámara.';
  if (name === 'NotReadableError') return 'Otra aplicación está usando la cámara. Cerradla y volved a intentarlo.';
  return 'No se ha podido abrir la cámara.';
}
