import NetInfo from '@react-native-community/netinfo';
import { AppState, type AppStateStatus, type NativeEventSubscription } from 'react-native';
import { getMeta } from './db';
import { syncInAppNotifications } from './api';
import { pendingCount, runFullSync } from './sync';

type SyncListener = (info: {
  ok: boolean;
  pending: number;
  message?: string;
}) => void;

let started = false;
let inflight: Promise<void> | null = null;
let rerun = false;
let wasOnline = false;
let heartbeat: ReturnType<typeof setInterval> | undefined;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let retryDelay = 0;
let unsubscribeNet: (() => void) | undefined;
let appStateSub: NativeEventSubscription | undefined;
const listeners = new Set<SyncListener>();

const HEARTBEAT_MS = 60_000;
const MAX_RETRY_MS = 60_000;

function isReachable(state: {
  isConnected: boolean | null;
  isInternetReachable: boolean | null;
}) {
  return !!state.isConnected && state.isInternetReachable !== false;
}

function notify(info: { ok: boolean; pending: number; message?: string }) {
  for (const listener of listeners) {
    try {
      listener(info);
    } catch {
      /* ignore listener errors */
    }
  }
}

async function hasSession() {
  const token = await getMeta('access_token');
  return !!token;
}

async function runOnce() {
  if (!(await hasSession())) return;
  const net = await NetInfo.fetch();
  if (!isReachable(net)) {
    wasOnline = false;
    notify({ ok: false, pending: await pendingCount(), message: 'Hors ligne' });
    return;
  }

  try {
    await runFullSync();
    try {
      // Le serveur calcule les alertes de la ferme, pas le coursier.
      if ((await getMeta('role_code')) !== 'COURIER') await syncInAppNotifications();
    } catch {
      /* notifs optionnelles */
    }
    retryDelay = 0;
    clearTimeout(retryTimer);
    notify({
      ok: true,
      pending: await pendingCount(),
      message: 'Synchronisé',
    });
  } catch (e: any) {
    scheduleRetry();
    notify({
      ok: false,
      pending: await pendingCount(),
      message: e?.message || 'Sync échouée',
    });
  }
}

function scheduleRetry() {
  retryDelay = Math.min(MAX_RETRY_MS, retryDelay ? retryDelay * 2 : 2_000);
  clearTimeout(retryTimer);
  retryTimer = setTimeout(() => {
    void requestAutoSync();
  }, retryDelay);
}

/**
 * Demande une sync (coalescée). Déclenchée au réseau, au foreground,
 * après une écriture locale, ou périodiquement.
 */
export function requestAutoSync(): Promise<void> {
  if (inflight) {
    rerun = true;
    return inflight;
  }
  inflight = (async () => {
    try {
      await runOnce();
    } finally {
      inflight = null;
      if (rerun) {
        rerun = false;
        void requestAutoSync();
      }
    }
  })();
  return inflight;
}

export function onAutoSync(listener: SyncListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Démarre l’écoute réseau + app foreground + heartbeat. */
export function startAutoSync() {
  if (started) {
    void requestAutoSync();
    return;
  }
  started = true;

  unsubscribeNet = NetInfo.addEventListener((state) => {
    const online = isReachable(state);
    if (online && !wasOnline) {
      void requestAutoSync();
    }
    wasOnline = online;
  });

  appStateSub = AppState.addEventListener(
    'change',
    (next: AppStateStatus) => {
      if (next === 'active') {
        void requestAutoSync();
      }
    }
  );

  heartbeat = setInterval(() => {
    void requestAutoSync();
  }, HEARTBEAT_MS);

  void NetInfo.fetch().then((state) => {
    wasOnline = isReachable(state);
    if (wasOnline) void requestAutoSync();
  });
}

export function stopAutoSync() {
  started = false;
  unsubscribeNet?.();
  unsubscribeNet = undefined;
  appStateSub?.remove();
  appStateSub = undefined;
  clearInterval(heartbeat);
  heartbeat = undefined;
  clearTimeout(retryTimer);
  retryTimer = undefined;
  retryDelay = 0;
  inflight = null;
  rerun = false;
}
