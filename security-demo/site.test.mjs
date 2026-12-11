// Opt-in: start the local marketplace first. Only this run's synthetic data is removed.
import { randomBytes, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import { chromium } from 'playwright';
import { connect } from './db.mjs';

const base = 'http://127.0.0.1:8080';

async function removeShares(main, shards, emails) {
  const {rows} = await main.query('SELECT k.id FROM demo_keys k JOIN demo_accounts a ON a.id=k.owner_id WHERE a.email=ANY($1)',[emails]);
  await Promise.all(shards.map(shard => shard.query('DELETE FROM demo_key_shares WHERE key_id=ANY($1::uuid[])',[rows.map(r=>r.id)])));
}

test('email sign-in persists and protects account security', async t => {
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || undefined});
  const pools = connect(), [main,...shards] = pools;
  const email = `${randomUUID()}@example.invalid`, password = randomBytes(18).toString('hex');
  t.after(async () => {
    await browser.close();
    try {
      await removeShares(main,shards,[email]);
      await main.query('DELETE FROM demo_accounts WHERE email=$1',[email]);
    } finally { await Promise.all(pools.map(p=>p.end())); }
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(20000);
  const button = name => page.getByRole('button',{name,exact:true});
  const go = path => page.goto(base+path,{waitUntil:'domcontentloaded'});
  const fill = async pw => { await page.getByLabel('Email address').fill(email); await page.getByLabel('Password',{exact:true}).fill(pw); };
  await go('/my-tickets');
  await page.waitForURL(url=>url.pathname==='/login'); await button('Create an account').click();
  await fill(password); await button('Create account').click(); await page.waitForURL(base+'/my-tickets');
  await button('Sign out').waitFor(); await page.reload({waitUntil:'domcontentloaded'});
  await button('Sign out').waitFor(); await page.getByText('Demo credit balance').waitFor();
  assert.equal(await page.getByRole('link',{name:/organize|my account|private key/i}).count(),0);
  await go('/account/security'); await page.getByText(`Signed in as ${email}`).waitFor();
  await button('Generate private key').click(); await page.getByLabel('Private key ID').waitFor();
  await button('Verify recovery').click(); await page.getByText(/Recovery verified using/).waitFor();
  await page.getByLabel('Store B').uncheck(); await button('Verify recovery').click(); await page.getByRole('alert').filter({hasText:/shares|stores/i}).waitFor();
  await button('Sign out').click(); await page.waitForURL(base+'/marketplace');
  await go('/account/security'); await page.waitForURL(url=>url.pathname==='/login');
  await fill(password+'wrong'); await button('Sign in with email').click(); await page.getByRole('alert').filter({hasText:/invalid/i}).waitFor();
  const {rows:[{id: loginKey}]} = await main.query(
    'SELECT k.id FROM demo_keys k JOIN demo_accounts a ON a.id=k.owner_id WHERE a.email=$1 AND k.for_login',[email]);
  // Remove shares only from this disposable account; restore B for the two-share case.
  await shards[2].query('DELETE FROM demo_key_shares WHERE key_id=$1',[loginKey]);
  const {rows:[{share}]} = await shards[1].query('DELETE FROM demo_key_shares WHERE key_id=$1 RETURNING share',[loginKey]);
  await fill(password); await button('Sign in with email').click();
  await page.getByRole('alert').filter({hasText:/Could not verify two matching shares/}).waitFor();
  await go('/account/security'); await page.waitForURL(url=>url.pathname==='/login');
  await shards[1].query('INSERT INTO demo_key_shares (key_id, share) VALUES ($1,$2)',[loginKey,share]);
  share.fill(0);
  await fill(password); await button('Sign in with email').click(); await page.waitForURL(base+'/account/security');
  await page.getByLabel('Private key ID').waitFor(); await button('Sign out').click(); await page.waitForURL(base+'/marketplace');
});

test('host publishes; A buys then transfers to B; only B’s current pass admits once', async t => {
  const browser = await chromium.launch({channel: process.env.BROWSER_CHANNEL || undefined});
  const pools = connect(), [main,...shards] = pools;
  const emails = ['host','a','b'].map(role => `${role}-${randomUUID()}@example.invalid`);
  const password = randomBytes(18).toString('hex');
  t.after(async () => {
    await browser.close();
    try {
      await removeShares(main,shards,emails);
      await main.query('DELETE FROM demo_shows WHERE organizer_id IN (SELECT id FROM demo_accounts WHERE email=$1)',[emails[0]]);
      await main.query('DELETE FROM demo_accounts WHERE email=ANY($1)',[emails]);
    } finally { await Promise.all(pools.map(p=>p.end())); }
  });
  async function register(email) {
    const page = await browser.newPage();
    page.setDefaultTimeout(20000);
    await page.goto(base+'/login',{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Create an account',exact:true}).click();
    await page.getByLabel('Email address').fill(email);
    await page.getByLabel('Password',{exact:true}).fill(password);
    await page.getByRole('button',{name:'Create account',exact:true}).click();
    await page.waitForURL(base+'/marketplace');
    return page;
  }
  const [host,a,b] = await Promise.all(emails.map(register));
  await host.goto(base+'/organizer',{waitUntil:'domcontentloaded'});
  const title = `Acceptance show ${randomUUID()}`;
  await host.getByLabel('Show title').fill(title);
  await host.getByLabel('Venue').fill('Campus hall');
  await host.getByLabel('Starts at').fill(`${new Date(Date.now()+86400000).toISOString().slice(0,10)}T18:00`);
  await host.getByRole('button',{name:'Publish show'}).click();
  await host.waitForURL(/\/events\/[0-9a-f-]+$/);
  await a.goto(base+'/marketplace',{waitUntil:'domcontentloaded'});
  await a.getByRole('link').filter({hasText:title}).click();
  await a.getByRole('button',{name:'Buy ticket',exact:true}).click();
  await a.waitForURL(base+'/my-tickets');
  await a.reload({waitUntil:'domcontentloaded'});
  await a.getByRole('heading',{name:title}).waitFor();
  await a.getByText('Ticket options',{exact:true}).click();
  const cancel = a.getByRole('button',{name:'Cancel ticket',exact:true});
  a.once('dialog', dialog => dialog.dismiss());
  await cancel.click();
  await a.getByRole('heading',{name:title}).waitFor();
  a.once('dialog', dialog => dialog.accept());
  await cancel.click();
  await a.getByRole('heading',{name:'No tickets yet'}).waitFor();
  await a.reload({waitUntil:'domcontentloaded'});
  await a.getByText('100.00 credits',{exact:true}).waitFor();
  await a.goto(host.url(),{waitUntil:'domcontentloaded'});
  await a.getByRole('button',{name:'Buy ticket',exact:true}).click();
  await a.waitForURL(base+'/my-tickets');
  await a.getByText('Ticket options',{exact:true}).click();
  await a.getByRole('button',{name:'Show entry pass'}).click();
  await a.getByRole('img',{name:`Entry QR code for ${title}`}).waitFor();
  const oldCode = await a.locator('article code').innerText();
  await a.locator('summary').filter({hasText:'Transfer ticket'}).click();
  await a.getByLabel('Recipient email').fill(emails[2]);
  await a.getByRole('button',{name:'Send ticket'}).click();
  await a.getByRole('heading',{name:'No tickets yet'}).waitFor();
  await b.setViewportSize({width:375,height:800});
  await b.goto(base+'/my-tickets',{waitUntil:'domcontentloaded'});
  await b.getByRole('heading',{name:title}).waitFor();
  await b.getByText('Ticket options',{exact:true}).click();
  await b.getByRole('button',{name:'Show entry pass'}).click();
  const current = await b.locator('article code').innerText();
  assert.ok(oldCode !== current);
  await host.goto(base+'/organizer/scan',{waitUntil:'domcontentloaded'});
  const input = host.getByLabel('Admission code'), admit = host.getByRole('button',{name:'Admit ticket'});
  await input.fill(oldCode); await admit.click(); await host.getByRole('alert').filter({hasText:/pass|admission|code/i}).waitFor();
  await input.fill(current); await admit.click(); await host.getByText('Admitted. This ticket is now used.').waitFor();
  await input.fill(current); await admit.click(); await host.getByRole('alert').filter({hasText:/pass|admission|code/i}).waitFor();
  await b.reload({waitUntil:'domcontentloaded'});
  await b.getByText('Used',{exact:true}).waitFor();
  assert.equal(await b.getByText('Transfer ticket',{exact:true}).count(),0);
});
