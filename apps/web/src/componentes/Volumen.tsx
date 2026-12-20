import { SpeakerHighIcon, SpeakerLowIcon, SpeakerXIcon } from '@phosphor-icons/react';
import type { CSSProperties } from 'react';
import { usePlayer } from '../audio/useReproductor';

export function Volumen() {
  const { player, state } = usePlayer();
  const Icon = state.volume === 0 ? SpeakerXIcon : state.volume < 0.5 ? SpeakerLowIcon : SpeakerHighIcon;
  return (
    <label className="volumen">
      <Icon aria-hidden />
      <span>Volumen</span>
      <input
        type="range"
        min="0"
        max="1"
        step="0.05"
        value={state.volume}
        style={{ '--nivel': `${state.volume * 100}%` } as CSSProperties}
        aria-valuetext={`${Math.round(state.volume * 100)} %`}
        onChange={(e) => player.setVolume(Number(e.target.value))}
      />
    </label>
  );
}
