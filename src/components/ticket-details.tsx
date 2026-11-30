import { useHydrated } from "@tanstack/react-router";
import { Calendar, MapPin } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";

export function credits(cents: number) {
  return `${(cents / 100).toFixed(2)} credits`;
}

const dateOptions = {
  year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
} as const;
const localDate = new Intl.DateTimeFormat("en-US", dateOptions);
const utcDate = new Intl.DateTimeFormat("en-US", { ...dateOptions, timeZone: "UTC" });

export function ShowDetails({ venue, startsAt }: { venue: string; startsAt: string }) {
  const hydrated = useHydrated();
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted">
      <div className="flex items-start gap-2">
        <Calendar aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <time dateTime={startsAt}>{(hydrated ? localDate : utcDate).format(new Date(startsAt))}</time>
      </div>
      <div className="flex min-w-0 items-start gap-2">
        <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <span className="break-words [overflow-wrap:anywhere]">{venue}</span>
      </div>
    </div>
  );
}

export function TicketLoadError({ title }: { title: string }) {
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-4 py-6">
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        <p role="alert">We couldn’t load this page. Please try again.</p>
        <Button asChild><a href="">Try again</a></Button>
      </div>
    </AppShell>
  );
}
