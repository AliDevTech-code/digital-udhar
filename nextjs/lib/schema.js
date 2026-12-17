// SQL deliberately non-destructive; initialize only after DB connection.
export const schema = `
CREATE TABLE IF NOT EXISTS du_users (
 id BIGSERIAL PRIMARY KEY, shop VARCHAR(120) NOT NULL, owner VARCHAR(100) NOT NULL, email VARCHAR(190) NOT NULL UNIQUE,
 phone VARCHAR(30) NOT NULL DEFAULT '', password_hash TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS du_sessions (
 token_hash CHAR(64) PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES du_users(id) ON DELETE CASCADE,
 expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS du_sessions_exp ON du_sessions(expires_at);
CREATE TABLE IF NOT EXISTS du_customers (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES du_users(id),
 name VARCHAR(120) NOT NULL, phone VARCHAR(30) NOT NULL DEFAULT '', address VARCHAR(255) NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(id,user_id)
);
CREATE INDEX IF NOT EXISTS du_customer_user ON du_customers(user_id,name);
CREATE TABLE IF NOT EXISTS du_entries (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, customer_id BIGINT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('credit','payment')), total BIGINT NOT NULL CHECK(total>0), balance_after BIGINT NOT NULL CHECK(balance_after>=0),
 entry_date DATE NOT NULL, note VARCHAR(500) NOT NULL DEFAULT '', request_key VARCHAR(64) NOT NULL,
 created_at TIMESTAMPTZ NOT NULL DEFAULT now(), UNIQUE(user_id,request_key),
 FOREIGN KEY(customer_id,user_id) REFERENCES du_customers(id,user_id)
);
CREATE INDEX IF NOT EXISTS du_entries_user ON du_entries(user_id, entry_date DESC, id DESC);
CREATE INDEX IF NOT EXISTS du_entries_customer ON du_entries(user_id,customer_id,id);
CREATE TABLE IF NOT EXISTS du_items (
 id BIGSERIAL PRIMARY KEY, entry_id BIGINT NOT NULL REFERENCES du_entries(id),
 name VARCHAR(150) NOT NULL, qty BIGINT NOT NULL CHECK(qty>0), price BIGINT NOT NULL CHECK(price>0), total BIGINT NOT NULL CHECK(total>0)
);
CREATE INDEX IF NOT EXISTS du_items_entry ON du_items(entry_id);
-- Existing installation: additive schema upgrade, never remove old records.
ALTER TABLE du_customers ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE du_entries ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;
ALTER TABLE du_entries ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1;
CREATE TABLE IF NOT EXISTS du_entry_revisions (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL, entry_id BIGINT NOT NULL REFERENCES du_entries(id),
 operation TEXT NOT NULL CHECK(operation IN ('edit','delete')),
 snapshot JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS du_entry_revisions_entry ON du_entry_revisions(user_id,entry_id);

CREATE TABLE IF NOT EXISTS du_rate_limits (
 attempt_key CHAR(64) PRIMARY KEY, attempts INTEGER NOT NULL, expires_at TIMESTAMPTZ NOT NULL
);
`;
