import * as SQLite from 'expo-sqlite';

export type SyncStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'FAILED' | 'CONFLICT';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getDb() {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync('farm_manager.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS meta (
          key TEXT PRIMARY KEY NOT NULL,
          value TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS animals_cache (
          id TEXT PRIMARY KEY NOT NULL,
          farm_id TEXT NOT NULL,
          internal_id TEXT,
          tag_number TEXT,
          name TEXT,
          status TEXT,
          sex TEXT,
          observations TEXT,
          updated_at TEXT
        );
        CREATE TABLE IF NOT EXISTS tasks_cache (
          id TEXT PRIMARY KEY NOT NULL,
          farm_id TEXT NOT NULL,
          title TEXT,
          description TEXT,
          status TEXT,
          priority TEXT,
          due_at TEXT,
          updated_at TEXT
        );
        CREATE TABLE IF NOT EXISTS batches_cache (
          id TEXT PRIMARY KEY NOT NULL,
          farm_id TEXT NOT NULL,
          code TEXT,
          name TEXT,
          species_code TEXT,
          current_count INTEGER,
          status TEXT,
          updated_at TEXT
        );
        CREATE TABLE IF NOT EXISTS feed_items_cache (
          id TEXT PRIMARY KEY NOT NULL,
          farm_id TEXT NOT NULL,
          code TEXT,
          name TEXT,
          unit TEXT,
          quantity_on_hand TEXT
        );
        CREATE TABLE IF NOT EXISTS inventory_items_cache (
          id TEXT PRIMARY KEY NOT NULL,
          farm_id TEXT NOT NULL,
          code TEXT,
          name TEXT,
          category TEXT,
          unit TEXT,
          quantity_on_hand TEXT,
          alert_threshold TEXT,
          location TEXT
        );
        CREATE TABLE IF NOT EXISTS purchase_requests_cache (
          id TEXT PRIMARY KEY NOT NULL,
          farm_id TEXT NOT NULL,
          number TEXT,
          category TEXT,
          status TEXT,
          notes TEXT,
          total_estimated_xof TEXT,
          requested_by TEXT,
          summary TEXT,
          created_at TEXT,
          updated_at TEXT
        );
        CREATE TABLE IF NOT EXISTS buildings_cache (
          id TEXT PRIMARY KEY NOT NULL,
          farm_id TEXT NOT NULL,
          code TEXT,
          name TEXT,
          building_type TEXT
        );
        CREATE TABLE IF NOT EXISTS sync_outbox (
          id TEXT PRIMARY KEY NOT NULL,
          farm_id TEXT NOT NULL,
          user_id TEXT,
          operation_type TEXT NOT NULL,
          payload TEXT NOT NULL,
          status TEXT NOT NULL,
          error_message TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );
      `);
      return db;
    })();
  }
  return dbPromise;
}

export async function setMeta(key: string, value: string) {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
    key,
    value
  );
}

export async function getMeta(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM meta WHERE key = ?',
    key
  );
  return row?.value ?? null;
}
