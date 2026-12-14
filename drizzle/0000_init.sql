CREATE TABLE company (id INTEGER PRIMARY KEY CHECK(id=1), name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', regions TEXT NOT NULL DEFAULT '', tax_no TEXT NOT NULL DEFAULT '', configured INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE staff (id TEXT PRIMARY KEY, name TEXT NOT NULL, username TEXT NOT NULL UNIQUE, role TEXT NOT NULL CHECK(role IN ('admin','operator','driver')), phone TEXT NOT NULL DEFAULT '', password_hash TEXT NOT NULL, salt TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)));
--> statement-breakpoint
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, staff_id TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE customers (id TEXT PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, region TEXT NOT NULL, note TEXT NOT NULL DEFAULT '');
--> statement-breakpoint
CREATE TABLE brands (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
--> statement-breakpoint
CREATE TABLE products (id TEXT PRIMARY KEY, brand_id TEXT NOT NULL REFERENCES brands(id), name TEXT NOT NULL, size TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0), stock INTEGER NOT NULL CHECK(stock>=0), active INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE orders (id TEXT PRIMARY KEY, request_id TEXT NOT NULL UNIQUE, created_by TEXT NOT NULL, customer_id TEXT NOT NULL REFERENCES customers(id), customer_name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, region TEXT NOT NULL, source TEXT NOT NULL CHECK(source IN ('Telefon','WhatsApp')), payment TEXT NOT NULL, note TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Yeni', driver_id TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, delivered_at TEXT);
--> statement-breakpoint
CREATE INDEX orders_driver ON orders(driver_id,status,created_at);
--> statement-breakpoint
CREATE INDEX customers_phone ON customers(phone);
--> statement-breakpoint
CREATE TABLE login_attempts (id TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
