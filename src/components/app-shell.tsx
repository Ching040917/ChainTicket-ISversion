import { Link, useRouterState } from '@tanstack/react-router';
import { useEffect, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { getPlatformAccount, signOutPlatform } from '@/lib/platform-account';
import { safeAccountReturn } from '@/lib/account-return';

export function AppShell({children}: {children: ReactNode}) {
  const location = useRouterState({select: s => s.location});
  const [signedIn,setSignedIn] = useState(false);
  const [busy,setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void getPlatformAccount().then(user => { if (active) setSignedIn(Boolean(user)); }).catch(() => {});
    return () => { active = false; };
  }, []);
  async function signOut() {
    setBusy(true);
    try { await signOutPlatform(); window.location.replace('/marketplace'); }
    catch { setBusy(false); toast.error('Could not sign out. Please try again.'); }
  }
  return <div className="min-h-screen bg-bg text-fg">
    <header className="border-b border-border bg-bg-elevated"><div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 px-4 py-2">
      <Link to="/marketplace" className="mr-auto flex min-h-11 items-center gap-2 font-display text-xl font-bold"><span className="stub-mark" aria-hidden />ChainTicket</Link>
      <nav aria-label="Ticketing" className="order-last flex w-full gap-1 sm:order-none sm:w-auto">
        {([['/marketplace','Shows'],['/my-tickets','My tickets']] as const).map(([to,label]) => <Link key={to} to={to} className="rounded-md px-3 py-3 text-sm font-medium hover:bg-mist" activeProps={{className:'bg-mist text-primary'}}>{label}</Link>)}
      </nav>
      {signedIn ? <Button variant="ghost" size="sm" disabled={busy} onClick={signOut}>Sign out</Button> : location.pathname !== '/login' && <Button asChild size="sm"><Link to="/login" search={{returnTo:safeAccountReturn(location.href)}}>Sign in</Link></Button>}
    </div></header>
    <main className="mx-auto max-w-6xl px-4 py-8">{children}</main>
  </div>;
}
