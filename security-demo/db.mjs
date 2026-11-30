import pg from 'pg';

export const stores = ['MAIN', 'SHARE_A', 'SHARE_B', 'SHARE_C'];
// Keep one pool per requested store. Auth and key listing only open MAIN.
export function storeConnector() {
  const pools = new Map();
  const hosts = new Set();
  return store => {
    if (pools.has(store)) return pools.get(store);
    if (!stores.includes(store)) throw new Error('Unknown demo store');
    const key = `DEMO_${store}_URL`;
    let url;
    try { url = new URL(process.env[key]); } catch { throw new Error(`Missing or invalid ${key}`); }
    const host = url.hostname.replace(/-pooler\./, '.');
    if (url.protocol !== 'postgresql:' || !host.endsWith('.neon.tech') || url.searchParams.get('sslmode') !== 'verify-full') throw new Error(`${key} requires a Neon URL with sslmode=verify-full`);
    if (hosts.has(host)) throw new Error('Demo stores must use distinct Neon endpoints');
    const pool = new pg.Pool({ connectionString: url.href, max: 3, connectionTimeoutMillis: 8000, query_timeout: 10000, application_name: 'chainticket-security-demo' });
    pool.on('error', () => console.error(`Idle connection lost: ${store}`));
    pools.set(store, pool);
    hosts.add(host);
    return pool;
  };
}

export function connect() {
  return stores.map(storeConnector());
}
