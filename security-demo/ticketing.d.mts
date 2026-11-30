import type { Pool } from 'pg';

export class TicketingError extends Error {
  readonly status: number;
  constructor(status: number, message: string);
}
export type Show = {
  id: string; title: string; venue: string; startsAt: string;
  priceCents: number; remaining: number; capacity: number;
};
export type Ticket = Pick<Show, 'id' | 'title' | 'venue' | 'startsAt'> & { eventId: string; used: boolean };

export function listShows(main: Pool): Promise<Show[]>;
export function getShow(main: Pool, data: { eventId: string }): Promise<Show | null>;
export function createShow(main: Pool, actorId: string, data: Omit<Show, 'id' | 'remaining'>): Promise<string>;
export function buyTicket(main: Pool, actorId: string, data: { eventId: string }): Promise<string>;
export function cancelTicket(main: Pool, actorId: string, data: { ticketId: string }): Promise<void>;
export function getMyTickets(main: Pool, actorId: string): Promise<{ balanceCents: number; tickets: Ticket[] }>;
export function transferTicket(main: Pool, actorId: string, data: { ticketId: string; email: string }): Promise<void>;
export function issuePass(main: Pool, actorId: string, data: { ticketId: string }): Promise<string>;
export function admitTicket(main: Pool, actorId: string, data: { code: string }): Promise<void>;
