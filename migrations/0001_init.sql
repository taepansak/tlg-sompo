CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, coll TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT, updated_by TEXT);
CREATE INDEX IF NOT EXISTS docs_coll ON docs (coll);
CREATE TABLE IF NOT EXISTS usage (id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT, day TEXT, by_name TEXT, model TEXT, in_tok INTEGER, out_tok INTEGER);
CREATE INDEX IF NOT EXISTS usage_day ON usage (day);
CREATE TABLE IF NOT EXISTS login_fail (ip TEXT, at INTEGER);
CREATE INDEX IF NOT EXISTS login_fail_ip ON login_fail (ip, at);
