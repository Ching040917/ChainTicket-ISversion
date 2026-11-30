import type { Pool, PoolClient } from 'pg';

type Main = Pool | PoolClient;
export type Account = { id: string; email: string };

export function register(main: Main, email: string, password: string): Promise<Account>;
export function createSession(main: Main, accountId: string): Promise<string>;
export function login(main: Main, email: string, password: string): Promise<string>;
export function account(main: Main, token: string): Promise<Account | null>;
export function logout(main: Main, token: string | undefined): Promise<void>;
