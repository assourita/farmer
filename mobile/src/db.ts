import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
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
          building TEXT,
          building_name TEXT,
          poultry_type TEXT,
          lays_eggs TEXT,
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
      // Colonnes ajoutées après coup : les téléphones déjà installés ont les tables sans elles.
      for (const [table, column] of [
        ['animals_cache', 'species_code'],
        ['batches_cache', 'building'],
        ['batches_cache', 'building_name'],
        ['batches_cache', 'poultry_type'],
        ['batches_cache', 'lays_eggs'],
      ]) {
        const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
        if (!cols.some((c) => c.name === column)) {
          await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} TEXT`);
        }
      }
      return db;
    })();
  }
  return dbPromise;
}

/** Jetons de session : coffre du téléphone (Keystore / Keychain), jamais SQLite. */
const SECURE_KEYS = new Set(['access_token', 'refresh_token']);
const secureStorage = Platform.OS !== 'web';
let secureReady: Promise<void> | null = null;

/**
 * Au premier lancement, déplace les jetons des anciennes versions dans le coffre.
 * Sans ancien jeton, vide le coffre : sur iOS il survit à une désinstallation.
 */
function ensureSecureReady(): Promise<void> {
  secureReady ??= (async () => {
    if (await readMeta('secure_tokens')) return;
    for (const key of SECURE_KEYS) {
      const legacy = await readMeta(key);
      if (legacy) await SecureStore.setItemAsync(key, legacy);
      else await SecureStore.deleteItemAsync(key);
    }
    const db = await getDb();
    await db.runAsync(
      "DELETE FROM meta WHERE key IN ('access_token', 'refresh_token')"
    );
    await writeMeta('secure_tokens', '1');
  })().catch((e) => {
    secureReady = null;
    throw e;
  });
  return secureReady;
}

export async function setMeta(key: string, value: string) {
  if (!secureStorage || !SECURE_KEYS.has(key)) return writeMeta(key, value);
  await ensureSecureReady();
  if (value) await SecureStore.setItemAsync(key, value);
  else await SecureStore.deleteItemAsync(key);
}

export async function getMeta(key: string): Promise<string | null> {
  if (!secureStorage || !SECURE_KEYS.has(key)) return readMeta(key);
  await ensureSecureReady();
  return SecureStore.getItemAsync(key);
}

async function writeMeta(key: string, value: string) {
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)',
    key,
    value
  );
}

async function readMeta(key: string): Promise<string | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM meta WHERE key = ?',
    key
  );
  return row?.value ?? null;
}
