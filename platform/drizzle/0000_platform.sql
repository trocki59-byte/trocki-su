CREATE TABLE tenants (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, root_hash TEXT NOT NULL, root_salt TEXT NOT NULL, created_at TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE platform_limits (id TEXT PRIMARY KEY, count INTEGER NOT NULL, until INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE company (tenant_id TEXT NOT NULL REFERENCES tenants(id), id INTEGER NOT NULL CHECK(id=1), name TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', regions TEXT NOT NULL DEFAULT '', tax_no TEXT NOT NULL DEFAULT '', configured INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,id));
--> statement-breakpoint
CREATE TABLE staff (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, name TEXT NOT NULL, username TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('admin','operator','driver')), phone TEXT NOT NULL DEFAULT '', password_hash TEXT NOT NULL, salt TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,username));
--> statement-breakpoint
CREATE TABLE sessions (tenant_id TEXT NOT NULL REFERENCES tenants(id), token_hash TEXT NOT NULL, staff_id TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(tenant_id,token_hash));
--> statement-breakpoint
CREATE TABLE customers (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, region TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', PRIMARY KEY(tenant_id,id));
--> statement-breakpoint
CREATE TABLE brands (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,name));
--> statement-breakpoint
CREATE TABLE products (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, brand_id TEXT NOT NULL, name TEXT NOT NULL, size TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0), stock INTEGER NOT NULL CHECK(stock>=0), active INTEGER NOT NULL DEFAULT 1, version INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(tenant_id,id), FOREIGN KEY(tenant_id,brand_id) REFERENCES brands(tenant_id,id));
--> statement-breakpoint
CREATE TABLE customer_members (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, customer_id TEXT NOT NULL, phone TEXT NOT NULL, first_name TEXT NOT NULL, last_name TEXT NOT NULL, password_hash TEXT NOT NULL, salt TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,customer_id), UNIQUE(tenant_id,phone), FOREIGN KEY(tenant_id,customer_id) REFERENCES customers(tenant_id,id));
--> statement-breakpoint
CREATE TABLE customer_sessions (tenant_id TEXT NOT NULL REFERENCES tenants(id), token_hash TEXT NOT NULL, member_id TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(tenant_id,token_hash), FOREIGN KEY(tenant_id,member_id) REFERENCES customer_members(tenant_id,id));
--> statement-breakpoint
CREATE TABLE orders (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, request_id TEXT NOT NULL, created_by TEXT NOT NULL, customer_id TEXT NOT NULL, customer_name TEXT NOT NULL, phone TEXT NOT NULL, address TEXT NOT NULL, region TEXT NOT NULL, source TEXT NOT NULL CHECK(source IN ('Telefon','WhatsApp')), payment TEXT NOT NULL, note TEXT NOT NULL, items TEXT NOT NULL, total INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Yeni', driver_id TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, delivered_at TEXT, customer_member_id TEXT, online_seen_at TEXT, PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,request_id), FOREIGN KEY(tenant_id,customer_id) REFERENCES customers(tenant_id,id), FOREIGN KEY(tenant_id,customer_member_id) REFERENCES customer_members(tenant_id,id));
--> statement-breakpoint
CREATE TABLE collections (tenant_id TEXT NOT NULL REFERENCES tenants(id), order_id TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount>=0), method TEXT NOT NULL CHECK(method IN ('Nakit','Kart','Havale')), collected_at TEXT NOT NULL, collected_by TEXT NOT NULL, collected_by_name TEXT NOT NULL, PRIMARY KEY(tenant_id,order_id), FOREIGN KEY(tenant_id,order_id) REFERENCES orders(tenant_id,id));
--> statement-breakpoint
CREATE TABLE login_attempts (tenant_id TEXT NOT NULL REFERENCES tenants(id), id TEXT NOT NULL, count INTEGER NOT NULL, until INTEGER NOT NULL, PRIMARY KEY(tenant_id,id));
--> statement-breakpoint
CREATE INDEX company_orders_driver ON orders(tenant_id,driver_id,status,created_at);
--> statement-breakpoint
CREATE INDEX company_orders_member ON orders(tenant_id,customer_member_id,created_at);
--> statement-breakpoint
CREATE INDEX company_orders_notice ON orders(tenant_id,online_seen_at,customer_member_id,created_at);
--> statement-breakpoint
CREATE INDEX company_customer_phone ON customers(tenant_id,phone);
--> statement-breakpoint
CREATE INDEX company_collection_date ON collections(tenant_id,collected_at);
