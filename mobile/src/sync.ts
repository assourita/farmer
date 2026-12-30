import NetInfo from '@react-native-community/netinfo';
import { syncPull, syncPush } from './api';
import { getDb, getMeta, setMeta, SyncStatus } from './db';

function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export async function enqueueOperation(
  operationType: string,
  payload: Record<string, unknown>
) {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  const userId = (await getMeta('user_id')) || '';
  const now = new Date().toISOString();
  const id = uuid();
  await db.runAsync(
    `INSERT INTO sync_outbox
      (id, farm_id, user_id, operation_type, payload, status, error_message, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, '', ?, ?)`,
    id,
    farmId,
    userId,
    operationType,
    JSON.stringify(payload),
    'PENDING',
    now,
    now
  );
  // Tente d’envoyer dès qu’une opération est créée (si réseau dispo).
  try {
    const { requestAutoSync } = await import('./autoSync');
    void requestAutoSync();
  } catch {
    /* ignore */
  }
  return id;
}

export async function listOutbox() {
  const db = await getDb();
  return db.getAllAsync<{
    id: string;
    operation_type: string;
    payload: string;
    status: SyncStatus;
    error_message: string;
    created_at: string;
  }>('SELECT * FROM sync_outbox ORDER BY created_at DESC');
}

export async function pendingCount() {
  const db = await getDb();
  const row = await db.getFirstAsync<{ c: number }>(
    `SELECT COUNT(*) as c FROM sync_outbox WHERE status IN ('PENDING','SYNCING','FAILED')`
  );
  return row?.c ?? 0;
}

export async function pullAndCache() {
  const data = await syncPull();
  const db = await getDb();
  const farmId = data.farm_id;
  await db.runAsync('DELETE FROM animals_cache WHERE farm_id = ?', farmId);
  await db.runAsync('DELETE FROM tasks_cache WHERE farm_id = ?', farmId);
  await db.runAsync('DELETE FROM batches_cache WHERE farm_id = ?', farmId);
  await db.runAsync('DELETE FROM feed_items_cache WHERE farm_id = ?', farmId);
  await db.runAsync('DELETE FROM inventory_items_cache WHERE farm_id = ?', farmId);
  await db.runAsync('DELETE FROM purchase_requests_cache WHERE farm_id = ?', farmId);
  await db.runAsync('DELETE FROM buildings_cache WHERE farm_id = ?', farmId);

  for (const a of data.animals || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO animals_cache
        (id, farm_id, internal_id, tag_number, name, species_code, status, sex, observations, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      a.id,
      farmId,
      a.internal_id ?? '',
      a.tag_number ?? '',
      a.name ?? '',
      a.species_code ?? '',
      a.status ?? '',
      a.sex ?? '',
      a.observations ?? '',
      a.updated_at ?? ''
    );
  }
  for (const t of data.tasks || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO tasks_cache
        (id, farm_id, title, description, status, priority, due_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      t.id,
      farmId,
      t.title ?? '',
      t.description ?? '',
      t.status ?? '',
      t.priority ?? '',
      t.due_at ?? '',
      t.updated_at ?? ''
    );
  }
  for (const b of data.batches || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO batches_cache
        (id, farm_id, code, name, species_code, current_count, status, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      b.id,
      farmId,
      b.code ?? '',
      b.name ?? '',
      b.species_code ?? '',
      Number(b.current_count) || 0,
      b.status ?? '',
      b.updated_at ?? ''
    );
  }
  for (const i of data.inventory_items || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO inventory_items_cache
        (id, farm_id, code, name, category, unit, quantity_on_hand, alert_threshold, location)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      i.id,
      farmId,
      i.code ?? '',
      i.name ?? '',
      i.category ?? '',
      i.unit ?? '',
      String(i.quantity_on_hand ?? '0'),
      String(i.alert_threshold ?? '0'),
      i.location ?? ''
    );
  }
  const feedSource =
    data.feed_items?.length
      ? data.feed_items
      : (data.inventory_items || []).filter(
          (i: any) => i.category === 'FEED'
        );
  for (const i of feedSource) {
    await db.runAsync(
      `INSERT OR REPLACE INTO feed_items_cache
        (id, farm_id, code, name, unit, quantity_on_hand)
       VALUES (?, ?, ?, ?, ?, ?)`,
      i.id,
      farmId,
      i.code ?? '',
      i.name ?? '',
      i.unit ?? '',
      String(i.quantity_on_hand ?? '0')
    );
  }
  for (const b of data.buildings || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO buildings_cache
        (id, farm_id, code, name, building_type)
       VALUES (?, ?, ?, ?, ?)`,
      b.id,
      farmId,
      b.code ?? '',
      b.name ?? '',
      b.building_type ?? ''
    );
  }
  for (const p of data.purchase_requests || []) {
    await db.runAsync(
      `INSERT OR REPLACE INTO purchase_requests_cache
        (id, farm_id, number, category, status, notes, total_estimated_xof,
         requested_by, summary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      p.id,
      farmId,
      p.number ?? '',
      p.category ?? '',
      p.status ?? '',
      p.notes ?? '',
      String(p.total_estimated_xof ?? '0'),
      p.requested_by ?? '',
      p.summary ?? '',
      p.created_at ?? '',
      p.updated_at ?? ''
    );
  }
  const ept = data.settings?.eggs_per_tray;
  if (ept != null) {
    await setMeta('eggs_per_tray', String(ept));
  }
  await setMeta('last_pull_at', new Date().toISOString());
  return data;
}

