CREATE TABLE members (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, secret_hash TEXT NOT NULL, recovery_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE member_sessions (token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES members(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL, credential_salt TEXT NOT NULL);
--> statement-breakpoint
CREATE INDEX member_sessions_member ON member_sessions(member_id,expires_at);
--> statement-breakpoint
CREATE INDEX member_sessions_expires ON member_sessions(expires_at);
--> statement-breakpoint
CREATE TABLE member_limits (bucket TEXT PRIMARY KEY, n INTEGER NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX member_limits_expires ON member_limits(expires_at);
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN customer_id TEXT REFERENCES members(id);
--> statement-breakpoint
CREATE INDEX orders_customer ON orders(customer_id,created_at);
