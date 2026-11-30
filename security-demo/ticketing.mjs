import { createHash, randomBytes } from 'node:crypto';

export class TicketingError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
function actor(id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new TicketingError(401, 'Sign in to continue.');
  return id.toLowerCase();
}
function resourceId(id) {
  if (typeof id !== 'string' || !uuid.test(id)) throw new TicketingError(400, 'Invalid event or ticket ID.');
  return id;
}
function label(value, name) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text || text.length > 160 || text.includes('\0')) throw new TicketingError(400, `Enter a ${name} of 1 to 160 characters.`);
  return text;
}

async function storage(operation) {
  try { return await operation(); }
  catch (error) {
    if (error instanceof TicketingError) throw error;
    if (error?.code === '23505' && error.constraint === 'demo_tickets_one_owner_per_show') {
      throw new TicketingError(409, 'This account already has a ticket for this event.');
    }
    if (error?.code === '23503' || error?.code === '40001' || error?.code === '40P01') {
      throw new TicketingError(409, 'The event, account or ticket changed. Refresh and try again.');
    }
    if (error?.code === '22007' || error?.code === '22008') throw new TicketingError(400, 'Enter a valid event date and time.');
    throw new TicketingError(503, 'The ticket service is unavailable. Please refresh before trying again.');
  }
}

function transaction(main, operation) {
  return storage(async () => {
    const client = await main.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      const result = await operation(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      throw error;
    } finally { client.release(discard); }
  });
}

const showColumns = 'id, title, venue, starts_at AS "startsAt", price_cents AS "priceCents", remaining, capacity';
const withIsoTime = row => ({ ...row, startsAt: row.startsAt.toISOString() });

export async function listShows(main) {
  return storage(async () => (await main.query(`SELECT ${showColumns} FROM demo_shows ORDER BY starts_at, id`)).rows.map(withIsoTime));
}

export async function getShow(main, data) {
  const eventId = resourceId(data?.eventId);
  return storage(async () => {
    const { rows: [show] } = await main.query(`SELECT ${showColumns} FROM demo_shows WHERE id = $1`, [eventId]);
    return show ? withIsoTime(show) : null;
  });
}

export async function createShow(main, actorId, data) {
  const organizer = actor(actorId), title = label(data?.title, 'title'), venue = label(data?.venue, 'venue');
  const { startsAt, priceCents, capacity } = data;
  if (typeof startsAt !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d(?:\.\d{1,6})?)?(?:Z|[+-]\d\d:\d\d)$/.test(startsAt) || !Number.isFinite(Date.parse(startsAt))) {
    throw new TicketingError(400, 'Enter a valid event date and time with a time zone.');
  }
  if (!Number.isInteger(priceCents) || priceCents < 0 || priceCents > 1000000) throw new TicketingError(400, 'Price must be 0 to 1,000,000 whole credit cents.');
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 10000) throw new TicketingError(400, 'Capacity must be 1 to 10,000 whole tickets.');
  return storage(async () => {
    const { rows: [show] } = await main.query(`INSERT INTO demo_shows (organizer_id, title, venue, starts_at, price_cents, capacity, remaining)
      VALUES ($1, $2, $3, $4, $5, $6, $6) RETURNING id`, [organizer, title, venue, startsAt, priceCents, capacity]);
    return show.id;
  });
}

export async function buyTicket(main, actorId, data) {
  const buyer = actor(actorId), eventId = resourceId(data?.eventId);
  return transaction(main, async client => {
    const { rows: [show] } = await client.query(`UPDATE demo_shows SET remaining = remaining - 1
      WHERE id = $1 AND remaining > 0 RETURNING price_cents`, [eventId]);
    if (!show) throw new TicketingError(409, 'This event is sold out or unavailable.');
    const paid = await client.query(`UPDATE demo_accounts SET ticket_balance_cents = ticket_balance_cents - $2
      WHERE id = $1 AND ticket_balance_cents >= $2`, [buyer, show.price_cents]);
    if (!paid.rowCount) throw new TicketingError(409, 'Not enough demo credits to buy this ticket.');
    const { rows: [ticket] } = await client.query('INSERT INTO demo_tickets (event_id, owner_id) VALUES ($1, $2) RETURNING id', [eventId, buyer]);
    await client.query('INSERT INTO demo_ticket_orders (ticket_id, buyer_id, price_cents) VALUES ($1, $2, $3)', [ticket.id, buyer, show.price_cents]);
    return ticket.id;
  });
}

