CREATE TABLE collections (
 order_id TEXT PRIMARY KEY NOT NULL REFERENCES orders(id),
 amount INTEGER NOT NULL CHECK(amount >= 0),
 method TEXT NOT NULL CHECK(method IN ('Nakit','Kart','Havale')),
 collected_at TEXT NOT NULL,
 collected_by TEXT NOT NULL,
 collected_by_name TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX collections_date ON collections(collected_at);
