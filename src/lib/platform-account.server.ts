import "@tanstack/react-start/server-only";
import {
  getCookie, getRequest, getRequestIP, getRequestUrl, setCookie, setResponseHeader,
} from "@tanstack/react-start/server";
import { storeConnector } from "../../security-demo/db.mjs";
import * as auth from "../../security-demo/auth.mjs";
import * as keys from "../../security-demo/keys.mjs";
import { TicketingError } from "../../security-demo/ticketing.mjs";

const pool = storeConnector();
export const mainStore = () => pool("MAIN");
const cookieName = "ct_platform_session";
const shareLabels = ["A", "B", "C"] as const;
type Share = (typeof shareLabels)[number];

class RequestError extends Error {}

// Only these literal messages from the shared primitives may cross the RPC boundary.
const publicErrors = {
  "Enter a valid email address.": true,
  "Use at least 12 password characters and at most 1024 UTF-8 bytes.": true,
  "Unable to register this email address.": true,
  "Invalid email or password.": true,
  "Key not found.": true,
  "Could not save all three shares.": true,
  "Could not verify two matching shares.": true,
};

export async function request<T>(mutation: boolean, run: () => Promise<T>): Promise<T> {
  setResponseHeader("Cache-Control", "private, no-store");
  if (mutation) {
    const req = getRequest();
    if (req.method !== "POST" || req.headers.get("origin") !== getRequestUrl().origin) {
      throw new Error("Use ChainTicket to submit this request.");
    }
  }
  try {
    return await run();
  } catch (err) {
    if (err instanceof RequestError || err instanceof TicketingError ||
        (err instanceof Error && Object.hasOwn(publicErrors, err.message))) {
      throw new Error(err.message);
    }
    throw new Error("The account service is unavailable. Please try again later.");
  }
}

// Per-process fixed window: cap password hashing globally and per direct peer;
// never trust an arbitrary X-Forwarded-For to identify a client.
const attempts = new Map<string, number>();
let resetAt = 0;
function limit(bucket: string, max: number) {
  const now = Date.now();
  if (now >= resetAt) {
    attempts.clear();
    resetAt = now + 60_000;
  }
  const count = attempts.get(bucket) ?? 0;
  if (count >= max) throw new RequestError("Too many requests. Try again in one minute.");
  attempts.set(bucket, count + 1);
}

function sessionCookie(token: string) {
  setCookie(cookieName, token, {
    httpOnly: true, sameSite: "strict", secure: getRequestUrl().protocol === "https:",
    path: "/", maxAge: token ? 3600 : 0,
  });
}

async function currentAccount() {
  const token = getCookie(cookieName);
  if (!token) return null;
  return auth.account(pool("MAIN"), token);
}

export async function requireAccount() {
  const user = await currentAccount();
  if (!user) throw new RequestError("Sign in to continue.");
  return user;
}

export function getAccount() {
  return request(false, currentAccount);
}

export function authenticate(mode: "login" | "register", data: { email: string; password: string }) {
  return request(true, async () => {
    limit("auth", 30);
    const ip = getRequestIP();
    if (ip) limit(`auth:${ip}`, 10);
    const client = await pool("MAIN").connect();
    let discard = false;
    let token: string;
    try {
      // A failed registration or rotation leaves both the account and old session unchanged.
      await client.query("BEGIN");
      if (mode === "register") {
        const user = await auth.register(client, data.email, data.password);
        token = await auth.createSession(client, user.id);
      } else {
        token = await auth.login(client, data.email, data.password);
      }
      await auth.logout(client, getCookie(cookieName));
      await client.query("COMMIT");
    } catch (err) {
      try { await client.query("ROLLBACK"); } catch { discard = true; }
      throw err;
    } finally {
      client.release(discard);
    }
    sessionCookie(token);
  });
}

export function signOut() {
  return request(true, async () => {
    const token = getCookie(cookieName);
    if (token) {
      await auth.logout(pool("MAIN"), token);
    }
    sessionCookie("");
  });
}

export function list() {
  return request(false, async () => {
    const { id } = await requireAccount();
    limit(`list:${id}`, 60);
    return keys.listKeys(pool("MAIN"), id);
  });
}

function shard(label: Share) {
  return pool(`SHARE_${label}`);
}

export function generate() {
  return request(true, async () => {
    const { id } = await requireAccount();
    limit(`keys:${id}`, 12);
    return keys.generate(pool("MAIN"), shareLabels.map(shard), id);
  });
}

export function recover(data: { keyId: string; shares: Share[] }) {
  return request(true, async () => {
    const { id } = await requireAccount();
    limit(`keys:${id}`, 12);
    const selected = [...new Set(data.shares)];
    if (selected.length < 2) throw new RequestError("Select at least two different shares.");
    await keys.recover(pool("MAIN"), selected.map(shard), id, data.keyId);
  });
}
