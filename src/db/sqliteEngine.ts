import * as SQLite from 'expo-sqlite';

const DB_NAME = 'tyro_offline_v1.db';
let dbInstance: SQLite.SQLiteDatabase | null = null;

function getDb(): SQLite.SQLiteDatabase {
  if (!dbInstance) {
    dbInstance = SQLite.openDatabaseSync(DB_NAME);
    dbInstance.execSync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS cache_entries (
        cache_key TEXT PRIMARY KEY NOT NULL,
        store_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_cache_store ON cache_entries(store_id);
      CREATE TABLE IF NOT EXISTS sync_queue (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        store_id TEXT NOT NULL,
        method TEXT NOT NULL,
        url TEXT NOT NULL,
        payload TEXT,
        idempotency_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        retry_count INTEGER NOT NULL DEFAULT 0,
        last_error TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_sync_status ON sync_queue(status, store_id);
    `);
  }
  return dbInstance;
}

export function buildCacheKey(storeId: string, url: string, params?: unknown): string {
  let paramStr = '';
  if (params && typeof params === 'object') {
    const keys = Object.keys(params as Record<string, unknown>).sort();
    const sorted: Record<string, unknown> = {};
    for (const k of keys) {
      const val = (params as Record<string, unknown>)[k];
      if (val !== undefined && val !== null && val !== '') {
        sorted[k] = val;
      }
    }
    paramStr = JSON.stringify(sorted);
  }
  return `${storeId}::${url}::${paramStr}`;
}

export function saveCachedResponse(storeId: string, cacheKey: string, data: unknown): void {
  try {
    const db = getDb();
    const payload = JSON.stringify(data);
    db.runSync(
      `INSERT INTO cache_entries (cache_key, store_id, payload, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(cache_key) DO UPDATE SET
         payload = excluded.payload,
         updated_at = excluded.updated_at`,
      [cacheKey, storeId, payload, Date.now()]
    );
  } catch (err) {
    console.warn('[SQLite] saveCachedResponse error:', err);
  }
}

export function getCachedResponse<T = any>(
  storeId: string,
  cacheKey: string
): { payload: T; updated_at: number } | null {
  try {
    const db = getDb();
    const row = db.getFirstSync<{ payload: string; updated_at: number }>(
      `SELECT payload, updated_at FROM cache_entries WHERE cache_key = ? AND store_id = ? LIMIT 1`,
      [cacheKey, storeId]
    );
    if (!row) return null;
    return {
      payload: JSON.parse(row.payload) as T,
      updated_at: row.updated_at,
    };
  } catch (err) {
    console.warn('[SQLite] getCachedResponse error:', err);
    return null;
  }
}

export interface SyncQueueItem {
  id: number;
  store_id: string;
  method: string;
  url: string;
  payload: string | null;
  idempotency_key: string;
  created_at: number;
  status: string;
  retry_count: number;
  last_error: string | null;
}

export function enqueueMutation(
  storeId: string,
  method: string,
  url: string,
  data?: unknown
): string {
  const db = getDb();
  const idempotencyKey = `sync_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const payloadStr = data !== undefined ? JSON.stringify(data) : null;
  db.runSync(
    `INSERT INTO sync_queue (store_id, method, url, payload, idempotency_key, created_at, status)
     VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    [storeId, method.toUpperCase(), url, payloadStr, idempotencyKey, Date.now()]
  );
  return idempotencyKey;
}

export function getPendingSyncCount(storeId?: string): number {
  try {
    const db = getDb();
    const row = storeId
      ? db.getFirstSync<{ cnt: number }>(
          `SELECT COUNT(*) as cnt FROM sync_queue WHERE status = 'pending' AND store_id = ?`,
          [storeId]
        )
      : db.getFirstSync<{ cnt: number }>(
          `SELECT COUNT(*) as cnt FROM sync_queue WHERE status = 'pending'`
        );
    return row?.cnt || 0;
  } catch (_) {
    return 0;
  }
}

export async function processSyncQueue(
  executor: (item: SyncQueueItem) => Promise<void>
): Promise<{ synced: number; failed: number }> {
  let synced = 0;
  let failed = 0;
  try {
    const db = getDb();
    const items = db.getAllSync<SyncQueueItem>(
      `SELECT * FROM sync_queue WHERE status = 'pending' ORDER BY id ASC LIMIT 50`
    );

    for (const item of items) {
      try {
        await executor(item);
        db.runSync(`DELETE FROM sync_queue WHERE id = ?`, [item.id]);
        synced++;
      } catch (err: any) {
        const status = err?.response?.status;
        const msg = String(err?.message || 'Sync error').slice(0, 300);
        // Permanent 4xx client error (except 408/429) -> mark failed so it doesn't block queue
        if (status && status >= 400 && status < 500 && status !== 408 && status !== 429) {
          db.runSync(
            `UPDATE sync_queue SET status = 'failed', last_error = ? WHERE id = ?`,
            [msg, item.id]
          );
          failed++;
        } else {
          const nextRetry = (item.retry_count || 0) + 1;
          db.runSync(
            `UPDATE sync_queue SET retry_count = ?, last_error = ?, status = ? WHERE id = ?`,
            [nextRetry, msg, nextRetry >= 8 ? 'failed' : 'pending', item.id]
          );
          failed++;
          // Stop processing further items if network dropped again
          if (!err?.response) break;
        }
      }
    }
  } catch (err) {
    console.warn('[SQLite] processSyncQueue error:', err);
  }
  return { synced, failed };
}

export function clearStoreCache(storeId: string): void {
  try {
    const db = getDb();
    db.runSync(`DELETE FROM cache_entries WHERE store_id = ?`, [storeId]);
    db.runSync(`DELETE FROM sync_queue WHERE store_id = ?`, [storeId]);
  } catch (err) {
    console.warn('[SQLite] clearStoreCache error:', err);
  }
}
