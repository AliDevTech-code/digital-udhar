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

-- Billing is separated by mode so test approvals cannot become paid subscriptions.
CREATE TABLE IF NOT EXISTS du_subscriptions (
 user_id BIGINT NOT NULL REFERENCES du_users(id), mode TEXT NOT NULL CHECK(mode IN ('test','live')),
 trial_started_at TIMESTAMPTZ NOT NULL DEFAULT now(), paid_until TIMESTAMPTZ,
 PRIMARY KEY(user_id,mode)
);
CREATE TABLE IF NOT EXISTS du_subscription_payments (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES du_users(id),
 mode TEXT NOT NULL CHECK(mode IN ('test','live')), tid VARCHAR(80) NOT NULL,
 amount_pkr INTEGER NOT NULL CHECK(amount_pkr=300),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
 submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(), reviewed_at TIMESTAMPTZ,
 reviewed_by BIGINT REFERENCES du_users(id), review_note VARCHAR(250) NOT NULL DEFAULT '',
 approved_until TIMESTAMPTZ,
 UNIQUE(mode,tid), FOREIGN KEY(user_id,mode) REFERENCES du_subscriptions(user_id,mode)
);
CREATE UNIQUE INDEX IF NOT EXISTS du_one_pending_payment ON du_subscription_payments(user_id,mode) WHERE status='pending';
CREATE INDEX IF NOT EXISTS du_payment_status ON du_subscription_payments(mode,status,submitted_at DESC);
-- Durable idempotency records for offline device sync (no customer data in browser cookies).
CREATE TABLE IF NOT EXISTS du_offline_operations (
 user_id BIGINT NOT NULL REFERENCES du_users(id), op_id VARCHAR(36) NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('customer','entry')), payload_hash CHAR(64) NOT NULL,
 result_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 PRIMARY KEY(user_id,op_id)
);
CREATE TABLE IF NOT EXISTS du_rate_limits (
 attempt_key CHAR(64) PRIMARY KEY, attempts INTEGER NOT NULL, expires_at TIMESTAMPTZ NOT NULL
);
`;
