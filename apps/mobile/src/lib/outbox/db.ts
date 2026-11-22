import * as SQLite from 'expo-sqlite';
import type { OutboxItem, OutboxOp, OutboxStatus } from './types';

/**
 * Durable local queue (SQLite). Survives app restarts and reboots; media files
 * referenced by items live in the app's document directory until uploaded.
 */
let db: SQLite.SQLiteDatabase | null = null;
function conn() {
  if (!db) {
    db = SQLite.openDatabaseSync('outbox.db');
    db.execSync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS outbox (
        id TEXT PRIMARY KEY NOT NULL,
        op TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        attempts INTEGER NOT NULL DEFAULT 0,
        lastError TEXT,
        nextAttemptAt INTEGER NOT NULL DEFAULT 0,
        createdAt INTEGER NOT NULL,
        resultId TEXT
      );
    `);
  }
  return db;
}

type Row = Omit<OutboxItem, 'op'> & { op: string };
const parse = (r: Row): OutboxItem => ({ ...r, op: JSON.parse(r.op) as OutboxOp });

const uid = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export const outboxDb = {
  async add(op: OutboxOp): Promise<OutboxItem> {
    const item: OutboxItem = { id: uid(), op, status: 'pending', attempts: 0, nextAttemptAt: 0, createdAt: Date.now() };
    await conn().runAsync('INSERT INTO outbox (id, op, status, attempts, nextAttemptAt, createdAt) VALUES (?, ?, ?, 0, 0, ?)', [
      item.id,
      JSON.stringify(op),
      'pending',
      item.createdAt,
    ]);
    return item;
  },
  async all(): Promise<OutboxItem[]> {
    const rows = await conn().getAllAsync<Row>('SELECT * FROM outbox ORDER BY createdAt ASC');
    return rows.map(parse);
  },
  async due(now = Date.now()): Promise<OutboxItem[]> {
    const rows = await conn().getAllAsync<Row>("SELECT * FROM outbox WHERE status = 'pending' AND nextAttemptAt <= ? ORDER BY createdAt ASC", [now]);
    return rows.map(parse);
  },
  async updateOp(id: string, op: OutboxOp) {
    await conn().runAsync('UPDATE outbox SET op = ? WHERE id = ?', [JSON.stringify(op), id]);
  },
  async setStatus(id: string, status: OutboxStatus, patch: { attempts?: number; lastError?: string | null; nextAttemptAt?: number } = {}) {
    await conn().runAsync(
      'UPDATE outbox SET status = ?, attempts = COALESCE(?, attempts), lastError = ?, nextAttemptAt = COALESCE(?, nextAttemptAt) WHERE id = ?',
      [status, patch.attempts ?? null, patch.lastError ?? null, patch.nextAttemptAt ?? null, id],
    );
  },
  async remove(id: string) {
    await conn().runAsync('DELETE FROM outbox WHERE id = ?', [id]);
  },
  /** Items stuck in 'running' after a crash/kill go back to pending at startup. */
  async recover() {
    await conn().runAsync("UPDATE outbox SET status = 'pending' WHERE status = 'running'");
  },
  async retryFailed(id?: string) {
    if (id) await conn().runAsync("UPDATE outbox SET status = 'pending', nextAttemptAt = 0 WHERE id = ?", [id]);
    else await conn().runAsync("UPDATE outbox SET status = 'pending', nextAttemptAt = 0 WHERE status = 'failed'");
  },
};
