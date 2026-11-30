import { createFileRoute, Link, redirect, useHydrated, useRouter } from "@tanstack/react-router";
import { QrCode, Ticket } from "lucide-react";
import QRCode from "qrcode";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { credits, ShowDetails, TicketLoadError } from "@/components/ticket-details";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getPlatformAccount } from "@/lib/platform-account";
import { cancelTicket, getMyTickets, issuePass, transferTicket, type Ticket as OwnedTicket } from "@/lib/ticketing";

export const Route = createFileRoute("/my-tickets")({
  preload: false,
  gcTime: 0,
  shouldReload: true,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "My tickets | ChainTicket" }] }),
  loader: {
    staleReloadMode: "blocking",
    handler: async () => {
      const account = await getPlatformAccount();
      if (!account) throw redirect({ to: "/login", search: { returnTo: "/my-tickets" }, replace: true });
      return { account, inventory: await getMyTickets() };
    },
  },
  component: MyTicketsPage,
  errorComponent: () => <TicketLoadError title="My tickets" />,
});

function MyTicketsPage() {
  const { account, inventory } = Route.useLoaderData();
  const [notice, setNotice] = useState("");
  return (
    <AppShell>
      <header className="mb-6 flex flex-wrap items-end justify-between gap-5 border-b border-border pb-6">
        <div>
          <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">My tickets</h1>
          <p className="mt-2 text-sm text-muted [overflow-wrap:anywhere]">Signed in as {account.email}</p>
        </div>
        <Card className="rounded-xl px-5 py-3">
          <p className="text-sm text-muted">Demo credit balance</p>
          <p className="font-mono text-xl font-semibold">{credits(inventory.balanceCents)}</p>
        </Card>
      </header>
      <p role="status" className={notice ? "mb-4 text-sm font-medium [overflow-wrap:anywhere]" : "sr-only"}>{notice}</p>
      <div className="mb-4 flex items-center justify-between gap-4">
        <p className="text-sm text-muted">{inventory.tickets.length} {inventory.tickets.length === 1 ? "ticket" : "tickets"}</p>
        <Button asChild variant="outline"><a href="/my-tickets">Refresh tickets</a></Button>
      </div>
      {inventory.tickets.length ? (
        <div className="grid gap-5">
          {inventory.tickets.map(ticket => (
            <TicketCard key={`${account.id}:${ticket.id}`} ticket={ticket} onNotice={setNotice} />
          ))}
        </div>
      ) : (
        <Card className="rounded-2xl border-dashed p-8 text-center sm:p-12">
          <Ticket aria-hidden="true" className="mx-auto mb-3 size-9 text-primary" />
          <h2 className="font-display text-2xl font-bold">No tickets yet</h2>
          <p className="mb-5 mt-2 text-sm text-muted">Choose a show and buy a ticket. Your ticket will appear here.</p>
          <Button asChild><Link to="/marketplace">Browse shows</Link></Button>
        </Card>
      )}
    </AppShell>
  );
}

