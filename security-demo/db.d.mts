import type { Pool } from 'pg';

export type Store = 'MAIN' | 'SHARE_A' | 'SHARE_B' | 'SHARE_C';
export const stores: readonly Store[];
export function storeConnector(): (store: Store) => Pool;
export function connect(): Pool[];
