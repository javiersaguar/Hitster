import { useState } from 'react';
import { useClient } from './Cliente';
import { Dialogo } from './Dialogo';

type Field = 'artist' | 'title';
const labels: Record<Field, string> = { artist: 'El artista era válido', title: 'El título era válido' };

/** Deja constancia de que el catálogo no recoge una respuesta buena. No toca el marcador. */
export function AvisoRespuesta({ gameId, roundId }: { gameId: string; roundId: string }) {
  const client = useClient();
  const [sent, setSent] = useState<Field[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const report = async (field: Field) => {
    setSending(true);
    setError(null);
    const result = await client.reportAnswer(gameId, { roundId, field });
    setSending(false);
    if (result.ok) setSent((fields) => [...fields, field]);
    else setError(result.error.message);
  };

  return (
    <Dialogo
      title="Avisar de una respuesta válida"
      trigger={
        <button type="button" className="boton-plano aviso-respuesta">
          Avisar de una respuesta válida
        </button>
      }
    >
      <p>Si lo que dijisteis vale y la solución no lo recoge, guardamos un aviso para revisar la canción. El marcador no cambia.</p>
      <div className="cartel-botones">
        {(['artist', 'title'] as const).map((field) => (
          <button key={field} type="button" className="boton" disabled={sending || sent.includes(field)} onClick={() => void report(field)}>
            {labels[field]}
          </button>
        ))}
      </div>
      <p role="status">{sent.length > 0 && 'Aviso guardado.'}</p>
      {error && (
        <p className="campo-error" role="alert">
          {error}
        </p>
      )}
    </Dialogo>
  );
}
