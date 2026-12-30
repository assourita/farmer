import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  Banner,
  blockStyles,
  BottomBar,
  ListCard,
  ListRow,
  Segmented,
  Tone,
} from '../blocks';
import { Icon, IconName } from '../components/Icon';
import { getMeta } from '../db';
import { useShell } from '../shell/ShellContext';
import { listOutbox, pendingCount, runFullSync } from '../sync';
import { colors } from '../theme';
import { PrimaryButton } from '../ui';

const OPERATIONS: Record<string, { label: string; icon: IconName }> = {
  CREATE_TASK: { label: 'Nouvelle tâche', icon: 'list' },
  UPDATE_TASK_STATUS: { label: 'Suivi de tâche', icon: 'check' },
  CREATE_ANIMAL_OBSERVATION: { label: 'Signalement animal', icon: 'heart' },
  CREATE_HEALTH_RECORD: { label: 'Acte sanitaire', icon: 'heart' },
  CREATE_EGG_COLLECTION: { label: 'Collecte d’œufs', icon: 'egg' },
  CREATE_MILK_COLLECTION: { label: 'Traite du lait', icon: 'milk' },
  CREATE_PURCHASE_REQUEST_DRAFT: { label: 'Besoin matériel', icon: 'cart' },
  CREATE_BATCH_EVENT: { label: 'Événement de lot', icon: 'list' },
  CREATE_FEED_CONSUMPTION: { label: 'Aliment du lot', icon: 'leaf' },
  CREATE_WEIGHT_RECORD: { label: 'Pesée', icon: 'scale' },
  MISSION_PICKUP: { label: 'Enlèvement', icon: 'box' },
  MISSION_DELIVER: { label: 'Livraison', icon: 'truck' },
  MISSION_INCIDENT: { label: 'Incident de livraison', icon: 'alert' },
  CREATE_DAILY_REPORT: { label: 'Rapport du journal', icon: 'file' },
  CREATE_STOCK_MOVEMENT: { label: 'Mouvement de stock', icon: 'box' },
};

const STATUS: Record<string, { label: string; tone: Tone }> = {
  SYNCED: { label: 'Synchronisé', tone: 'ok' },
  SYNCING: { label: 'Envoi…', tone: 'info' },
  PENDING: { label: 'En attente', tone: 'warn' },
  FAILED: { label: 'Échec', tone: 'danger' },
  CONFLICT: { label: 'Conflit', tone: 'danger' },
};

function shortDate(iso?: string | null) {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}/${two(d.getMonth() + 1)} à ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export function OutboxScreen() {
  const { refreshShell } = useShell();
  const [rows, setRows] = useState<Awaited<ReturnType<typeof listOutbox>>>([]);
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [lastSync, setLastSync] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');

  const refresh = useCallback(async () => {
    setRows(await listOutbox());
    setPending(await pendingCount());
    setLastSync(shortDate(await getMeta('last_sync_at')));
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    await refreshShell();
  }, [refreshShell]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const visible = useMemo(
    () => (filter === 'ALL' ? rows : rows.filter((r) => r.status !== 'SYNCED')),
    [rows, filter]
  );

  const syncNow = async () => {
    setBusy(true);
    setError('');
    try {
      await runFullSync();
    } catch (e: any) {
      setError(e?.message || 'Synchronisation échouée');
    } finally {
      await refresh();
      setBusy(false);
    }
  };

  const state: { icon: IconName; tone: string; bg: string; title: string } = busy
    ? { icon: 'sync', tone: colors.info, bg: colors.infoSoft, title: 'Envoi en cours…' }
    : !online
      ? { icon: 'wifiOff', tone: '#B45309', bg: colors.warnSoft, title: 'Pas de réseau' }
      : pending > 0
        ? {
            icon: 'sync',
            tone: '#B45309',
            bg: colors.warnSoft,
            title: `${pending} saisie${pending > 1 ? 's' : ''} en attente`,
          }
        : { icon: 'check', tone: colors.greenPrimary, bg: colors.greenSoft, title: 'Tout est envoyé' };

  return (
    <View style={styles.root}>
      <ScrollView
        contentContainerStyle={blockStyles.content}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} />}
      >
        <View style={styles.hero}>
          <View style={[styles.circle, { backgroundColor: state.bg }]}>
            <Icon name={state.icon} size={30} color={state.tone} />
          </View>
          <Text style={styles.title}>{state.title}</Text>
          <Text style={styles.sub}>
            {online
              ? lastSync
                ? `Dernière synchronisation le ${lastSync}`
                : 'Pas encore synchronisé'
              : 'Vos saisies partiront au retour du réseau.'}
          </Text>
        </View>

        {!!error && <Banner icon="alert" tone="danger" text={error} />}

        <Segmented
          options={[
            { key: 'ACTIVE', label: 'À envoyer' },
            { key: 'ALL', label: 'Toutes' },
          ]}
          value={filter}
          onChange={setFilter}
        />
        <ListCard
          empty={
            filter === 'ACTIVE'
              ? 'Rien en attente.'
              : 'Aucune saisie enregistrée sur ce téléphone.'
          }
        >
          {visible.map((r) => {
            const op = OPERATIONS[r.operation_type];
            const s = STATUS[r.status] || STATUS.PENDING;
            return (
              <ListRow
                key={r.id}
                icon={op?.icon || 'file'}
                tone={s.tone}
                title={op?.label || 'Autre saisie'}
                subtitle={[shortDate(r.created_at), r.error_message]
                  .filter(Boolean)
                  .join(' · ')}
                pill={s.label}
              />
            );
          })}
        </ListCard>
      </ScrollView>
      <BottomBar>
        <PrimaryButton
          label="Synchroniser maintenant"
          onPress={syncNow}
          disabled={!online}
          busy={busy}
        />
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  hero: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 22,
  },
  circle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  title: { color: colors.ink, fontSize: 18, fontWeight: '700', textAlign: 'center' },
  sub: { color: colors.muted, fontSize: 13, marginTop: 4, textAlign: 'center' },
});
