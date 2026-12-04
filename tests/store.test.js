import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtemp, rm, rmdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openStore } from '../server/store.js';

const v1 = `CREATE TABLE reports (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, description TEXT NOT NULL, address TEXT NOT NULL,
  lat REAL NOT NULL, lng REAL NOT NULL, category TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'submitted',
  sample INTEGER NOT NULL DEFAULT 0, version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL, updated_at TEXT NOT NULL, photo BLOB) STRICT;
CREATE TABLE report_activity (sequence INTEGER PRIMARY KEY, report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  status TEXT NOT NULL, note TEXT NOT NULL, happened_at TEXT NOT NULL) STRICT;
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, expires_at INTEGER NOT NULL) STRICT;
INSERT INTO reports (id, title, description, address, lat, lng, category, created_at, updated_at)
  VALUES ('CP-OLD', 'Ổ gà trước cổng chợ', 'Mặt đường lún sâu ở làn xe máy.', 'Lê Lợi', 10.77, 106.70, 'road', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
PRAGMA user_version = 1;`;

test('a version 1 database gains confirmations without losing reports', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'citypulse-migrate-'));
  const path = join(directory, 'old.sqlite');
  const legacy = new DatabaseSync(path);
  legacy.exec(v1);
  legacy.close();
  const store = openStore(path);
  t.after(async () => {
    store.close();
    for (const suffix of ['', '-wal', '-shm']) await rm(`${path}${suffix}`, { force: true });
    await rmdir(directory);
  });
  const [report] = store.list();
  assert.equal(report.id, 'CP-OLD');
  assert.equal(report.confirmations, 0);
  assert.equal(store.confirm('CP-OLD', 'voter-a'), true);
  assert.equal(store.confirm('CP-OLD', 'voter-a'), false);
  assert.equal(store.confirm('CP-OLD', 'voter-b'), true);
  assert.equal(store.get('CP-OLD', 'voter-a').confirmations, 2);
  assert.equal(store.get('CP-OLD', 'voter-a').confirmedByMe, true);
  assert.equal(store.get('CP-OLD', 'voter-c').confirmedByMe, false);
});
