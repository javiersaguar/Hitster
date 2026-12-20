/** Ajustes del simulador. Se guardan aparte de la partida y solo existen en la demo. */
export type ClipFault = 'ninguno' | 'una-vez' | 'siempre';

export interface SimOptions {
  /** Semilla fija del reparto. Sin ella, cada partida es distinta. */
  seed: number | null;
  clipMs: number;
  latencyMs: number;
  /** Orden exacto del mazo, para ensayar un guion. */
  script: string[];
  /** Fallo que sufrirá el siguiente fragmento que se pida. */
  mainFault: ClipFault;
  hintFault: ClipFault;
  /** Respuestas que se perderán después de aplicar el comando. */
  dropResponses: number;
}

const KEY = 'microsurco.sim.opciones';

export const defaultOptions: SimOptions = {
  seed: null,
  clipMs: 10_000,
  latencyMs: 90,
  script: [],
  mainFault: 'ninguno',
  hintFault: 'ninguno',
  dropResponses: 0,
};

export function readOptions(): SimOptions {
  try {
    return { ...defaultOptions, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return defaultOptions;
  }
}

export function writeOptions(changes: Partial<SimOptions>): SimOptions {
  const next = { ...readOptions(), ...changes };
  localStorage.setItem(KEY, JSON.stringify(next));
  return next;
}
