import { createFileRoute, redirect, useHydrated, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { generatePlatformKey, getPlatformAccount, getPlatformKeys, recoverPlatformKey } from "@/lib/platform-account";

const login = { to: "/login", search: { returnTo: "/account/security" }, replace: true } as const;
const stores = ["A", "B", "C"] as const;
type Store = (typeof stores)[number];

export const Route = createFileRoute("/account/security")({
  preload: false,
  gcTime: 0,
  staleTime: 0,
  shouldReload: true,
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: () => ({ meta: [{ title: "Private key recovery demo | ChainTicket" }] }),
  loader: {
    staleReloadMode: "blocking",
    handler: async () => {
      const account = await getPlatformAccount();
      if (!account) throw redirect(login);
      return { account, keys: await getPlatformKeys() };
    },
  },
  component: SecurityPage,
  errorComponent: () => (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-4 py-4">
        <h1 className="font-display text-3xl font-bold">Private key recovery demo</h1>
        <p role="alert">Could not load the recovery demo. Please try again.</p>
        <Button onClick={() => window.location.reload()}>Try again</Button>
      </div>
    </AppShell>
  ),
});

function SecurityPage() {
  const { account, keys } = Route.useLoaderData();
  return (
    <AppShell>
      <div className="mx-auto max-w-2xl space-y-6 py-4">
        <header className="border-b border-border pb-5">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Private key recovery demo</h1>
          <p className="mt-2 break-words text-sm text-muted">Signed in as {account.email}</p>
        </header>
        <SecurityKeys key={account.id} accountId={account.id} initialKeys={keys} />
      </div>
    </AppShell>
  );
}

function SecurityKeys({ accountId, initialKeys }: { accountId: string; initialKeys: string[] }) {
  const router = useRouter();
  const [keys, setKeys] = useState(initialKeys);
  const [keyId, setKeyId] = useState(initialKeys[0] ?? "");
  const [shares, setShares] = useState<Store[]>(["A", "B"]);
  const [busy, setBusy] = useState<"generate" | "verify" | null>(null);
  const disabled = !useHydrated() || busy !== null;
  const [notice, setNotice] = useState<{ error?: boolean; text: string } | null>(null);

  async function run(action: "generate" | "verify") {
    if (busy) return;
    setBusy(action);
    setNotice(null);
    try {
      const current = await getPlatformAccount();
      if (!current) {
        window.location.replace(router.buildLocation(login).href);
        return;
      }
      if (current.id !== accountId) {
        window.location.reload();
        return;
      }
      if (action === "generate") {
        const id = await generatePlatformKey();
        setKeys(previous => [id, ...previous]);
        setKeyId(id);
        setNotice({ text: "Private key generated. Its three shares are stored separately." });
      } else {
        await recoverPlatformKey({ data: { keyId, shares } });
        setNotice({ text: `Recovery verified using the selected stores (${shares.join(", ")}). The private key was not displayed.` });
      }
    } catch (cause) {
      setNotice({ error: true, text: cause instanceof Error ? cause.message : `Could not ${action} the private key. Please try again.` });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Card className="space-y-4 rounded-2xl p-6 sm:p-8">
        <h2 className="font-display text-xl font-bold">Simulated private key</h2>
        <p className="text-sm text-muted">Any two of three shares can recover this secret. It is not a wallet key and is never used to buy a ticket.</p>
        <Button disabled={disabled} onClick={() => void run("generate")}>
          {busy === "generate" ? "Generating…" : "Generate private key"}
        </Button>
      </Card>
      <Card className="space-y-4 rounded-2xl p-6 sm:p-8">
        <h2 className="font-display text-xl font-bold">Verify recovery</h2>
        {keys.length === 0 ? <p className="text-sm text-muted">Generate a private key first, then choose two shares to verify recovery.</p> : (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="private-key-id">Private key ID</Label>
              <select id="private-key-id" value={keyId} disabled={disabled} onChange={event => {
                setKeyId(event.target.value);
                setNotice(null);
              }} className="h-11 w-full rounded-md border border-border bg-bg-elevated px-2 font-mono text-sm text-fg focus-visible:outline-2 focus-visible:outline-primary">
                {keys.map(id => <option key={id} value={id}>{id}</option>)}
              </select>
            </div>
            <fieldset disabled={disabled} className="space-y-2">
              <legend className="text-sm font-medium">Share stores</legend>
              <p className="text-sm text-muted">Choose which stores to use. One share alone cannot recover a key.</p>
              <div className="flex flex-wrap gap-2">
                {stores.map(store => (
                  <label key={store} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-border px-3 text-sm">
                    <input type="checkbox" className="size-4 accent-primary" checked={shares.includes(store)} onChange={event => {
                      const checked = event.target.checked;
                      setShares(previous => checked ? [...previous, store] : previous.filter(item => item !== store));
                      setNotice(null);
                    }} />
                    Store {store}
                  </label>
                ))}
              </div>
            </fieldset>
            <Button variant="outline" disabled={disabled || shares.length === 0} onClick={() => void run("verify")}>
              {busy === "verify" ? "Verifying…" : "Verify recovery"}
            </Button>
          </>
        )}
      </Card>
      {notice && <p role={notice.error ? "alert" : "status"} className={notice.error ? "text-sm text-danger" : "text-sm text-fg"}>{notice.text}</p>}
    </>
  );
}
