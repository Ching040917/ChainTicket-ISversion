import { createHash, randomFillSync, randomUUID, timingSafeEqual } from 'node:crypto';
import { split, combine } from 'shamir-secret-sharing';

const KEY_BYTES = 32;
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const sha256 = bytes => createHash('sha256').update(bytes).digest();

export async function generate(main, shards, ownerId) {
  if (shards.length !== 3) throw new Error('Expected three share stores.');
  const keyId = randomUUID();
  const client = await main.connect();
  let committed = false;
  let shares;
  try {
    const key = randomFillSync(new Uint8Array(KEY_BYTES));
    let digest;
    try {
      digest = sha256(key);
      shares = await split(key, 3, 2);
    } finally {
      key.fill(0);
    }

    // Reserve the id, but do not publish it until all three stores acknowledge.
    await client.query('BEGIN');
    await client.query('INSERT INTO demo_keys (id, owner_id, digest) VALUES ($1, $2, $3)', [keyId, ownerId, digest]);
    const writes = await Promise.allSettled(shards.map(async (db, i) =>
      db.query('INSERT INTO demo_key_shares (key_id, share) VALUES ($1, $2)', [keyId, shares[i]])));
    if (writes.some(write => write.status === 'rejected')) {
      // A failed acknowledgement can still mean the write reached the store.
      await Promise.allSettled(shards.map(async (db, i) => db.query(
        'DELETE FROM demo_key_shares WHERE key_id = $1 AND share = $2', [keyId, shares[i]])));
      throw Object.assign(new Error('Could not save all three shares.'), { status: 503 });
    }
    // If the commit acknowledgement is lost, preserve shares for a possible live key.
    await client.query('COMMIT');
    committed = true;
    return keyId;
  } finally {
    shares?.forEach(share => share.fill(0));
    client.release(!committed); // Discard failed connections, rolling back any open transaction.
  }
}

async function readShare(db, keyId, index) {
  try {
    const { rows } = await db.query('SELECT share FROM demo_key_shares WHERE key_id = $1', [keyId]);
    const bytes = rows[0]?.share;
    if (bytes instanceof Uint8Array && bytes.length === KEY_BYTES + 1 && bytes[KEY_BYTES] !== 0) {
      // pg returns a Buffer; the sharing library requires an exact Uint8Array.
      return { index, share: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) };
    }
  } catch {
    // The other two stores may still suffice.
  }
  return { index };
}

export async function recover(main, shards, ownerId, keyId) {
  const notFound = () => Object.assign(new Error('Key not found.'), { status: 404 });
  if (typeof keyId !== 'string' || !uuid.test(keyId)) throw notFound();
  const { rows } = await main.query('SELECT digest FROM demo_keys WHERE id = $1 AND owner_id = $2', [keyId, ownerId]);
  if (!rows.length) throw notFound();

  // Consume reads as they finish; a stalled third store must not block a valid pair.
  const pending = new Map(shards.map((db, i) => [i, readShare(db, keyId, i)]));
  const seen = [];
  try {
    while (pending.size && seen.length + pending.size >= 2) {
      const { index, share } = await Promise.race(pending.values());
      pending.delete(index);
      if (!share) continue;
      seen.push(share);
      for (const other of seen) {
        if (other[KEY_BYTES] === share[KEY_BYTES]) continue;
        const candidate = await combine([other, share]);
        try {
          if (timingSafeEqual(sha256(candidate), rows[0].digest)) return;
        } finally {
          candidate.fill(0);
        }
      }
    }
    throw Object.assign(new Error('Could not verify two matching shares.'), { status: 503 });
  } finally {
    for (const share of seen) share.fill(0);
    for (const read of pending.values()) read.then(({ share }) => share?.fill(0));
  }
}

export async function listKeys(main, ownerId) {
  const { rows } = await main.query('SELECT id FROM demo_keys WHERE owner_id = $1 ORDER BY id', [ownerId]);
  return rows.map(row => row.id);
}
