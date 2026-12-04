CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  address TEXT NOT NULL,
  lat REAL NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng REAL NOT NULL CHECK (lng BETWEEN -180 AND 180),
  category TEXT NOT NULL CHECK (category IN ('road', 'flood', 'waste', 'light', 'other')),
  status TEXT NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted', 'in_progress', 'resolved')),
  sample INTEGER NOT NULL DEFAULT 0 CHECK (sample IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  photo BLOB
) STRICT;

CREATE INDEX reports_latest ON reports (created_at DESC, id DESC);
CREATE INDEX reports_dedup ON reports (category, lat, lng, created_at) WHERE status <> 'resolved' AND sample = 0;

CREATE TABLE report_activity (
  sequence INTEGER PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT NOT NULL,
  happened_at TEXT NOT NULL
) STRICT;
CREATE INDEX report_activity_timeline ON report_activity (report_id, sequence);

CREATE TABLE report_confirmations (
  report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  voter_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (report_id, voter_hash)
) STRICT;

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
) STRICT;

PRAGMA user_version = 2;
