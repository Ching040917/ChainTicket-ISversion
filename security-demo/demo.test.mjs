import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { connect, stores } from './db.mjs';
import { demoServer } from './server.mjs';

// Opt-in: uses only uniquely named synthetic accounts and deletes their records.
test('live Neon: login, ownership, independent shares and recovery threshold', async t => {
  const pools = connect(), [main,...shards] = pools;
  const server = demoServer(pools).listen(0,'127.0.0.1');
  const emails = [0,1].map(()=>`${randomUUID()}@example.invalid`);
  const password = randomBytes(18).toString('hex');
  t.after(async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    try {
      const {rows} = await main.query('SELECT k.id FROM demo_keys k JOIN demo_accounts a ON a.id=k.owner_id WHERE a.email=ANY($1)',[emails]);
      for (const db of shards) await db.query('DELETE FROM demo_key_shares WHERE key_id=ANY($1::uuid[])',[rows.map(r=>r.id)]);
      await main.query('DELETE FROM demo_accounts WHERE email=ANY($1)',[emails]);
    } finally { await Promise.all(pools.map(p=>p.end())); }
  });
  await once(server,'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function post(path, data, cookie='', expected=200) {
    const r = await fetch(origin+path,{method:'POST',headers:{origin,cookie},body:new URLSearchParams(data)});
    const html = await r.text();
    assert.equal(r.status,expected,`${path}: ${r.status} ${html.match(/role="alert">([^<]+)/)?.[1] ?? ''}`);
    return {html,cookie:r.headers.get('set-cookie')?.split(';')[0]};
  }
  await t.test('four distinct store identities; no credentials table on shards or shares on main',async()=>{
    for (const [i,db] of pools.entries()) {
      const {rows:[row]} = await db.query("SELECT name,to_regclass('demo_accounts') IS NOT NULL AS accounts,to_regclass('demo_key_shares') IS NOT NULL AS shares FROM demo_store_identity");
      assert.deepEqual(row,{name:stores[i],accounts:i===0,shares:i!==0});
    }
  });
  for (const email of emails) await post('/register',{email,password});
  const hashes = (await main.query('SELECT password_hash FROM demo_accounts WHERE email=ANY($1)',[emails])).rows.map(r=>r.password_hash);
  assert.equal(hashes.length,2); assert.ok(hashes.every(h=>h.startsWith('$argon2id$'))); assert.notEqual(hashes[0].split('$')[4],hashes[1].split('$')[4]);
  assert.equal((await post('/login',{email:emails[0],password:'incorrect'},'',401)).cookie,undefined);
  const [{cookie:a},{cookie:b}] = await Promise.all(emails.map(email=>post('/login',{email,password})));
  const {html} = await post('/generate',{},a);
  const keyId = html.match(/<option>([a-f\d-]{36})<\/option>/)?.[1]; assert.ok(keyId,'new key visible to owner');
  const fields = letters=>[['keyId',keyId],...[...letters].map(s=>['share',s])];
  await t.test('all share pairs recover; one share cannot',async()=>{
    for (const pair of ['AB','AC','BC']) assert.match((await post('/recover',fields(pair),a)).html,/Recovery verified:/);
    await post('/recover',fields('A'),a,503);
  });
  await t.test('other account, anonymous caller and revoked session cannot recover',async()=>{
    await post('/recover',fields('ABC'),b,404); await post('/recover',fields('ABC'),'',401);
    await post('/logout',{},a); await post('/recover',fields('ABC'),a,401);
  });
  await t.test('one available login share never issues a session',async()=>{
    const closed = connect(); await Promise.all(closed.map(p=>p.end()));
    const offline = demoServer([main,shards[0],...closed.slice(2)]).listen(0,'127.0.0.1');
    await once(offline,'listening');
    try {
      const base = `http://127.0.0.1:${offline.address().port}`;
      const signIn = password => fetch(base+'/login',{method:'POST',headers:{origin:base},body:new URLSearchParams({email:emails[0],password})});
      const wrong = await signIn('incorrect');
      assert.equal(wrong.status,401); assert.equal(wrong.headers.get('set-cookie'),null); await wrong.text();
      const denied = await signIn(password);
      assert.equal(denied.status,503); assert.equal(denied.headers.get('set-cookie'),null);
      assert.match(await denied.text(),/Could not verify two matching shares/);
    } finally { offline.closeAllConnections(); await new Promise(resolve=>offline.close(resolve)); }
  });
});
