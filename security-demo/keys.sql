CREATE TABLE IF NOT EXISTS demo_keys (
    id uuid PRIMARY KEY,
    owner_id uuid NOT NULL REFERENCES demo_accounts(id) ON DELETE CASCADE,
    digest bytea NOT NULL CHECK (octet_length(digest) = 32)
);

CREATE INDEX IF NOT EXISTS demo_keys_owner_id_idx ON demo_keys (owner_id, id);