let pushInFlight: ReturnType<typeof sendOutbox> | null = null;

/** Un seul envoi à la fois : la synchro automatique et le bouton se croisent. */
export function pushOutbox() {
  pushInFlight ??= sendOutbox().finally(() => {
    pushInFlight = null;
  });
  return pushInFlight;
}

/**
 * SYNCING est repris : c'est un envoi coupé avant la réponse. Le serveur
 * reconnaît `client_operation_id` et n'enregistre jamais deux fois l'opération.
 * Les échecs passent après le reste pour ne pas bloquer les nouvelles saisies.
 */
async function sendOutbox() {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  const userId = (await getMeta('user_id')) || '';
  const rows = await db.getAllAsync<{
    id: string;
    operation_type: string;
    payload: string;
    created_at: string;
  }>(
    `SELECT id, operation_type, payload, created_at FROM sync_outbox
     WHERE status IN ('PENDING','SYNCING','FAILED')
       AND farm_id = ? AND COALESCE(user_id, '') IN (?, '')
     ORDER BY status = 'FAILED', created_at ASC LIMIT 50`,
    farmId,
    userId
  );
  if (!rows.length) return { pushed: 0, results: [] as any[] };

  const now = new Date().toISOString();
  for (const row of rows) {
    await db.runAsync(
      `UPDATE sync_outbox SET status = 'SYNCING', updated_at = ? WHERE id = ?`,
      now,
      row.id
    );
  }

  const operations = rows.map((row) => ({
    client_operation_id: row.id,
    operation_type: row.operation_type,
    payload: JSON.parse(row.payload),
    client_created_at: row.created_at,
  }));

  const response = await syncPush(operations);
  for (const result of response.results) {
    const status = result.status as SyncStatus;
    await db.runAsync(
      `UPDATE sync_outbox SET status = ?, error_message = ?, updated_at = ? WHERE id = ?`,
      status,
      result.error_message || '',
      new Date().toISOString(),
      result.client_operation_id
    );
  }
  return { pushed: rows.length, results: response.results };
}

export async function runFullSync() {
  const net = await NetInfo.fetch();
  if (!net.isConnected) {
    throw new Error('Hors ligne — sync impossible pour le moment.');
  }
  const push = await pushOutbox();
  await pullAndCache();
  await setMeta('last_sync_at', new Date().toISOString());
  return push;
}

