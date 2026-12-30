// File d'attente hors ligne (sync_outbox) : node --test tests/
// sync.ts et db.ts réels ; SQLite (node:sqlite), réseau et serveur simulés.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const shimUrl = (f) => pathToFileURL(join(here, 'shims', f)).href;

// sync.ts et db.ts sont transpilés tels quels ; seules leurs dépendances
// natives (SQLite, coffre, réseau) et le client serveur sont remplacés.
const replacements = {
  'expo-sqlite': shimUrl('expo-sqlite.mjs'),
  'react-native': shimUrl('react-native.mjs'),
  'expo-secure-store': shimUrl('expo-secure-store.mjs'),
  '@react-native-community/netinfo': shimUrl('netinfo.mjs'),
  './api': shimUrl('api.mjs'),
  './autoSync': shimUrl('autoSync.mjs'),
  './db': './db.mjs',
};
const outDir = mkdtempSync(join(tmpdir(), 'fm-outbox-'));
for (const name of ['db', 'sync']) {
  const source = readFileSync(join(here, '..', 'src', name + '.ts'), 'utf8');
  let js = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  js = js.replace(/(from\s+|import\()(['"])([^'"]+)\2/g, (m, pre, q, spec) =>
    spec in replacements ? `${pre}${q}${replacements[spec]}${q}` : m
  );
  writeFileSync(join(outDir, name + '.mjs'), js);
}
const sync = await import(pathToFileURL(join(outDir, 'sync.mjs')).href);
const { getDb, setMeta } = await import(pathToFileURL(join(outDir, 'db.mjs')).href);
const { server } = await import(shimUrl('api.mjs'));
const { net } = await import(shimUrl('netinfo.mjs'));

async function reset() {
  const db = await getDb();
  await db.runAsync('DELETE FROM sync_outbox');
  await setMeta('farm_id', 'farm-1');
  await setMeta('user_id', 'user-1');
  server.calls.length = 0;
  server.push = async (ops) => ({
    results: ops.map((o) => ({ client_operation_id: o.client_operation_id, status: 'SYNCED' })),
  });
  net.isConnected = true;
}

beforeEach(reset);

const statuses = async () =>
  Object.fromEntries((await sync.listOutbox()).map((r) => [r.id, r.status]));

test('une saisie hors ligne est gardée en attente avec son contenu', async () => {
  const id = await sync.enqueueOperation('EGG_COLLECTION', { batch: 'b1', quantity: 120 });
  const rows = await sync.listOutbox();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].id, id);
  assert.equal(rows[0].status, 'PENDING');
  assert.deepEqual(JSON.parse(rows[0].payload), { batch: 'b1', quantity: 120 });
  assert.equal(await sync.pendingCount(), 1);
});

test('sans réseau, la synchronisation refuse et ne perd rien', async () => {
  await sync.enqueueOperation('EGG_COLLECTION', { quantity: 10 });
  net.isConnected = false;
  await assert.rejects(sync.runFullSync(), /Hors ligne/);
  assert.equal(server.calls.length, 0);
  assert.equal(await sync.pendingCount(), 1);
});

test('au retour du réseau, tout part dans l’ordre de saisie et passe à SYNCED', async () => {
  const a = await sync.enqueueOperation('EGG_COLLECTION', { n: 1 });
  await new Promise((r) => setTimeout(r, 5));
  const b = await sync.enqueueOperation('FEED_ISSUE', { n: 2 });
  const res = await sync.pushOutbox();
  assert.equal(res.pushed, 2);
  assert.deepEqual(server.calls[0].map((o) => o.client_operation_id), [a, b]);
  assert.equal(server.calls[0][0].operation_type, 'EGG_COLLECTION');
  assert.deepEqual(await statuses(), { [a]: 'SYNCED', [b]: 'SYNCED' });
  assert.equal(await sync.pendingCount(), 0);
});

test('un envoi coupé (erreur réseau) reste à renvoyer avec le même identifiant', async () => {
  const id = await sync.enqueueOperation('EGG_COLLECTION', { n: 1 });
  server.push = async () => {
    throw new Error('Network request failed');
  };
  await assert.rejects(sync.pushOutbox());
  assert.equal((await statuses())[id], 'SYNCING');
  assert.equal(await sync.pendingCount(), 1);

  server.push = async (ops) => ({
    results: ops.map((o) => ({ client_operation_id: o.client_operation_id, status: 'SYNCED' })),
  });
  await sync.pushOutbox();
  // Même client_operation_id : le serveur dédoublonne, aucune double saisie.
  assert.equal(server.calls[1][0].client_operation_id, id);
  assert.equal((await statuses())[id], 'SYNCED');
});

test('un refus du serveur garde le message et passe après les nouvelles saisies', async () => {
  const bad = await sync.enqueueOperation('EGG_COLLECTION', { n: -1 });
  server.push = async (ops) => ({
    results: ops.map((o) => ({
      client_operation_id: o.client_operation_id,
      status: 'FAILED',
      error_message: 'Quantité invalide',
    })),
  });
  await sync.pushOutbox();
  const row = (await sync.listOutbox()).find((r) => r.id === bad);
  assert.equal(row.status, 'FAILED');
  assert.equal(row.error_message, 'Quantité invalide');

  await new Promise((r) => setTimeout(r, 5));
  const good = await sync.enqueueOperation('EGG_COLLECTION', { n: 5 });
  server.push = async (ops) => ({
    results: ops.map((o) => ({ client_operation_id: o.client_operation_id, status: 'SYNCED' })),
  });
  await sync.pushOutbox();
  assert.deepEqual(server.calls.at(-1).map((o) => o.client_operation_id), [good, bad]);
});

test('deux synchronisations simultanées ne font qu’un seul envoi', async () => {
  await sync.enqueueOperation('EGG_COLLECTION', { n: 1 });
  let release;
  server.push = (ops) =>
    new Promise((r) => {
      release = () =>
        r({ results: ops.map((o) => ({ client_operation_id: o.client_operation_id, status: 'SYNCED' })) });
    });
  const p1 = sync.pushOutbox();
  const p2 = sync.pushOutbox();
  assert.equal(p1, p2);
  await new Promise((r) => setTimeout(r, 20));
  release();
  await p1;
  assert.equal(server.calls.length, 1);
});

test('les saisies d’une autre ferme ou d’un autre utilisateur ne partent pas', async () => {
  await sync.enqueueOperation('EGG_COLLECTION', { n: 1 });
  await setMeta('farm_id', 'farm-2');
  const other = await sync.enqueueOperation('EGG_COLLECTION', { n: 2 });
  await sync.pushOutbox();
  assert.deepEqual(server.calls[0].map((o) => o.client_operation_id), [other]);

  await setMeta('farm_id', 'farm-1');
  await setMeta('user_id', 'user-2');
  server.calls.length = 0;
  await sync.pushOutbox();
  assert.equal(server.calls.length, 0, 'la saisie de user-1 attend sa reconnexion');
});

test('un conflit signalé par le serveur sort de la file', async () => {
  const id = await sync.enqueueOperation('ANIMAL_UPDATE', { n: 1 });
  server.push = async (ops) => ({
    results: ops.map((o) => ({ client_operation_id: o.client_operation_id, status: 'CONFLICT', error_message: 'Modifié ailleurs' })),
  });
  await sync.pushOutbox();
  assert.equal((await statuses())[id], 'CONFLICT');
  assert.equal(await sync.pendingCount(), 0);
});

test('la traite propose seulement les femelles présentes de l’espèce', async () => {
  const animal = (id, extra) => ({ id, internal_id: id, name: '', species_code: 'CATTLE', sex: 'FEMALE', status: 'ACTIVE', ...extra });
  server.pull = async () => ({
    farm_id: 'farm-1',
    animals: [
      animal('BOV-001'),
      animal('BOV-002', { sex: 'MALE' }),
      animal('BOV-003', { status: 'SOLD' }),
      animal('CAP-001', { species_code: 'GOAT' }),
    ],
  });
  await sync.pullAndCache();
  assert.deepEqual((await sync.getCachedDairyFemales('CATTLE')).map((a) => a.id), ['BOV-001']);
  assert.deepEqual((await sync.getCachedDairyFemales('GOAT')).map((a) => a.id), ['CAP-001']);
});

test('le coursier enlève puis livre sans réseau, dans l’ordre', async () => {
  await setMeta('role_code', 'COURIER');
  server.list = [
    {
      id: 'm1',
      status: 'ASSIGNED',
      lines: [{ id: 'l1', quantity_planned: '300', quantity_picked_up: '0' }],
    },
  ];
  server.pull = async () => ({ farm_id: 'farm-1' });
  await sync.pullAndCache();
  server.push = async () => {
    throw new Error('hors ligne');
  };
  await sync.enqueueOperation('MISSION_PICKUP', {
    mission: 'm1',
    lines: [{ id: 'l1', quantity_picked_up: 290 }],
  });
  let [mission] = await sync.getCachedMissions();
  assert.equal(mission.status, 'PICKED_UP');
  assert.equal(mission.lines[0].quantity_picked_up, 290);

  await sync.enqueueOperation('MISSION_DELIVER', {
    mission: 'm1',
    lines: [{ id: 'l1', quantity_delivered: 280, quantity_lost: 4 }],
    cash_collected_xof: 28000,
  });
  [mission] = await sync.getCachedMissions();
  assert.equal(mission.status, 'DELIVERED');
  assert.equal(mission.lines[0].quantity_returned, 6);

  // Un refus du serveur rend la mission à son état réel.
  server.push = async (ops) => ({
    results: ops.map((o) => ({ client_operation_id: o.client_operation_id, status: 'FAILED', error_message: 'Mission annulée' })),
  });
  await sync.pushOutbox();
  assert.equal((await sync.getCachedMissions())[0].status, 'ASSIGNED');
  await setMeta('role_code', '');
});
