import { useCallback, useEffect, useRef, useState } from 'react';
import type { Aim, GameClient } from '../contrato/cliente';
import type { GapRef } from '../contrato/tipos';

/** Al arrastrar se cuenta como mucho cada tanto: basta para seguirlo con la vista. */
const TELL_MS = 60;

interface Spot {
  placing: boolean;
  gap: GapRef | null;
  /** Hueco bajo la carta mientras se arrastra en este dispositivo. */
  over: GapRef | null;
  /** Se está arrastrando en otro dispositivo. */
  held: boolean;
  remote: boolean;
}

const EMPTY: Spot = { placing: false, gap: null, over: null, held: false, remote: false };

export interface Placing extends Spot {
  /** null la devuelve al principio. */
  choose: (gap: GapRef | null) => void;
  hover: (gap: GapRef | null) => void;
  /** Estuvo puesta y ha vuelto al principio. */
  returned: boolean;
  start: () => void;
  stop: () => void;
}

/**
 * Dónde va la carta que coloca un equipo, antes de confirmar. Es la misma en la
 * pantalla grande y en todos los móviles: se ve moverse en todos y manda el último
 * que la toca. Sin mandos es un estado normal de esta pantalla.
 */
export function useColocacion(client: GameClient, roundId: string, teamId: string | null): Placing {
  const key = `${roundId}/${teamId}`;
  const from = (aim: Aim | null | undefined): Spot | null =>
    aim && aim.roundId === roundId && aim.teamId === teamId
      ? { placing: aim.placing, gap: aim.gap, over: null, held: aim.held, remote: true }
      : null;
  const [state, setState] = useState(() => ({ key, spot: from(client.aimed?.()) ?? EMPTY }));
  // Otra ronda u otro rival: se empieza de cero, o por donde ya vaya en otro dispositivo.
  const current = state.key === key ? state : { key, spot: from(client.aimed?.()) ?? EMPTY };
  if (current !== state) setState(current);

  const latest = useRef(current.spot);
  latest.current = current.spot;
  const placedFor = useRef('');
  if (current.spot.gap) placedFor.current = key;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const told = useRef('');

  useEffect(
    () =>
      client.onAim?.((aim) => {
        const spot = from(aim);
        if (!spot) return;
        told.current = '';
        setState({ key, spot });
      }),
    [client, key],
  );
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      timer.current = undefined;
    },
    [key],
  );

  const change = useCallback(
    (changes: Partial<Spot>) => {
      const spot = { ...latest.current, placing: true, held: false, remote: false, ...changes };
      latest.current = spot;
      setState({ key, spot });
      if (!client.aim || !teamId || timer.current) return;
      timer.current = setTimeout(() => {
        timer.current = undefined;
        const { placing, gap, over } = latest.current;
        const aim: Aim = { roundId, teamId, placing, gap: over ?? gap, held: !!over };
        const text = JSON.stringify(aim);
        if (text === told.current) return;
        told.current = text;
        client.aim?.(aim);
      }, TELL_MS);
    },
    [client, key, roundId, teamId],
  );

  return {
    ...current.spot,
    returned: placedFor.current === key && !current.spot.gap,
    choose: useCallback((gap) => change({ gap, over: null }), [change]),
    hover: useCallback((over) => change({ over }), [change]),
    start: useCallback(() => change({ gap: null, over: null }), [change]),
    stop: useCallback(() => change({ placing: false, gap: null, over: null }), [change]),
  };
}
