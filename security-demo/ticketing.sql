ALTER TABLE demo_accounts ADD COLUMN IF NOT EXISTS ticket_balance_cents integer
  NOT NULL DEFAULT 10000 CHECK (ticket_balance_cents >= 0);

CREATE TABLE IF NOT EXISTS demo_shows (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organizer_id uuid REFERENCES demo_accounts(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  venue text NOT NULL CHECK (char_length(venue) BETWEEN 1 AND 160),
  starts_at timestamptz NOT NULL,
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 0 AND 1000000),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 10000),
  remaining integer NOT NULL CHECK (remaining BETWEEN 0 AND capacity)
);

-- Built-in shows have no organizer login. Purchases still use real inventory.
ALTER TABLE demo_shows ALTER COLUMN organizer_id DROP NOT NULL;
INSERT INTO demo_shows (id, title, venue, starts_at, price_cents, capacity, remaining)
VALUES ('d98d5a47-1905-4c5b-98fb-462e119e1d17', 'Campus Music Night', 'Campus Auditorium',
        ((CURRENT_DATE + 30) + TIME '19:00') AT TIME ZONE 'Asia/Kuala_Lumpur', 2500, 200, 200),
       ('81e1ab05-058c-45a5-aa38-6e6761f762a3', 'Student Film Festival', 'Media Theatre',
        ((CURRENT_DATE + 12) + TIME '18:30') AT TIME ZONE 'Asia/Kuala_Lumpur', 1500, 80, 80),
       ('df2d95a1-f786-479e-9ad0-048bbfc901e6', 'Robotics Showcase', 'Engineering Hall',
        ((CURRENT_DATE + 18) + TIME '10:00') AT TIME ZONE 'Asia/Kuala_Lumpur', 2000, 100, 100),
       ('628c9cfd-44ff-42b1-b5aa-835c30a745d2', 'Campus Basketball Final', 'Sports Centre',
        ((CURRENT_DATE + 24) + TIME '16:00') AT TIME ZONE 'Asia/Kuala_Lumpur', 3000, 150, 150)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS demo_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_id uuid NOT NULL REFERENCES demo_shows(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES demo_accounts(id),
  used_at timestamptz,
  pass_digest bytea CHECK (octet_length(pass_digest) = 32),
  pass_expires_at timestamptz,
  CHECK ((pass_digest IS NULL) = (pass_expires_at IS NULL)),
  CHECK (used_at IS NULL OR pass_digest IS NULL),
  CONSTRAINT demo_tickets_one_owner_per_show UNIQUE (event_id, owner_id)
);
CREATE INDEX IF NOT EXISTS demo_tickets_owner_idx ON demo_tickets(owner_id);
CREATE UNIQUE INDEX IF NOT EXISTS demo_tickets_pass_idx ON demo_tickets(pass_digest) WHERE pass_digest IS NOT NULL;

-- A ticket retains its original purchase even after ownership changes.
CREATE TABLE IF NOT EXISTS demo_ticket_orders (
  ticket_id uuid PRIMARY KEY REFERENCES demo_tickets(id) ON DELETE CASCADE,
  buyer_id uuid NOT NULL REFERENCES demo_accounts(id),
  price_cents integer NOT NULL CHECK (price_cents >= 0),
  bought_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS demo_ticket_transfers (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ticket_id uuid NOT NULL REFERENCES demo_tickets(id) ON DELETE CASCADE,
  from_account_id uuid NOT NULL REFERENCES demo_accounts(id),
  to_account_id uuid NOT NULL REFERENCES demo_accounts(id),
  transferred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CHECK (from_account_id <> to_account_id)
);
CREATE INDEX IF NOT EXISTS demo_ticket_transfers_ticket_idx ON demo_ticket_transfers(ticket_id);
