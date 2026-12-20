import { useState } from 'react';
import type { SimulatedClient } from './cliente';
import { readOptions, writeOptions, type ClipFault, type SimOptions } from './opciones';

const faults: { value: ClipFault; label: string }[] = [
  { value: 'ninguno', label: 'Carga bien' },
  { value: 'una-vez', label: 'Falla una vez' },
  { value: 'siempre', label: 'Falla siempre' },
];

/** Controles para enseñar casos difíciles sin tocar código. Solo acompaña al simulador. */
export function PanelSimulador({ client }: { client: SimulatedClient }) {
  const [options, setOptions] = useState(readOptions);
  const [answer, setAnswer] = useState<string | null>(null);
  const change = (next: Partial<SimOptions>) => setOptions(writeOptions(next));

  return (
    <details className="simulador">
      <summary>Simulador</summary>
      <label>
        Siguiente fragmento principal
        <select value={options.mainFault} onChange={(e) => change({ mainFault: e.target.value as ClipFault })}>
          {faults.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </label>
      <label>
        Siguiente parte icónica
        <select value={options.hintFault} onChange={(e) => change({ hintFault: e.target.value as ClipFault })}>
          {faults.map((f) => <option key={f.value} value={f.value}>{f.label}</option>)}
        </select>
      </label>
      <label>
        Duración de los fragmentos en partidas nuevas
        <select value={options.clipMs} onChange={(e) => change({ clipMs: Number(e.target.value) })}>
          <option value={10_000}>10 segundos</option>
          <option value={2_000}>2 segundos, para ensayar rápido</option>
        </select>
      </label>
      <button
        type="button"
        className="boton"
        onClick={() => {
          const song = client.peek();
          setAnswer(song ? `${song.year}: ${song.title}, ${song.artist}` : 'No hay ninguna canción en juego.');
        }}
      >
        Ver la solución
      </button>
      {answer && <p role="status">{answer}</p>}
    </details>
  );
}
