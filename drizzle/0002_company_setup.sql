ALTER TABLE settings ADD COLUMN authorized_name TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE settings ADD COLUMN setup_complete INTEGER NOT NULL DEFAULT 0 CHECK(setup_complete IN (0,1));
