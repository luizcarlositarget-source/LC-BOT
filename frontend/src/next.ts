import { api, Ticket } from './api';

/** Abre a próxima conversa por ordem de espera. Devolve null quando a fila acabou. */
export const takeNext = (exceptId?: number | null) => api<Ticket | null>('/tickets/next', { body: { exceptId: exceptId ?? null } });
