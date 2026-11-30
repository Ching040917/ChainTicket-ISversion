import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import * as ticketing from "./ticketing.server";

export type { Show, Ticket } from "../../security-demo/ticketing.mjs";

const event = z.strictObject({ eventId: z.uuid() });
const ticket = z.strictObject({ ticketId: z.uuid() });
const label = z.string().trim().min(1).max(160);

export const listShows = createServerFn({ method: "GET" }).handler(() => ticketing.listShows());

export const getShow = createServerFn({ method: "GET" })
  .validator(event)
  .handler(({ data }) => ticketing.getShow(data));

export const createShow = createServerFn({ method: "POST" })
  .validator(z.strictObject({
    title: label,
    venue: label,
    startsAt: z.iso.datetime({ offset: true }).max(64).refine(value => Number.isFinite(Date.parse(value))),
    priceCents: z.int().min(0).max(1_000_000),
    capacity: z.int().min(1).max(10_000),
  }))
  .handler(({ data }) => ticketing.createShow(data));

export const buyTicket = createServerFn({ method: "POST" })
  .validator(event)
  .handler(({ data }) => ticketing.buyTicket(data));

export const cancelTicket = createServerFn({ method: "POST" })
  .validator(ticket)
  .handler(({ data }) => ticketing.cancelTicket(data));

export const getMyTickets = createServerFn({ method: "GET" }).handler(() => ticketing.getMyTickets());

export const transferTicket = createServerFn({ method: "POST" })
  .validator(ticket.extend({ email: z.string().trim().min(1).max(254) }))
  .handler(({ data }) => ticketing.transferTicket(data));

export const issuePass = createServerFn({ method: "POST" })
  .validator(ticket)
  .handler(({ data }) => ticketing.issuePass(data));

export const admitTicket = createServerFn({ method: "POST" })
  .validator(z.strictObject({ code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }))
  .handler(({ data }) => ticketing.admitTicket(data));
