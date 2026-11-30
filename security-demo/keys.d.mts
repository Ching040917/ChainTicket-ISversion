import type { Pool } from 'pg';

export function generate(main: Pool, shards: Pool[], ownerId: string): Promise<string>;
export function recover(main: Pool, shards: Pool[], ownerId: string, keyId: string): Promise<void>;
export function listKeys(main: Pool, ownerId: string): Promise<string[]>;
