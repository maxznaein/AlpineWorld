CREATE TABLE IF NOT EXISTS race_rooms (
  code TEXT PRIMARY KEY NOT NULL,
  course TEXT NOT NULL,
  host_id TEXT NOT NULL,
  round INTEGER NOT NULL DEFAULT 1,
  starts INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS racers (
  room TEXT NOT NULL,
  user_id TEXT NOT NULL,
  slot TEXT NOT NULL,
  ticket TEXT NOT NULL,
  alias TEXT NOT NULL,
  gear TEXT NOT NULL,
  joined INTEGER NOT NULL,
  ping INTEGER NOT NULL,
  ready INTEGER NOT NULL DEFAULT 0,
  seq INTEGER NOT NULL DEFAULT 0,
  pose TEXT,
  result TEXT,
  PRIMARY KEY(room,user_id),
  FOREIGN KEY(room) REFERENCES race_rooms(code) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS race_expiry ON race_rooms(expires);
