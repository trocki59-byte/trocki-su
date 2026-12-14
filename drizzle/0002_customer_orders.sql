CREATE TABLE customer_members (
 id TEXT PRIMARY KEY, customer_id TEXT NOT NULL UNIQUE REFERENCES customers(id), phone TEXT NOT NULL UNIQUE,
 first_name TEXT NOT NULL, last_name TEXT NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE customer_sessions (token_hash TEXT PRIMARY KEY, member_id TEXT NOT NULL REFERENCES customer_members(id), expires INTEGER NOT NULL);
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN customer_member_id TEXT REFERENCES customer_members(id);
--> statement-breakpoint
ALTER TABLE orders ADD COLUMN online_seen_at TEXT;
--> statement-breakpoint
CREATE INDEX orders_member_date ON orders(customer_member_id,created_at);
--> statement-breakpoint
CREATE INDEX orders_online_notice ON orders(online_seen_at,customer_member_id,created_at);
