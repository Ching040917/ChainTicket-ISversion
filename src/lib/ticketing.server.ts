import "@tanstack/react-start/server-only";
import type { Pool } from "pg";
import * as ledger from "../../security-demo/ticketing.mjs";
import { mainStore, request, requireAccount } from "./platform-account.server";

export const listShows = () => request(false, () => ledger.listShows(mainStore()));

export const getShow = (data: { eventId: string }) =>
  request(false, () => ledger.getShow(mainStore(), data));

function asAccount<T>(mutation: boolean, run: (main: Pool, actorId: string) => Promise<T>) {
  return request(mutation, async () => {
    const { id } = await requireAccount();
    return run(mainStore(), id);
  });
}

export const createShow = (data: Parameters<typeof ledger.createShow>[2]) =>
  asAccount(true, (main, id) => ledger.createShow(main, id, data));

export const buyTicket = (data: { eventId: string }) =>
  asAccount(true, (main, id) => ledger.buyTicket(main, id, data));

export const cancelTicket = (data: { ticketId: string }) =>
  asAccount(true, (main, id) => ledger.cancelTicket(main, id, data));

export const getMyTickets = () => asAccount(false, ledger.getMyTickets);

export const transferTicket = (data: { ticketId: string; email: string }) =>
  asAccount(true, (main, id) => ledger.transferTicket(main, id, data));

export const issuePass = (data: { ticketId: string }) =>
  asAccount(true, (main, id) => ledger.issuePass(main, id, data));

export const admitTicket = (data: { code: string }) =>
  asAccount(true, (main, id) => ledger.admitTicket(main, id, data));
