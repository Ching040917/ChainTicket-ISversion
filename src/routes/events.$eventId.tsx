import { createFileRoute, Link, notFound, useHydrated, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, Ticket } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { credits, ShowDetails, TicketLoadError } from "@/components/ticket-details";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getPlatformAccount } from "@/lib/platform-account";
import { buyTicket, getMyTickets, getShow } from "@/lib/ticketing";

export const Route = createFileRoute("/events/$eventId")({
  preload: false,
  gcTime: 0,
  shouldReload: true,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  loader: {
    staleReloadMode: "blocking",
    handler: async ({ params: { eventId } }) => {
      const [show, account] = await Promise.all([getShow({ data: { eventId } }), getPlatformAccount()]);
      if (!show) throw notFound();
      const inventory = account ? await getMyTickets() : null;
      return {
        show, accountId: account?.id ?? null,
        balance: inventory?.balanceCents ?? null,
        owned: inventory?.tickets.some(ticket => ticket.eventId === eventId) ?? false,
      };
    },
  },
  head: ({ loaderData }) => ({ meta: [{ title: `${loaderData?.show.title ?? "Event details"} | ChainTicket` }] }),
  component: EventPage,
  errorComponent: () => <TicketLoadError title="Event details" />,
  notFoundComponent: () => (
    <AppShell>
      <Card className="space-y-4 rounded-2xl p-8">
        <h1 className="font-display text-3xl font-bold">Show not found</h1>
        <p>This event is not in the marketplace.</p>
        <Button asChild><Link to="/marketplace">Browse shows</Link></Button>
      </Card>
    </AppShell>
  ),
});

function EventPage() {
  const { show, accountId, balance, owned } = Route.useLoaderData();
  return (
    <AppShell>
      <Link to="/marketplace" className="mb-4 inline-flex min-h-11 items-center gap-2 text-sm text-muted hover:text-fg">
        <ArrowLeft aria-hidden="true" className="size-4" /> Back to marketplace
      </Link>
      <Card className="overflow-hidden rounded-2xl">
        <header className="space-y-4 bg-gradient-to-br from-bg-elevated to-mist/50 p-6 sm:p-10">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-primary">Event details</p>
          <h1 className="font-display text-4xl font-bold tracking-tight [overflow-wrap:anywhere] sm:text-5xl">{show.title}</h1>
          <ShowDetails venue={show.venue} startsAt={show.startsAt} />
        </header>
        <div className="grid gap-6 border-t border-dashed border-border p-6 sm:grid-cols-[1fr_auto] sm:p-10">
          <div className="space-y-2">
            <h2 className="flex items-center gap-2 font-display text-2xl font-bold"><Ticket aria-hidden="true" className="size-5 text-primary" /> General admission</h2>
            <p className="font-mono text-base font-semibold">{credits(show.priceCents)}</p>
            <p className="text-sm text-muted">{show.remaining} of {show.capacity} tickets remaining</p>
            <p className="max-w-md text-sm text-muted">One ticket per account for this event. Purchases use simulated credits, not real money.</p>
          </div>
          <div className="space-y-3 sm:max-w-xs">
            {balance !== null && <p className="text-sm text-muted">Your balance: <strong className="text-fg">{credits(balance)}</strong></p>}
            {owned ? (
              <>
                <p className="text-sm">You already have a ticket for this event.</p>
                <Button asChild><Link to="/my-tickets">View my tickets</Link></Button>
              </>
            ) : show.remaining <= 0 ? <p className="font-semibold">Sold out</p> : !accountId ? (
              <Button asChild><Link to="/login" search={{ returnTo: `/events/${show.id}` }}>Sign in to buy</Link></Button>
            ) : balance !== null && balance < show.priceCents ? (
              <p role="status" className="text-sm">Not enough demo credits to buy this ticket.</p>
            ) : <BuyButton key={`${accountId}:${show.id}`} accountId={accountId} eventId={show.id} />}
          </div>
        </div>
      </Card>
    </AppShell>
  );
}

function BuyButton({ accountId, eventId }: { accountId: string; eventId: string }) {
  const hydrated = useHydrated();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [purchased, setPurchased] = useState(false);

  async function buy() {
    if (busy || purchased) return;
    setBusy(true);
    setError("");
    try {
      const current = await getPlatformAccount();
      if (!current) {
        await navigate({ to: "/login", search: { returnTo: `/events/${eventId}` } });
      } else if (current.id !== accountId) {
        window.location.reload();
      } else {
        await buyTicket({ data: { eventId } });
        setPurchased(true);
        await navigate({ to: "/my-tickets" });
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not complete the request. Check My tickets before trying again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {purchased ? <Button asChild><Link to="/my-tickets">View my tickets</Link></Button> : (
        <Button type="button" disabled={!hydrated || busy} onClick={buy}>{busy ? "Buying…" : "Buy ticket"}</Button>
      )}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
    </>
  );
}
