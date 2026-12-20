import { createContext, useContext } from 'react';
import type { GameClient } from '../contrato/cliente';

const ClientContext = createContext<GameClient | null>(null);
export const ClientProvider = ClientContext.Provider;

export function useClient(): GameClient {
  const client = useContext(ClientContext);
  if (!client) throw new Error('Falta ClientProvider');
  return client;
}
