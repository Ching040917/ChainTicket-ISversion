import { createHash, randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { discardShares, verifyLoginKey } from './keys.mjs';

// node-argon2 generates a fresh random salt for each hash and embeds it in the PHC string.
const hashOptions = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 };
let dummyHash;

function error(status, message) {
  return Object.assign(new Error(message), { status });
}

function normalizedEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || /[^\x21-\x7e]/.test(email)) return null;
  return /^[^@]+@[^@.]+(?:\.[^@.]+)+$/.test(email) ? email : null;
}

function tokenHash(token) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  return createHash('sha256').update(token, 'ascii').digest();
}

export async function register(main, email, password) {
  email = normalizedEmail(email);
  if (!email) throw error(400, 'Enter a valid email address.');
  if (typeof password !== 'string' || Buffer.byteLength(password) > 1024 || [...password].length < 12) {
    throw error(400, 'Use at least 12 password characters and at most 1024 UTF-8 bytes.');
  }
  const hash = await argon2.hash(password, hashOptions);
  const result = await main.query(
    'INSERT INTO demo_accounts (email, password_hash) VALUES ($1, $2) ON CONFLICT (email) DO NOTHING RETURNING id, email',
    [email, hash],
  );
  if (!result.rowCount) throw error(409, 'Unable to register this email address.');
  return result.rows[0];
}

async function verifyPassword(main, email, password) {
  email = normalizedEmail(email);
  if (!email || typeof password !== 'string' || Buffer.byteLength(password) > 1024) {
    throw error(401, 'Invalid email or password.');
  }
  // Known and unknown accounts both wait for the same one-time dummy hash.
  const fallback = await (dummyHash ??= argon2.hash(randomBytes(32), hashOptions));
  const { rows: [user] } = await main.query('SELECT id, password_hash FROM demo_accounts WHERE email = $1', [email]);
  const matches = await argon2.verify(user?.password_hash ?? fallback, password);
  if (!matches || !user) throw error(401, 'Invalid email or password.');
  return user.id;
}

export async function authenticate(main, getShards, mode, { email, password }, oldToken) {
  const client = await main.connect();
  let discard = false, committing = false;
  let shards, createdKey;
  try {
    await client.query('BEGIN');
    const ownerId = mode === 'register' ? (await register(client, email, password)).id : await verifyPassword(client, email, password);
    shards = getShards();
    createdKey = await verifyLoginKey(client, shards, ownerId);

    const token = randomBytes(32).toString('base64url');
    await client.query('INSERT INTO demo_sessions (token_hash, account_id) VALUES ($1, $2)', [tokenHash(token), ownerId]);
    await logout(client, oldToken);
    committing = true;
    await client.query('COMMIT');
    return token;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { discard = true; }
    // Never remove shares when the database might already have committed the key.
    if (createdKey && !committing) await discardShares(shards, createdKey);
    throw error;
  } finally {
    client.release(discard);
  }
}

export async function account(main, token) {
  const hash = tokenHash(token);
  if (!hash) return null;
  const { rows } = await main.query(
    `SELECT a.id, a.email FROM demo_sessions s JOIN demo_accounts a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.expires_at > CURRENT_TIMESTAMP`,
    [hash],
  );
  return rows[0] ?? null;
}

export async function logout(main, token) {
  const hash = tokenHash(token);
  if (hash) await main.query('DELETE FROM demo_sessions WHERE token_hash = $1', [hash]);
}
