CREATE TABLE installation_owner (id INTEGER PRIMARY KEY CHECK(id=1), salt TEXT NOT NULL, password_hash TEXT NOT NULL);
CREATE TABLE installation_sessions (hash TEXT PRIMARY KEY, expiry INTEGER NOT NULL);
CREATE INDEX installation_sessions_expiry ON installation_sessions(expiry);
CREATE TABLE installation_login_limit (id INTEGER PRIMARY KEY CHECK(id=1), slot INTEGER NOT NULL, attempts INTEGER NOT NULL);