export async function getCachedAnimals() {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  return db.getAllAsync(
    'SELECT * FROM animals_cache WHERE farm_id = ? ORDER BY internal_id',
    farmId
  );
}

/** Femelles présentes d’une espèce laitière, pour la saisie de la traite. */
export async function getCachedDairyFemales(speciesCode: string) {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  return db.getAllAsync<{ id: string; internal_id: string; name: string }>(
    `SELECT id, internal_id, name FROM animals_cache
     WHERE farm_id = ? AND species_code = ? AND sex != 'MALE'
       AND status NOT IN ('SOLD', 'DEAD', 'TRANSFERRED', 'ARCHIVED')
     ORDER BY internal_id`,
    farmId,
    speciesCode
  );
}

export async function getCachedTasks() {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  return db.getAllAsync(
    'SELECT * FROM tasks_cache WHERE farm_id = ? ORDER BY updated_at DESC',
    farmId
  );
}

export async function getCachedBatches(speciesCode?: string) {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  if (speciesCode) {
    return db.getAllAsync<{
      id: string;
      code: string;
      name: string;
      species_code: string;
      current_count: number;
      status: string;
    }>(
      `SELECT * FROM batches_cache
       WHERE farm_id = ? AND species_code = ?
       ORDER BY code`,
      farmId,
      speciesCode
    );
  }
  return db.getAllAsync<{
    id: string;
    code: string;
    name: string;
    species_code: string;
    current_count: number;
    status: string;
  }>('SELECT * FROM batches_cache WHERE farm_id = ? ORDER BY code', farmId);
}

export async function getCachedFeedItems() {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  return db.getAllAsync<{
    id: string;
    code: string;
    name: string;
    unit: string;
    quantity_on_hand: string;
  }>('SELECT * FROM feed_items_cache WHERE farm_id = ? ORDER BY code', farmId);
}

export type CachedInventoryItem = {
  id: string;
  code: string;
  name: string;
  category: string;
  unit: string;
  quantity_on_hand: string;
  alert_threshold: string;
  location: string;
};

export async function getCachedInventoryItems() {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  return db.getAllAsync<CachedInventoryItem>(
    'SELECT * FROM inventory_items_cache WHERE farm_id = ? ORDER BY code',
    farmId
  );
}

export function isLowStock(item: CachedInventoryItem) {
  const qty = Number(item.quantity_on_hand);
  const threshold = Number(item.alert_threshold);
  if (Number.isNaN(qty) || Number.isNaN(threshold)) return false;
  return qty <= threshold;
}

export type CachedPurchaseRequest = {
  id: string;
  number: string;
  category: string;
  status: string;
  notes: string;
  total_estimated_xof: string;
  requested_by: string;
  summary: string;
  created_at: string;
  updated_at: string;
};

export async function getCachedPurchaseRequests(status?: string) {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  if (status) {
    return db.getAllAsync<CachedPurchaseRequest>(
      `SELECT * FROM purchase_requests_cache
       WHERE farm_id = ? AND status = ?
       ORDER BY created_at DESC`,
      farmId,
      status
    );
  }
  return db.getAllAsync<CachedPurchaseRequest>(
    `SELECT * FROM purchase_requests_cache
     WHERE farm_id = ?
     ORDER BY created_at DESC`,
    farmId
  );
}

export async function getCachedBuildings() {
  const db = await getDb();
  const farmId = (await getMeta('farm_id')) || '';
  return db.getAllAsync<{
    id: string;
    code: string;
    name: string;
    building_type: string;
  }>('SELECT * FROM buildings_cache WHERE farm_id = ? ORDER BY code', farmId);
}

export async function getEggsPerTray(): Promise<number> {
  const raw = await getMeta('eggs_per_tray');
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 30;
}