export async function cancelTicket(main, actorId, data) {
  const owner = actor(actorId), ticketId = resourceId(data?.ticketId);
  return transaction(main, async client => {
    const { rows: [order] } = await client.query(`DELETE FROM demo_tickets t USING demo_ticket_orders o
      WHERE t.id = $1 AND t.owner_id = $2 AND t.used_at IS NULL AND o.ticket_id = t.id
      RETURNING t.event_id, o.buyer_id, o.price_cents`, [ticketId, owner]);
    if (!order) throw new TicketingError(409, 'No unused ticket available to cancel in this account.');
    await client.query('UPDATE demo_shows SET remaining = remaining + 1 WHERE id = $1', [order.event_id]);
    await client.query('UPDATE demo_accounts SET ticket_balance_cents = ticket_balance_cents + $2 WHERE id = $1', [order.buyer_id, order.price_cents]);
  });
}

export async function getMyTickets(main, actorId) {
  const owner = actor(actorId);
  return storage(async () => {
    // One snapshot: never show the balance from before a purchase next to the ticket from after it.
    const { rows } = await main.query(`SELECT a.ticket_balance_cents AS "balanceCents", t.id, t.event_id AS "eventId",
      s.title, s.venue, s.starts_at AS "startsAt", t.used_at IS NOT NULL AS used
      FROM demo_accounts a LEFT JOIN demo_tickets t ON t.owner_id = a.id LEFT JOIN demo_shows s ON s.id = t.event_id
      WHERE a.id = $1 ORDER BY s.starts_at, t.id`, [owner]);
    if (!rows.length) throw new TicketingError(401, 'Sign in to continue.');
    return { balanceCents: rows[0].balanceCents, tickets: rows[0].id ? rows.map(({ balanceCents, ...ticket }) => withIsoTime(ticket)) : [] };
  });
}

export async function transferTicket(main, actorId, data) {
  const owner = actor(actorId), ticketId = resourceId(data?.ticketId);
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : '';
  if (email.length > 254 || /[^\x21-\x7e]/.test(email) || !/^[^@]+@[^@.]+(?:\.[^@.]+)+$/.test(email)) throw new TicketingError(400, 'Enter a valid recipient email address.');
  return transaction(main, async client => {
    const { rows: [ticket] } = await client.query('SELECT used_at FROM demo_tickets WHERE id = $1 AND owner_id = $2 FOR UPDATE', [ticketId, owner]);
    if (!ticket) throw new TicketingError(404, 'Ticket not found in this account.');
    if (ticket.used_at) throw new TicketingError(409, 'A used ticket cannot be transferred.');
    const { rows: [recipient] } = await client.query('SELECT id FROM demo_accounts WHERE email = $1', [email]);
    if (!recipient) throw new TicketingError(404, 'No account found for that email address.');
    if (recipient.id === owner) throw new TicketingError(400, 'Choose a different recipient.');
    await client.query('UPDATE demo_tickets SET owner_id = $2, pass_digest = NULL, pass_expires_at = NULL WHERE id = $1', [ticketId, recipient.id]);
    await client.query('INSERT INTO demo_ticket_transfers (ticket_id, from_account_id, to_account_id) VALUES ($1, $2, $3)', [ticketId, owner, recipient.id]);
  });
}

const digest = code => createHash('sha256').update(code, 'ascii').digest();
export async function issuePass(main, actorId, data) {
  const owner = actor(actorId), ticketId = resourceId(data?.ticketId);
  return storage(async () => {
    const code = randomBytes(32).toString('base64url');
    const result = await main.query(`UPDATE demo_tickets SET pass_digest = $3, pass_expires_at = clock_timestamp() + INTERVAL '2 minutes'
      WHERE id = $1 AND owner_id = $2 AND used_at IS NULL`, [ticketId, owner, digest(code)]);
    if (!result.rowCount) throw new TicketingError(404, 'No unused ticket found in this account.');
    return code;
  });
}

export async function admitTicket(main, actorId, data) {
  const organizer = actor(actorId), code = data?.code;
  if (typeof code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(code)) throw new TicketingError(400, 'Invalid admission code.');
  return storage(async () => {
    // Check the deadline after obtaining the ticket lock, including when a scan had to wait.
    const result = await main.query(`WITH pass AS MATERIALIZED (
      SELECT t.id, t.pass_expires_at FROM demo_tickets t JOIN demo_shows s ON s.id = t.event_id
      WHERE s.organizer_id = $1 AND t.pass_digest = $2 AND t.used_at IS NULL FOR UPDATE OF t
    ) UPDATE demo_tickets t SET used_at = clock_timestamp(), pass_digest = NULL, pass_expires_at = NULL
      FROM pass WHERE t.id = pass.id AND pass.pass_expires_at > clock_timestamp()`, [organizer, digest(code)]);
    if (!result.rowCount) throw new TicketingError(403, 'Pass is invalid, expired, already used, or not for your event.');
  });
}
