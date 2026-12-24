import { useCallback, useEffect, useRef, useState } from 'react';
import type { GameClient } from '../contrato/cliente';
import type { Command, CommandEnvelope, CommandResult, GameError, GameView } from '../contrato/tipos';

/** `crypto.randomUUID` no existe al abrir la demo por IP desde un móvil. */
export function newId(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Entrega un comando y, si se corta la conexión, lo repite una vez con el mismo identificador. */
export async function deliver(client: GameClient, gameId: string, envelope: CommandEnvelope): Promise<CommandResult> {
  const attempt = () =>
    client
      .send(gameId, envelope)
      .catch((): CommandResult => ({ ok: false, error: { code: 'network', message: 'Se ha perdido la conexión.' }, game: null }));
  const first = await attempt();
  if (first.ok || first.error.code !== 'network') return first;
  await pause(500);
  return attempt();
}

export interface GameSession {
  game: GameView | null;
  /** La partida no existe o no se pudo recuperar. */
  missing: boolean;
  error: GameError | null;
  /** Hay una decisión de la mesa en camino. Los botones esperan. */
  busy: boolean;
  send: (command: Command) => Promise<boolean>;
  /** Reenvía el mismo comando que se quedó sin respuesta. */
  retry: (() => void) | null;
  clearError: () => void;
}

/**
 * Estado vigente de la partida y envío de comandos. Cada comando lleva su
 * identificador y la versión sobre la que se decidió, de modo que un reintento
 * tras perder la conexión nunca cobra dos veces.
 */
export function useGame(client: GameClient, gameId: string): GameSession {
  const [game, setGame] = useState<GameView | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<GameError | null>(null);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState<CommandEnvelope | null>(null);
  const current = useRef<GameView | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const deciding = useRef(false);

  const accept = useCallback((next: GameView | null) => {
    if (!next || (current.current && next.version < current.current.version)) return;
    current.current = next;
    setGame(next);
  }, []);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const found = await client.getGame(gameId);
      if (!alive) return;
      if (found) accept(found);
      // Al despertar el móvil puede no haber red todavía: la partida que ya se ve no se pierde.
      else if (!current.current) setMissing(true);
    };
    void refresh();
    // Si la partida avanzó en otra pestaña, al volver se ve al día.
    const onFocus = () => void refresh();
    const onVisible = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      alive = false;
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [client, gameId, accept]);

  // Con mandos, la partida también cambia desde otro dispositivo: se ve al momento.
  useEffect(() => client.watch?.((next) => next.id === gameId && accept(next)), [client, gameId, accept]);

  const run = useCallback(
    async (command: Command, reuse?: CommandEnvelope): Promise<boolean> => {
      const envelope = () =>
        reuse ?? { commandId: newId(), expectedVersion: current.current?.version ?? 0, command };
      let sent = envelope();
      let result = await deliver(client, gameId, sent);
      // Un aviso del reproductor no depende de la versión: se repite sobre la nueva.
      if (!result.ok && result.error.code === 'version_conflict' && command.type === 'ReportPlayback') {
        accept(result.game);
        sent = envelope();
        result = await deliver(client, gameId, sent);
      }
      accept(result.game);
      if (result.ok) {
        setError(null);
        setLost(null);
        return true;
      }
      setError(result.error);
      setLost(result.error.code === 'network' ? sent : null);
      return false;
    },
    [accept, client, gameId],
  );

  const send = useCallback(
    (command: Command, reuse?: CommandEnvelope): Promise<boolean> => {
      const isDecision = command.type !== 'ReportPlayback' && command.type !== 'ReportHintFailure';
      if (isDecision) {
        // Un doble toque no encola una segunda decisión.
        if (deciding.current) return Promise.resolve(false);
        deciding.current = true;
        setBusy(true);
      }
      const job = queue.current.then(() => run(command, reuse));
      queue.current = job.catch(() => undefined);
      return job.finally(() => {
        if (!isDecision) return;
        deciding.current = false;
        setBusy(false);
      });
    },
    [run],
  );

  return {
    game,
    missing,
    error,
    busy,
    send,
    retry: lost ? () => void send(lost.command, lost) : null,
    clearError: () => setError(null),
  };
}
