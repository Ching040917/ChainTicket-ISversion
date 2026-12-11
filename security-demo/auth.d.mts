import type { Pool, PoolClient } from 'pg';

type Main = Pool | PoolClient;
export type Account = { id: string; email: string };

export function register(main: Main, email: string, password: string): Promise<Account>;
export function authenticate(main: Pool, getShards: () => Pool[], mode: 'login' | 'register',
  credentials: { email: string; password: string }, oldToken: string | undefined): Promise<string>;
export function account(main: Main, token: string): Promise<Account | null>;
export function logout(main: Main, token: string | undefined): Promise<void>;
