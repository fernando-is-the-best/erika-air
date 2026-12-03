-- Delta access server database (Cloudflare D1). Takes the place of the Firestore collections.
-- Each code, message and alert keeps its fields as one JSON object, the same fields Firestore had.
-- Times are milliseconds since 1970.

CREATE TABLE IF NOT EXISTS codes (
  id TEXT PRIMARY KEY,            -- SHA-256 of the code, as before
  data TEXT NOT NULL,             -- the code's fields (code, label, game, games, once, claimedBy, grants, status ...)
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS codes_created ON codes (created DESC);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,             -- kind, game, name, contact, text, by, at, seen
  at INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS messages_at ON messages (at DESC);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,             -- code, by, at, seen
  at INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS alerts_at ON alerts (at DESC);

-- Delta Karts online rooms: only used to find each other, then the computers talk directly
CREATE TABLE IF NOT EXISTS kart_rooms (
  code TEXT PRIMARY KEY,
  host TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS kart_joins (
  room TEXT NOT NULL,
  uid TEXT NOT NULL,
  offer TEXT NOT NULL,
  answer TEXT,
  at INTEGER NOT NULL,
  PRIMARY KEY (room, uid)
);

-- slows down anyone guessing codes or the admin login: hits per key per time window
CREATE TABLE IF NOT EXISTS hits (
  key TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  until INTEGER NOT NULL
);
