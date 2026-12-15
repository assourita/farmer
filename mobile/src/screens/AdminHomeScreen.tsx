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
import { fetchDashboard, fetchFarmMembers } from '../api';
import { pendingCount, runFullSync } from '../sync';
import { colors, spacing } from '../theme';
import {
  FirstUseCard,
  HomePrimaryActions,
  HOME_FIRST_TIPS,
} from '../homeUx';
import {
  Badge,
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

export function AdminHomeScreen({ navigation }: any) {
  const { refreshShell, username, farmName } = useShell();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeMembers, setActiveMembers] = useState(0);
  const [inactiveMembers, setInactiveMembers] = useState(0);
  const [dash, setDash] = useState<any>(null);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setMessage('Configuration admin nécessite une connexion.');
      return;
    }
    try {
      const [members, dashboard] = await Promise.all([
        fetchFarmMembers().catch(() => []),
        fetchDashboard().catch(() => null),
      ]);
      setActiveMembers(members.filter((m: any) => m.is_active).length);
      setInactiveMembers(members.filter((m: any) => !m.is_active).length);
      setDash(dashboard);
      setMessage('');
    } catch (e: any) {
      setMessage(e?.message || 'Chargement impossible');
    }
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

  const greet = username ? `Bonjour, ${username}` : 'Admin de ferme';
  const lowStock = Number(dash?.inventory?.low_stock_count || 0);
  const overdue = Number(dash?.finance?.overdue_tasks || 0);
  const totalMembers = activeMembers + inactiveMembers;

  const teamChart = useMemo(
    () => [
      {
        label: 'Actifs',
        value: activeMembers,
        color: colors.greenPrimary,
      },
      {
        label: 'Inactifs',
        value: inactiveMembers,
        color: colors.muted,
      },
      { label: 'Stocks', value: lowStock, color: colors.warn },
      { label: 'Retard', value: overdue, color: colors.danger },
    ],
    [activeMembers, inactiveMembers, lowStock, overdue]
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
        <Badge label={farmName || 'Ferme'} tone="ok" />
      </View>

      <Text style={styles.greetTitle}>{greet}</Text>

      <FirstUseCard
        roleKey="admin"
        title={HOME_FIRST_TIPS.admin.title}
        tips={HOME_FIRST_TIPS.admin.tips}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.insightRow}>
        <InsightStat
          label="Équipe active"
          value={activeMembers || '—'}
          hint={`${totalMembers} compte(s)`}
          tone="ok"
          barPct={
            totalMembers > 0
              ? Math.round((activeMembers / totalMembers) * 100)
              : 0
          }
        />
        <InsightStat
          label="Alertes"
          value={lowStock + overdue}
          hint="Stocks + retards"
          tone={lowStock + overdue > 0 ? 'warn' : 'ok'}
          barPct={Math.min(100, (lowStock + overdue) * 12)}
        />
      </View>

      <ChartCard
        title="Santé organisation"
        subtitle="Comptes · stocks · tâches en retard"
      >
        <VBarChart data={teamChart} showValues maxHeight={72} />
      </ChartCard>

      <HomePrimaryActions
        actions={[
          {
            key: 'team',
            label: 'Comptes & rôles',
            onPress: () => go({ kind: 'tab', name: 'Team' }),
          },
          {
            key: 'employees',
            label: 'Personnel',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Employees' }),
          },
          {
            key: 'settings',
            label: 'Réglages',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Settings' }),
          },
        ]}
      />
      <GhostButton
        label={busy ? 'Synchronisation…' : 'Synchroniser'}
        onPress={syncNow}
        disabled={!online || busy}
      />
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
});
