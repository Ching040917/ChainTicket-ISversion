CREATE TABLE IF NOT EXISTS demo_keys (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES demo_accounts(id) ON DELETE CASCADE,
    digest bytea NOT NULL CHECK (octet_length(digest) = 32)
);

CREATE INDEX IF NOT EXISTS demo_keys_owner_id_idx ON demo_keys (owner_id, id);

ALTER TABLE demo_keys ADD COLUMN IF NOT EXISTS for_login boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS demo_keys_login_owner_idx ON demo_keys (owner_id) WHERE for_login;
