/**
 * Cabeceras TAR (ustar) mínimas para el paquete sin conexión. Solo archivos
 * normales de menos de 8 GB con nombres cortos: lo que lee apps/web/src/paquete/tar.ts.
 */
export const BLOCK = 512;

const field = (header: Buffer, value: string, start: number, length: number) => {
  header.write(value, start, Math.min(Buffer.byteLength(value), length), 'utf8');
};

const octal = (value: number, length: number) => value.toString(8).padStart(length - 1, '0');

export function tarHeader(name: string, size: number, mtime = 0): Buffer {
  if (Buffer.byteLength(name) > 100) throw new Error(`Nombre demasiado largo para el paquete: ${name}`);
  if (!Number.isSafeInteger(size) || size < 0 || size >= 8 ** 11) throw new Error(`Tamaño no válido: ${name}`);
  const header = Buffer.alloc(BLOCK);
  field(header, name, 0, 100);
  field(header, '0000644', 100, 8);
  field(header, '0000000', 108, 8);
  field(header, '0000000', 116, 8);
  field(header, octal(size, 12), 124, 12);
  field(header, octal(Math.floor(mtime / 1000), 12), 136, 12);
  field(header, '        ', 148, 8);
  field(header, '0', 156, 1);
  field(header, 'ustar', 257, 6);
  field(header, '00', 263, 2);
  let sum = 0;
  for (const byte of header) sum += byte;
  field(header, `${octal(sum, 7)}\0 `, 148, 8);
  return header;
}

/** Relleno hasta el siguiente bloque. */
export const padding = (size: number) => Buffer.alloc((BLOCK - (size % BLOCK)) % BLOCK);

/** Dos bloques vacíos cierran el archivo. */
export const tarEnd = () => Buffer.alloc(BLOCK * 2);
