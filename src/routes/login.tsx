import { createFileRoute, useHydrated } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { AppShell } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { safeAccountReturn } from "@/lib/account-return";
import { registerPlatform, signInPlatform } from "@/lib/platform-account";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { returnTo?: string } =>
    search.returnTo === undefined ? {} : { returnTo: safeAccountReturn(search.returnTo) },
  head: () => ({ meta: [{ title: "Sign in | ChainTicket" }] }),
  component: LoginPage,
});

function LoginPage() {
  const { returnTo } = Route.useSearch();
  const [registering, setRegistering] = useState(false);
  const [busy, setBusy] = useState(false);
  const hydrated = useHydrated();
  const disabled = !hydrated || busy;
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setError("");
    setBusy(true);
    try {
      const authenticate = registering ? registerPlatform : signInPlatform;
      await authenticate({ data: { email: String(fields.get("email")).trim(), password: String(fields.get("password")) } });
      window.location.replace(safeAccountReturn(returnTo));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reach ChainTicket. Please try again.");
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto max-w-md py-4">
        <header className="mb-6">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
            {registering ? "Create an account" : "Sign in to ChainTicket"}
          </h1>
          <p className="mt-2 text-sm text-muted">
            Sign in with your email to buy a ticket and find it in My tickets.
          </p>
        </header>
        <Card className="space-y-5 rounded-2xl p-6 sm:p-8">
          <form method="post" onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Email address</Label>
              <Input id="email" name="email" type="email" autoComplete="username" autoCapitalize="none" maxLength={254} required disabled={disabled} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input key={String(registering)} id="password" name="password" type="password" required disabled={disabled}
                autoComplete={registering ? "new-password" : "current-password"}
                minLength={registering ? 12 : undefined} aria-describedby={registering ? "password-hint" : undefined} />
              {registering && <p id="password-hint" className="text-sm text-muted">Use a unique password of at least 12 characters.</p>}
            </div>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
            <Button type="submit" disabled={disabled} className="w-full">
              {registering ? (busy ? "Creating account…" : "Create account") : (busy ? "Signing in…" : "Sign in with email")}
            </Button>
          </form>
          <div className="flex flex-wrap items-center justify-center gap-x-1 text-sm">
            <span className="text-muted">{registering ? "Already have an account?" : "New to ChainTicket?"}</span>
            <Button type="button" variant="ghost" className="px-2 underline" disabled={disabled} onClick={() => {
              setRegistering(!registering);
              setError("");
            }}>{registering ? "Sign in" : "Create an account"}</Button>
          </div>
        </Card>
      </div>
    </AppShell>
  );
}
