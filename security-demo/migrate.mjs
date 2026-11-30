import { readFile } from 'node:fs/promises';
import { connect, stores } from './db.mjs';

const pools = connect();
try {
  const [mainSchema, shareSchema] = await Promise.all([['auth', 'keys', 'ticketing'], ['share']].map(
    names => Promise.all(names.map(name => readFile(new URL(`${name}.sql`, import.meta.url), 'utf8'))),
  ));
  for (const [i, pool] of pools.entries()) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('CREATE TABLE IF NOT EXISTS demo_store_identity (singleton boolean PRIMARY KEY CHECK(singleton), name text NOT NULL)');
      await client.query('INSERT INTO demo_store_identity VALUES(true,$1) ON CONFLICT DO NOTHING', [stores[i]]);
      const { rows } = await client.query('SELECT name FROM demo_store_identity');
      if (rows[0]?.name !== stores[i]) throw new Error('Wrong database assignment');
      for (const ddl of i === 0 ? mainSchema : shareSchema) await client.query(ddl);
      await client.query('COMMIT');
      console.log(`${stores[i]}: schema ready`);
    } catch (error) { await client.query('ROLLBACK'); throw error; }
    finally { client.release(); }
  }
} finally { await Promise.all(pools.map(pool => pool.end())); }
