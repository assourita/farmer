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
  getCachedAnimals,
  getCachedBatches,
  pendingCount,
  runFullSync,
} from '../sync';
import { colors, spacing, themeForRole } from '../theme';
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

export function LivestockHomeScreen({ navigation }: any) {
  const { refreshShell, username, roleCode } = useShell();
  const theme = themeForRole(roleCode || 'LIVESTOCK_MANAGER');
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [heads, setHeads] = useState(0);
  const [lots, setLots] = useState(0);
  const [animals, setAnimals] = useState(0);
  const [topBatches, setTopBatches] = useState<any[]>([]);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);

    const [batches, cachedAnimals] = await Promise.all([
      getCachedBatches(),
      getCachedAnimals(),
    ]);
    setLots(batches.length);
    setAnimals(cachedAnimals.length);
    setHeads(
      batches.reduce(
        (sum: number, b: any) => sum + Number(b.current_count || 0),
        0
      )
    );
    setTopBatches(batches.slice(0, 5));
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
  const greet = username ? `Bonjour, ${username}` : 'Espace élevage';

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
        roleKey="livestock"
        title={HOME_FIRST_TIPS.livestock.title}
        tips={HOME_FIRST_TIPS.livestock.tips}
        accent={theme.accent}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.insightRow}>
        <InsightStat
          label="Têtes"
          value={heads}
          hint={`${lots} lots`}
          tone="ok"
          barPct={Math.min(100, heads / 2)}
        />
        <InsightStat
          label="Fiches"
          value={animals}
          hint="Animaux individuels"
          tone="neutral"
          barPct={Math.min(100, animals * 4)}
        />
      </View>

      <ChartCard
        title="Cheptel consolidé"
        subtitle="Têtes · lots · fiches"
      >
        <VBarChart
          data={[
            { label: 'Têtes', value: heads, color: theme.accent },
            { label: 'Lots', value: lots, color: colors.warn },
            { label: 'Fiches', value: animals, color: colors.greenPrimary },
          ]}
          showValues
          maxHeight={72}
        />
      </ChartCard>

      <HomePrimaryActions
        actions={[
          {
            key: 'animals',
            label: 'Animaux',
            onPress: () => go({ kind: 'tab', name: 'Animals' }),
          },
          {
            key: 'batches',
            label: 'Lots',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Batches' }),
          },
          {
            key: 'eggs',
            label: 'Collecte œufs',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Eggs' }),
          },
        ]}
      />
      <GhostButton
        label={busy ? 'Synchronisation…' : 'Synchroniser'}
        onPress={syncNow}
        disabled={!online || busy}
      />

      <SectionLabel label="Lots actifs" />
      {topBatches.length === 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Aucun lot en cache</Text>
          <Text style={styles.cardSub}>
            Synchronisez pour charger les lots.
          </Text>
        </Card>
      ) : (
        topBatches.map((b) => (
          <Card
            key={b.id}
            onPress={() => go({ kind: 'tab', name: 'Batches' })}
          >
            <Text style={styles.cardTitle}>
              {b.code} — {b.name}
            </Text>
            <Text style={styles.cardSub}>
              {b.current_count} têtes · {b.species_code} · {b.status}
            </Text>
            <View style={styles.miniTrack}>
              <View
                style={[
                  styles.miniFill,
                  {
                    width: `${Math.min(
                      100,
                      Math.max(
                        6,
                        (Number(b.current_count || 0) / Math.max(1, heads)) *
                          100
                      )
                    )}%`,
                    backgroundColor: theme.accent,
                  },
                ]}
              />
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
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
  miniTrack: {
    marginTop: 8,
    height: 4,
    borderRadius: 99,
    backgroundColor: colors.lineSoft,
    overflow: 'hidden',
  },
  miniFill: { height: 4, borderRadius: 99 },
});
