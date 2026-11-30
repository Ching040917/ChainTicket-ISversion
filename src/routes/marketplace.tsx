import { createFileRoute, Link, useHydrated } from "@tanstack/react-router";
import { ArrowRight, Search, Ticket } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { credits, ShowDetails, TicketLoadError } from "@/components/ticket-details";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { listShows } from "@/lib/ticketing";

export const Route = createFileRoute("/marketplace")({
  head: () => ({ meta: [{ title: "Marketplace | ChainTicket" }] }),
  loader: { staleReloadMode: "blocking", handler: () => listShows() },
  component: MarketplacePage,
  errorComponent: () => <TicketLoadError title="Marketplace" />,
});

function MarketplacePage() {
  const shows = Route.useLoaderData();
  const hydrated = useHydrated();
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const results = term
    ? shows.filter(show => show.title.toLowerCase().includes(term) || show.venue.toLowerCase().includes(term))
    : shows;

  return (
    <AppShell>
      <header className="mb-8 rounded-2xl border border-border bg-gradient-to-br from-bg-elevated to-mist/40 p-6 sm:p-10">
        <p className="mb-3 font-mono text-xs font-semibold uppercase tracking-widest text-primary">Marketplace</p>
        <h1 className="max-w-2xl font-display text-4xl font-bold tracking-tight sm:text-5xl">
          Shows worth <span className="font-normal italic text-primary">showing up for.</span>
        </h1>
        <p className="mt-3 max-w-xl text-muted">Browse events and reserve a ticket with demo credits. No real money is used.</p>
      </header>

      <div className="mb-5 max-w-xl space-y-2">
        <Label htmlFor="show-search">Search shows</Label>
        <div className="relative">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted" />
          <Input id="show-search" type="search" placeholder="Show name or venue" className="pl-10"
            value={query} disabled={!hydrated} onChange={event => setQuery(event.target.value)} />
        </div>
      </div>
      <p role="status" className="mb-3 text-sm text-muted">{results.length} {results.length === 1 ? "show" : "shows"}{term ? " found" : " listed"}</p>
      {results.length === 0 ? (
        <Card className="rounded-2xl border-dashed p-8 text-center sm:p-12">
          <Ticket aria-hidden="true" className="mx-auto mb-3 size-9 text-primary" />
          <h2 className="font-display text-2xl font-bold">{term ? "No matching shows" : "No shows listed yet"}</h2>
          <p className="mx-auto mb-5 mt-2 max-w-md text-sm text-muted">
            {term ? "Try a different show name or venue." : "Check back later for upcoming shows."}
          </p>
          {term && <Button variant="outline" onClick={() => setQuery("")}>Clear search</Button>}
        </Card>
      ) : (
        <ul className="grid gap-4">
          {results.map(show => (
            <li key={show.id}>
              <Link to="/events/$eventId" params={{ eventId: show.id }}
                className="group grid overflow-hidden rounded-xl border border-border bg-bg-elevated hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:grid-cols-[1fr_auto]">
                <div className="min-w-0 space-y-2 p-5 sm:p-6">
                  <h2 className="font-display text-2xl font-bold tracking-tight [overflow-wrap:anywhere] group-hover:text-primary">{show.title}</h2>
                  <ShowDetails venue={show.venue} startsAt={show.startsAt} />
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-dashed border-border bg-mist/25 px-5 py-3 sm:min-w-44 sm:border-l sm:border-t-0">
                  <div>
                    <p className="font-mono font-semibold">{credits(show.priceCents)}</p>
                    <p className="text-sm text-muted">{show.remaining > 0 ? `${show.remaining} left` : "Sold out"}</p>
                  </div>
                  <ArrowRight aria-hidden="true" className="size-5 shrink-0 text-primary" />
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppShell>
  );
}