function TicketCard({ ticket, onNotice }: { ticket: OwnedTicket; onNotice: (notice: string) => void }) {
  const hydrated = useHydrated();
  const router = useRouter();
  const [busy, setBusy] = useState<"pass" | "transfer" | "cancel" | null>(null);
  const [removed, setRemoved] = useState(false);
  const [pass, setPass] = useState<{ code: string; image?: string } | null>(null);
  const [error, setError] = useState("");
  const disabled = !hydrated || !!busy;

  async function showPass() {
    if (busy || removed || ticket.used) return;
    setBusy("pass");
    setPass(null);
    setError("");
    try {
      const code = await issuePass({ data: { ticketId: ticket.id } });
      setPass({ code });
      try {
        const image = await QRCode.toDataURL(code, { width: 256, margin: 4 });
        setPass({ code, image });
      } catch {
        setError("The QR image could not be displayed. Use the entry code instead.");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not issue an entry pass. Refresh your tickets and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function releaseTicket(action: "cancel" | "transfer", email = "") {
    if (busy || removed || ticket.used) return;
    if (action === "cancel" && !window.confirm(`Cancel your ticket for ${ticket.title}? The entry pass will stop working. The original buyer will receive a full refund in demo credits.`)) return;
    setBusy(action);
    setPass(null);
    setError("");
    try {
      if (action === "cancel") await cancelTicket({ data: { ticketId: ticket.id } });
      else await transferTicket({ data: { ticketId: ticket.id, email } });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the ticket. Refresh your tickets before trying again.");
      setBusy(null);
      return;
    }
    setRemoved(true);
    onNotice(action === "cancel" ? `Ticket for ${ticket.title} cancelled. Demo credits refunded to the original buyer.` : `Transferred the ticket for ${ticket.title} to ${email}.`);
    try {
      await router.invalidate();
    } catch {
      window.location.reload();
    }
  }

  if (removed) return null;
  return (
    <article aria-labelledby={`ticket-${ticket.id}`} className="min-w-0 space-y-5 rounded-2xl border border-border bg-bg-elevated p-5 sm:p-7">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-2">
          <h2 id={`ticket-${ticket.id}`} className="font-display text-2xl font-bold tracking-tight [overflow-wrap:anywhere]">
            <Link to="/events/$eventId" params={{ eventId: ticket.eventId }} className="hover:text-primary hover:underline">{ticket.title}</Link>
          </h2>
          <ShowDetails venue={ticket.venue} startsAt={ticket.startsAt} />
        </div>
        <Badge tone={ticket.used ? "mist" : "sage"}>{ticket.used ? "Used" : "Ready for entry"}</Badge>
      </div>
      {ticket.used ? <p className="text-sm text-muted">This ticket has been checked in.</p> : (
        <details className="border-t border-dashed border-border pt-2">
          <summary className="cursor-pointer py-3 text-sm font-semibold">Ticket options</summary>
          <div className="space-y-4 pt-2">
          <Button type="button" disabled={disabled} onClick={showPass}>
            <QrCode aria-hidden="true" className="size-4" />
            {busy === "pass" ? "Generating pass…" : pass ? "Generate new pass" : "Show entry pass"}
          </Button>
          {pass && (
            <div className="max-w-md space-y-3 rounded-xl border border-border bg-mist/25 p-4">
              <h3 className="font-semibold">Entry pass</h3>
              <p className="text-sm text-muted">Show this private pass at the gate. If it expires, generate a new one.</p>
              {pass.image && <img src={pass.image} alt={`Entry QR code for ${ticket.title}`} width="256" height="256" className="h-auto max-w-full rounded-md" />}
              <div><p className="text-sm font-medium">Entry code</p><code className="select-all break-all text-sm">{pass.code}</code></div>
            </div>
          )}
          <details className="rounded-xl border border-border px-4">
            <summary className="cursor-pointer py-3 text-sm font-semibold">Transfer ticket</summary>
            <form method="post" onSubmit={event => {
              event.preventDefault();
              void releaseTicket("transfer", String(new FormData(event.currentTarget).get("email")).trim());
            }} className="space-y-3 border-t border-border py-4">
              <p className="text-sm text-muted">This moves the ticket to another registered account and cancels your entry pass. Check the email before sending.</p>
              <div className="max-w-md space-y-1.5">
                <Label htmlFor={`recipient-${ticket.id}`}>Recipient email</Label>
                <Input id={`recipient-${ticket.id}`} name="email" type="email" autoComplete="off" autoCapitalize="none"
                  maxLength={254} required disabled={disabled} />
              </div>
              <Button variant="outline" type="submit" disabled={disabled}>{busy === "transfer" ? "Sending…" : "Send ticket"}</Button>
            </form>
          </details>
          <Button type="button" variant="outline" disabled={disabled} onClick={() => void releaseTicket("cancel")}>
            {busy === "cancel" ? "Cancelling…" : "Cancel ticket"}
          </Button>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </div>
        </details>
      )}
    </article>
  );
}
