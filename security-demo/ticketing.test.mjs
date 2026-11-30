// Opt in after migrate: node --env-file=../.env.local --test ticketing.test.mjs
import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { register } from './auth.mjs';
import { storeConnector } from './db.mjs';
import { TicketingError, admitTicket, buyTicket, cancelTicket, createShow, getMyTickets, getShow, issuePass, listShows, transferTicket } from './ticketing.mjs';

const status = expected => error => error instanceof TicketingError && error.status === expected;
function onlyWinner(results, rejectedStatus) {
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1, 'exactly one operation must succeed');
  const rejected = results.filter(r => r.status === 'rejected');
  assert.equal(rejected.length, 1);
  assert.ok(status(rejectedStatus)(rejected[0].reason), 'other operation must fail with a safe conflict/denial');
  return results.findIndex(r => r.status === 'fulfilled');
}

test('MAIN ledger: atomic demo credits, inventory, ownership, pass revocation and organizer-only admission', async t => {
  const main = storeConnector()('MAIN');
  const emails = ['host', 'a', 'b'].map(prefix => `${prefix}-${randomUUID()}@example.invalid`);
  t.after(async () => {
    try {
      // Only this organizer's shows; their tickets, orders and transfers cascade together.
      await main.query('DELETE FROM demo_shows WHERE organizer_id IN (SELECT id FROM demo_accounts WHERE email = $1)', [emails[0]]);
      await main.query('DELETE FROM demo_accounts WHERE email = ANY($1::text[])', [emails]);
    } finally { await main.end(); }
  });
  const accounts = [];
  for (const email of emails) accounts.push(await register(main, email, randomBytes(24).toString('hex')));
  const [host, ...buyers] = accounts;
  const startsAt = new Date(Date.now() + 86_400_000).toISOString();
  const makeShow = (title, priceCents, capacity) => createShow(main, host.id, { title, venue: 'Ledger integration check', startsAt, priceCents, capacity });
  const balance = async user => (await getMyTickets(main, user.id)).balanceCents;
  const buy = (user, eventId) => buyTicket(main, user.id, { eventId });

  assert.deepEqual(await getMyTickets(main, buyers[0].id), { balanceCents: 10000, tickets: [] });
  assert.equal(await getShow(main, { eventId: randomUUID() }), null);
  await assert.rejects(getMyTickets(main, null), status(401));
  const eventId = await makeShow('Single-seat ledger check', 3000, 1);
  const show = await getShow(main, { eventId });
  assert.deepEqual(show, { id: eventId, title: 'Single-seat ledger check', venue: 'Ledger integration check', startsAt, priceCents: 3000, remaining: 1, capacity: 1 });
  assert.ok((await listShows(main)).some(s => s.id === eventId));

  // Two independent accounts race for the last ticket. One order, one debit, no overselling.
  const stockRace = await Promise.allSettled(buyers.map(user => buy(user, eventId)));
  const win = onlyWinner(stockRace, 409);
  const owner = buyers[win], next = buyers[1 - win], ticketId = stockRace[win].value;
  assert.equal(await balance(owner), 7000);
  assert.equal(await balance(next), 10000);
  assert.equal((await getShow(main, { eventId })).remaining, 0);
  assert.deepEqual((await main.query(`SELECT o.ticket_id, o.buyer_id, o.price_cents FROM demo_ticket_orders o
    JOIN demo_tickets t ON t.id = o.ticket_id WHERE t.event_id = $1`, [eventId])).rows, [{ ticket_id: ticketId, buyer_id: owner.id, price_cents: 3000 }]);

  // The account uniqueness guard also rolls back any preceding debit and stock reservation.
  const duplicate = await makeShow('One ticket per account check', 1000, 2);
  const duplicateRace = await Promise.allSettled([buy(owner, duplicate), buy(owner, duplicate)]);
  const duplicateTicket = duplicateRace[onlyWinner(duplicateRace, 409)].value;
  assert.equal(await balance(owner), 6000);
  assert.equal((await getShow(main, { eventId: duplicate })).remaining, 1);
  await buy(next, duplicate);
  await assert.rejects(transferTicket(main, owner.id, { ticketId: duplicateTicket, email: next.email }), status(409));
  assert.equal((await main.query('SELECT id FROM demo_ticket_transfers WHERE ticket_id = $1', [duplicateTicket])).rowCount, 0);

  // Racing different shows cannot spend the same account balance twice.
  const expensive = await Promise.all([makeShow('Credit race A', 6000, 1), makeShow('Credit race B', 6000, 1)]);
  const creditRace = await Promise.allSettled(expensive.map(id => buy(owner, id)));
  const purchased = onlyWinner(creditRace, 409);
  assert.equal(await balance(owner), 0);
  assert.equal((await getShow(main, { eventId: expensive[purchased] })).remaining, 0);
  assert.equal((await getShow(main, { eventId: expensive[1 - purchased] })).remaining, 1);

  const pass = user => issuePass(main, user.id, { ticketId });
  const admit = (user, code) => admitTicket(main, user.id, { code });
  const transfer = (from, to) => transferTicket(main, from.id, { ticketId, email: to.email });
  await assert.rejects(pass(next), status(404));
  await assert.rejects(transfer(next, host), status(404));
  await assert.rejects(transfer(owner, owner), status(400));
  const oldPass = await pass(owner);
  assert.match(oldPass, /^[A-Za-z0-9_-]{43}$/);
  const { rows: [stored] } = await main.query('SELECT pass_digest, pass_expires_at > clock_timestamp() AS live FROM demo_tickets WHERE id = $1', [ticketId]);
  assert.deepEqual(stored, { pass_digest: createHash('sha256').update(oldPass).digest(), live: true });
  await assert.rejects(admit(owner, oldPass), status(403));

  await transferTicket(main, owner.id, { ticketId, email: ` ${next.email.toUpperCase()} ` });
  assert.ok(!(await getMyTickets(main, owner.id)).tickets.some(ticket => ticket.id === ticketId));
  assert.ok((await getMyTickets(main, next.id)).tickets.some(ticket => ticket.id === ticketId && !ticket.used));
  assert.deepEqual((await main.query('SELECT from_account_id, to_account_id FROM demo_ticket_transfers WHERE ticket_id = $1', [ticketId])).rows, [{ from_account_id: owner.id, to_account_id: next.id }]);
  assert.equal((await main.query('SELECT buyer_id FROM demo_ticket_orders WHERE ticket_id = $1', [ticketId])).rows[0].buyer_id, owner.id);
  await assert.rejects(pass(owner), status(404));
  await assert.rejects(transfer(owner, host), status(404));
  await assert.rejects(admit(host, oldPass), status(403));

  const expiring = await pass(next);
  await main.query("UPDATE demo_tickets SET pass_expires_at = clock_timestamp() - INTERVAL '1 second' WHERE id = $1", [ticketId]);
  await assert.rejects(admit(host, expiring), status(403));
  const replaced = await pass(next), current = await pass(next);
  await assert.rejects(admit(host, replaced), status(403));
  await assert.rejects(admit(next, current), status(403));
  onlyWinner(await Promise.allSettled([admit(host, current), admit(host, current)]), 403);
  await assert.rejects(admit(host, current), status(403));
  await assert.rejects(transfer(next, owner), status(409));
  await assert.rejects(pass(next), status(404));
  await assert.rejects(cancelTicket(main, next.id, { ticketId }), status(409));
  assert.deepEqual((await getMyTickets(main, next.id)).tickets.find(ticket => ticket.id === ticketId), { id: ticketId, eventId, title: show.title, venue: show.venue, startsAt, used: true });
  const refundShow = await makeShow('Refund check', 500, 1);
  const before = await balance(host), recipientBalance = await balance(next);
  const refundable = { ticketId: await buy(host, refundShow) };
  await transferTicket(main, host.id, { ...refundable, email: next.email });
  const revoked = await issuePass(main, next.id, refundable);
  await assert.rejects(cancelTicket(main, host.id, refundable), status(409));
  onlyWinner(await Promise.allSettled([cancelTicket(main, next.id, refundable), cancelTicket(main, next.id, refundable)]), 409);
  assert.equal(await balance(host), before);
  assert.equal(await balance(next), recipientBalance);
  assert.equal((await getShow(main, { eventId: refundShow })).remaining, 1);
  await assert.rejects(admit(host, revoked), status(403));
});
