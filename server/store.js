import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { seedReports } from './seed.js';

const columns = `id, title, description, address, lat, lng, category, status, sample, version, confirmations,
  created_at AS createdAt, updated_at AS updatedAt, photo IS NOT NULL AS hasPhoto`;

const expose = (row) => row && {
  ...row, sample: Boolean(row.sample), hasPhoto: Boolean(row.hasPhoto),
};

/* Schema v1 → v2: cộng dồn "Tôi cũng gặp" cho mỗi báo cáo, một lượt cho mỗi người xem. */
const migrations = {
  1: `ALTER TABLE reports ADD COLUMN confirmations INTEGER NOT NULL DEFAULT 0 CHECK (confirmations >= 0);
    CREATE TABLE report_confirmations (
      report_id TEXT NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
      voter_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (report_id, voter_hash)
    ) STRICT;
    PRAGMA user_version = 2;`,
};

export function openStore(path, { seed = false } = {}) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;');
  function write(operation) {
    db.exec('SAVEPOINT unit_of_work');
    try {
      const result = operation();
      db.exec('RELEASE unit_of_work');
      return result;
    } catch (error) {
      db.exec('ROLLBACK TO unit_of_work; RELEASE unit_of_work');
      throw error;
    }
  }

  const version = () => db.prepare('PRAGMA user_version').get().user_version;
  if (version() === 0) {
    write(() => db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')));
  }
  for (let current = version(); migrations[current]; current = version()) {
    write(() => db.exec(migrations[current]));
  }

  const statements = {
    all: db.prepare(`SELECT ${columns} FROM reports ORDER BY created_at DESC, id DESC`),
    report: db.prepare(`SELECT ${columns} FROM reports WHERE id = ?`),
    photo: db.prepare('SELECT photo FROM reports WHERE id = ? AND photo IS NOT NULL'),
    activity: db.prepare(`SELECT status, note, happened_at AS at FROM report_activity WHERE report_id = ? ORDER BY sequence`),
    nearby: db.prepare(`SELECT id, title, description, category, lat, lng FROM reports
      WHERE status <> 'resolved' AND category = ? AND sample = 0 AND created_at >= ?
      AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?`),
    insert: db.prepare(`INSERT INTO reports (id, title, description, address, lat, lng, category, sample, confirmations, created_at, updated_at, photo)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`),
    update: db.prepare('UPDATE reports SET status = ?, updated_at = ?, version = version + 1 WHERE id = ? AND version = ?'),
    log: db.prepare('INSERT INTO report_activity (report_id, status, note, happened_at) VALUES (?, ?, ?, ?)'),
    vote: db.prepare('INSERT OR IGNORE INTO report_confirmations (report_id, voter_hash, created_at) VALUES (?, ?, ?)'),
    tally: db.prepare('UPDATE reports SET confirmations = confirmations + 1 WHERE id = ?'),
    voted: db.prepare('SELECT 1 FROM report_confirmations WHERE report_id = ? AND voter_hash = ?'),
    login: db.prepare('INSERT INTO sessions (token_hash, expires_at) VALUES (?, ?)'),
    session: db.prepare('SELECT 1 FROM sessions WHERE token_hash = ? AND expires_at > ?'),
    logout: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
    expireSessions: db.prepare('DELETE FROM sessions WHERE expires_at <= ?'),
  };

  const store = {
    list: () => statements.all.all().map(expose),
    get(id, voter) {
      const report = expose(statements.report.get(id));
      if (!report) return report;
      return { ...report, activity: statements.activity.all(id), confirmedByMe: Boolean(voter && statements.voted.get(id, voter)) };
    },
    photo: (id) => statements.photo.get(id)?.photo,
    nearby({ category, lat, lng }) {
      const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
      return statements.nearby.all(category, cutoff, lat - 0.0015, lat + 0.0015, lng - 0.0015, lng + 0.0015);
    },
    insertReport({ id, title, description, address, lat, lng, category, sample = 0, confirmations = 0, createdAt, photo = null }) {
      return write(() => {
        statements.insert.run(id, title, description, address, lat, lng, category, sample, confirmations, createdAt, createdAt, photo);
        statements.log.run(id, 'submitted', 'Báo cáo đã được ghi nhận trên CityPulse.', createdAt);
        return store.get(id);
      });
    },
    changeStatus(id, status, note, version, at = new Date().toISOString()) {
      return write(() => {
        if (!statements.update.run(status, at, id, version).changes) return null;
        statements.log.run(id, status, note, at);
        return store.get(id);
      });
    },
    /** Ghi một lượt "Tôi cũng gặp". Trả về true khi lượt này mới được tính. */
    confirm(id, voter, at = new Date().toISOString()) {
      return write(() => {
        if (!statements.vote.run(id, voter, at).changes) return false;
        statements.tally.run(id);
        return true;
      });
    },
    createSession(hash, expiry) {
      statements.expireSessions.run(Date.now());
      statements.login.run(hash, expiry);
    },
    hasSession: (hash) => Boolean(statements.session.get(hash, Date.now())),
    endSession: (hash) => statements.logout.run(hash),
    close: () => db.close(),
  };

  if (seed && !db.prepare('SELECT 1 FROM reports LIMIT 1').get()) write(() => seedReports(store));
  return store;
}
