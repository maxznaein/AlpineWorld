-- The small roster, shift and investment decisions share one revision.
-- Skier positions change independently and never overwrite another rider.
CREATE TABLE IF NOT EXISTS resort_rooms (
  code TEXT PRIMARY KEY NOT NULL,
  revision INTEGER NOT NULL DEFAULT 1,
  expires INTEGER NOT NULL,
  state TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS resort_expiry ON resort_rooms(expires);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS resort_positions (
  room TEXT NOT NULL,
  slot TEXT NOT NULL,
  round INTEGER NOT NULL,
  seq INTEGER NOT NULL DEFAULT 0,
  ping INTEGER NOT NULL,
  movement TEXT,
  PRIMARY KEY(room,slot),
  FOREIGN KEY(room) REFERENCES resort_rooms(code) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS resort_events (
  room TEXT NOT NULL,
  id INTEGER NOT NULL,
  entry TEXT NOT NULL,
  PRIMARY KEY(room,id),
  FOREIGN KEY(room) REFERENCES resort_rooms(code) ON DELETE CASCADE
);
