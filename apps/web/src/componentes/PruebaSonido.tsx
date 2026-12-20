import { SpeakerHighIcon } from '@phosphor-icons/react';
import { useEffect, useRef, useState } from 'react';
import { usePlayer } from '../audio/useReproductor';
import { useClient } from './Cliente';

/** Suena un acorde propio por el mismo altavoz y al mismo volumen que la partida. */
export function PruebaSonido() {
  const client = useClient();
  const { state } = usePlayer();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [status, setStatus] = useState<'lista' | 'sonando' | 'hecha' | 'fallo'>('lista');

  useEffect(() => () => audio.current?.pause(), []);
  useEffect(() => {
    if (audio.current) audio.current.volume = state.volume;
  }, [state.volume]);

  const test = async () => {
    try {
      audio.current ??= new Audio(await client.soundCheckUrl());
      audio.current.volume = state.volume;
      audio.current.currentTime = 0;
      audio.current.onended = () => setStatus('hecha');
      await audio.current.play();
      setStatus('sonando');
    } catch {
      audio.current = null;
      setStatus('fallo');
    }
  };

  return (
    <div className="prueba">
      <button type="button" className="boton" onClick={() => void test()}>
        <SpeakerHighIcon aria-hidden /> Probar sonido
      </button>
      <p role="status">
        {status === 'sonando' && 'Deberíais oír un acorde.'}
        {status === 'hecha' && 'Si no lo habéis oído, subid el volumen del altavoz.'}
        {status === 'fallo' && 'El navegador no ha podido reproducirlo. Probad otra vez.'}
      </p>
    </div>
  );
}
