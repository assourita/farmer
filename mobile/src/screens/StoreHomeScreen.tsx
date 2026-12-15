import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  RefreshControl,
  ScrollView,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  getCachedInventoryItems,
  isLowStock,
  pendingCount,
  runFullSync,
} from '../sync';
import { colors, spacing } from '../theme';
import {
  FirstUseCard,
  HomePrimaryActions,
  HOME_FIRST_TIPS,
} from '../homeUx';
import {
  Badge,
  Card,
  GhostButton,
  SectionLabel,
} from '../ui';
import {
  ChartCard,
  InsightStat,
  VBarChart,
} from '../viz';
import { useShell } from '../shell/ShellContext';
import { navigateRoleTarget } from '../nav/roleNav';

export function StoreHomeScreen({ navigation }: any) {
  const { refreshShell, username, farmName } = useShell();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [total, setTotal] = useState(0);
  const [low, setLow] = useState(0);
  const [lowItems, setLowItems] = useState<any[]>([]);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);

    const items = await getCachedInventoryItems();
    setTotal(items.length);
    const lows = items.filter(isLowStock);
    setLow(lows.length);
    setLowItems(lows.slice(0, 5));
  }, [refreshShell]);

  useFocusEffect(
    useCallback(() => {
      refresh();
      const unsub = NetInfo.addEventListener((state) => {
        setOnline(!!state.isConnected);
      });
      return () => unsub();
    }, [refresh])
  );

  const syncNow = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await runFullSync();
      setMessage(`Sync OK — ${result.pushed} opération(s).`);
      await refresh();
    } catch (e: any) {
      setMessage(e?.message || 'Sync échouée');
    } finally {
      setBusy(false);
    }
  };

  const syncLabel =
    pending > 0 ? `${pending} en attente` : online ? 'Synchronisé' : 'Hors ligne';
  const greet = username ? `Bonjour, ${username}` : 'Magasin';
  const okCount = Math.max(0, total - low);

  const stockChart = useMemo(
    () => [
      { label: 'OK', value: okCount, color: colors.greenPrimary },
      { label: 'Bas', value: low, color: colors.warn },
      { label: 'Sync', value: pending, color: colors.info },
    ],
    [okCount, low, pending]
  );

  const go = (target: Parameters<typeof navigateRoleTarget>[1]) =>
    navigateRoleTarget(navigation, target);

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} />}
    >
      <View style={styles.row}>
        <Badge
          label={online ? 'En ligne' : 'Hors ligne'}
          tone={online ? 'ok' : 'off'}
        />
        <Badge
          label={syncLabel}
          tone={pending > 0 ? 'warn' : online ? 'ok' : 'off'}
        />
      </View>

      <Text style={styles.greetTitle}>{greet}</Text>

      <FirstUseCard
        roleKey="store"
        title={HOME_FIRST_TIPS.store.title}
        tips={HOME_FIRST_TIPS.store.tips}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.insightRow}>
        <InsightStat
          label="Articles"
          value={total}
          hint="Catalogue local"
          tone="neutral"
          barPct={Math.min(100, total)}
        />
        <InsightStat
          label="Seuils bas"
          value={low}
          hint={low > 0 ? 'À réapprovisionner' : 'Sous contrôle'}
          tone={low > 0 ? 'warn' : 'ok'}
          barPct={total > 0 ? Math.round((low / total) * 100) : 0}
        />
      </View>

      <ChartCard title="Couverture stock" subtitle="OK vs bas · modifs hors ligne">
        <VBarChart data={stockChart} showValues maxHeight={72} />
      </ChartCard>

      <HomePrimaryActions
        actions={[
          {
            key: 'receive',
            label: 'Réception stock',
            onPress: () => go({ kind: 'tab', name: 'Receive' }),
          },
          {
            key: 'issue',
            label: 'Sortie stock',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Issue' }),
          },
          {
            key: 'stocks',
            label: 'Voir stocks',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Stocks' }),
          },
        ]}
      />
      <GhostButton
        label={busy ? 'Synchronisation…' : 'Synchroniser'}
        onPress={syncNow}
        disabled={!online || busy}
      />

      <SectionLabel label="Stocks bas" />
      {lowItems.length === 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Stock OK</Text>
          <Text style={styles.cardSub}>Aucun seuil bas atteint.</Text>
        </Card>
      ) : (
        lowItems.map((i) => (
          <Card
            key={i.id}
            onPress={() => go({ kind: 'tab', name: 'Stocks' })}
          >
            <View style={styles.taskRow}>
              <View style={styles.taskMeta}>
                <Text style={styles.cardTitle}>
                  {i.code} — {i.name}
                </Text>
                <Text style={styles.cardSub}>
                  {i.quantity_on_hand} {i.unit} · seuil {i.alert_threshold}
                </Text>
              </View>
              <Badge label="Bas" tone="warn" />
            </View>
          </Card>
        ))
      )}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  greetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 8,
  },
  msg: { color: colors.greenDeep, fontWeight: '600', marginBottom: 8 },
  insightRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskMeta: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
});
