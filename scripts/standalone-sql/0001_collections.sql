CREATE TABLE collections (
  order_id TEXT PRIMARY KEY REFERENCES orders(id),
  total INTEGER NOT NULL CHECK(total >= 0),
  method TEXT NOT NULL CHECK(method IN ('Nakit','Kart')),
  collected_at TEXT NOT NULL
);
CREATE INDEX collections_time_idx ON collections(collected_at);
