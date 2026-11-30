CREATE TABLE IF NOT EXISTS demo_key_shares (
    key_id uuid PRIMARY KEY,
    -- The library encodes 32 data bytes followed by a nonzero coordinate.
    share bytea NOT NULL CHECK (octet_length(share) = 33 AND get_byte(share, 32) <> 0)
);
