import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { listOutbox, pendingCount, runFullSync } from '../sync';
import { colors, radius, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

const LABELS: Record<string, string> = {
  CREATE_TASK: 'Création tâche',
  UPDATE_TASK_STATUS: 'Statut tâche',
  CREATE_ANIMAL_OBSERVATION: 'Signalement animal',
  CREATE_HEALTH_RECORD: 'Acte sanitaire',
  CREATE_EGG_COLLECTION: 'Collecte œufs',
  CREATE_PURCHASE_REQUEST_DRAFT: 'Besoin matériel',
  CREATE_BATCH_EVENT: 'Événement lot',
  CREATE_FEED_CONSUMPTION: 'Aliment lot',
  CREATE_WEIGHT_RECORD: 'Pesée',
  CREATE_STOCK_MOVEMENT: 'Mouvement stock',
};

function toneFor(status: string): 'ok' | 'warn' | 'danger' | 'off' {
  if (status === 'SYNCED') return 'ok';
  if (status === 'PENDING' || status === 'SYNCING') return 'warn';
  if (status === 'FAILED' || status === 'CONFLICT') return 'danger';
  return 'off';
}

export function OutboxScreen() {
  const { refreshShell, roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const [rows, setRows] = useState<any[]>([]);
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [filter, setFilter] = useState<'ACTIVE' | 'ALL'>('ACTIVE');

  const refresh = useCallback(async () => {
    setRows(await listOutbox());
    setPending(await pendingCount());
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    await refreshShell();
  }, [refreshShell]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const visible = useMemo(() => {
    if (filter === 'ALL') return rows;
    return rows.filter((r) =>
      ['PENDING', 'SYNCING', 'FAILED', 'CONFLICT'].includes(r.status)
    );
  }, [rows, filter]);

  const syncNow = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await runFullSync();
      setMessage(`Sync OK — ${result.pushed} envoyée(s).`);
      await refresh();
    } catch (e: any) {
      setMessage(e?.message || 'Sync échouée');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>

<View style={styles.filters}>
        <Text
          style={[styles.filter, filter === 'ACTIVE' && styles.filterOn]}
          onPress={() => setFilter('ACTIVE')}
        >
          Actives
        </Text>
        <Text
          style={[styles.filter, filter === 'ALL' && styles.filterOn]}
          onPress={() => setFilter('ALL')}
        >
          Toutes
        </Text>
      </View>

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <PrimaryButton
        label={busy ? 'Synchronisation…' : 'Synchroniser maintenant'}
        onPress={syncNow}
        disabled={!online}
        busy={busy}
      />

      <FlatList
        style={{ marginTop: 14, flex: 1 }}
        data={visible}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {filter === 'ACTIVE'
              ? 'Rien en attente — file à jour.'
              : 'Aucune opération enregistrée.'}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.title}>
                {LABELS[item.operation_type] || item.operation_type}
              </Text>
              <Badge label={item.status} tone={toneFor(item.status)} />
            </View>
            <Text style={styles.sub}>{item.created_at}</Text>
            {!!item.error_message && (
              <Text style={styles.err}>{item.error_message}</Text>
            )}
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  pageTitle: { fontSize: 22, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 10, marginTop: 2 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  filter: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    overflow: 'hidden',
    fontWeight: '700',
    fontSize: 12,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  filterOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
    color: colors.greenDeep,
  },
  msg: { color: colors.greenDeep, fontWeight: '600', marginBottom: 8 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.lineSoft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4, fontSize: 12 },
  err: { color: colors.danger, marginTop: 6 },
  empty: { textAlign: 'center', marginTop: 24, color: colors.muted },
});
