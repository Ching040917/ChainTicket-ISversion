import { createFileRoute, Link, Outlet, redirect, useHydrated, useNavigate, useRouterState } from '@tanstack/react-router';
import { useState, type FormEvent } from 'react';
import { AppShell } from '@/components/app-shell';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { getPlatformAccount } from '@/lib/platform-account';
import { createShow } from '@/lib/ticketing';

export const Route = createFileRoute('/organizer')({
  beforeLoad: async ({location}) => {
    if (!await getPlatformAccount()) throw redirect({to:'/login',search:{returnTo:location.href}});
  },
  headers: () => ({'Cache-Control':'private, no-store'}),
  component: Organizer,
});
function Organizer() {
  const path = useRouterState({select:s=>s.location.pathname});
  return path === '/organizer' || path === '/organizer/' ? <ShowForm/> : <Outlet/>;
}
function ShowForm() {
  const navigate = useNavigate();
  const hydrated = useHydrated();
  const [busy,setBusy] = useState(false), [error,setError] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const fields = new FormData(e.currentTarget);
    setBusy(true); setError('');
    try {
      const id = await createShow({data:{title:String(fields.get('title')).trim(),venue:String(fields.get('venue')).trim(),startsAt:new Date(String(fields.get('start'))).toISOString(),priceCents:Math.round(Number(fields.get('price'))*100),capacity:Number(fields.get('capacity'))}});
      await navigate({to:'/events/$eventId',params:{eventId:id}});
    } catch(err) { setBusy(false); setError(err instanceof Error ? err.message : 'Could not publish this show.'); }
  }
  return <AppShell><div className="mx-auto max-w-2xl space-y-5"><header><p className="font-mono text-xs text-muted">ORGANIZER DESK</p><h1 className="font-display text-3xl font-bold">Host a show</h1><p className="mt-2 text-muted">Publish tickets for demo credits. Only the account that creates the show can admit its attendees.</p></header>
    <Button asChild variant="outline"><Link to="/organizer/scan">Open admission gate</Link></Button>
    <Card className="p-6"><form className="grid gap-4" onSubmit={submit}>
      <label>Show title<Input name="title" required maxLength={160}/></label>
      <label>Venue<Input name="venue" required maxLength={160}/></label>
      <label>Starts at (local time)<Input name="start" type="datetime-local" required/></label>
      <div className="grid gap-4 sm:grid-cols-2"><label>Price in credits<Input name="price" type="number" min="0" max="10000" step="0.01" required defaultValue="10.00"/></label><label>Number of tickets<Input name="capacity" type="number" min="1" max="10000" step="1" required defaultValue="50"/></label></div>
      {error && <p role="alert" className="text-danger">{error}</p>}
      <Button className="justify-self-start" disabled={!hydrated || busy}>{busy ? 'Publishing…' : 'Publish show'}</Button>
    </form></Card></div></AppShell>;
}
