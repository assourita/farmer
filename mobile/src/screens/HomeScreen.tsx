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
import { getDb, getMeta } from '../db';
import { pendingCount, runFullSync } from '../sync';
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

type TaskRow = {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_at: string | null;
};

export function HomeScreen({ navigation }: any) {
  const { refreshShell, username, roleCode } = useShell();
  const theme = themeForRole(roleCode || 'EMPLOYEE');
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [eggsHint, setEggsHint] = useState('—');
  const [eggsPerTray, setEggsPerTray] = useState(30);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);

    const db = await getDb();
    const farmId = await getMeta('farm_id');
    if (farmId) {
      const rows = await db.getAllAsync<TaskRow>(
        `SELECT id, title, status, priority, due_at FROM tasks_cache
         WHERE farm_id = ? AND status != 'COMPLETED'
         ORDER BY due_at IS NULL, due_at ASC LIMIT 5`,
        [farmId]
      );
      setTasks(rows);
    }

    const ept = (await getMeta('eggs_per_tray')) || '30';
    const n = Number(ept) || 30;
    setEggsPerTray(n);
    setEggsHint(`${n} œufs / plateau`);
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
      setMessage(`Sync OK — ${result.pushed} opération(s) envoyée(s).`);
      await refresh();
    } catch (e: any) {
      setMessage(e?.message || 'Sync échouée');
    } finally {
      setBusy(false);
    }
  };

  const syncLabel =
    pending > 0 ? `${pending} en attente` : online ? 'Synchronisé' : 'Hors ligne';

  const greet = username ? `Bonjour, ${username}` : 'Bonjour';

  const statusBadge = (status: string) => {
    if (status === 'IN_PROGRESS')
      return { label: 'En cours', tone: 'warn' as const };
    return { label: 'À faire', tone: 'ok' as const };
  };

  const inProgress = useMemo(
    () => tasks.filter((t) => t.status === 'IN_PROGRESS').length,
    [tasks]
  );
  const todo = Math.max(0, tasks.length - inProgress);

  const loadChart = useMemo(
    () => [
      { label: 'À faire', value: todo, color: theme.accent },
      { label: 'Cours', value: inProgress, color: colors.warn },
      { label: 'Sync', value: pending, color: colors.info },
    ],
    [todo, inProgress, pending, theme.accent]
  );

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
        roleKey="employee"
        title={HOME_FIRST_TIPS.employee.title}
        tips={HOME_FIRST_TIPS.employee.tips}
        accent={theme.accent}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.insightRow}>
        <InsightStat
          label="À faire"
          value={tasks.length}
          hint="Tâches ouvertes"
          tone={tasks.length > 0 ? 'warn' : 'ok'}
          barPct={Math.min(100, tasks.length * 15)}
        />
        <InsightStat
          label="Plateaux"
          value={eggsPerTray}
          hint={eggsHint}
          tone="neutral"
          barPct={Math.min(100, eggsPerTray)}
        />
      </View>

      <ChartCard title="Charge du jour" subtitle="À faire · en cours · modifs hors ligne">
        <VBarChart data={loadChart} showValues maxHeight={64} />
      </ChartCard>

      <HomePrimaryActions
        actions={[
          {
            key: 'tasks',
            label: 'Mes tâches',
            onPress: () => navigation.navigate('Tasks'),
          },
          {
            key: 'eggs',
            label: 'Collecte œufs',
            primary: false,
            onPress: () => navigation.navigate('Eggs'),
          },
          {
            key: 'health',
            label: 'Signalement santé',
            primary: false,
            onPress: () => navigation.navigate('Health'),
          },
        ]}
      />
      <GhostButton
        label={busy ? 'Synchronisation…' : 'Synchroniser'}
        onPress={syncNow}
        disabled={!online || busy}
      />

      <SectionLabel label="Tâches du jour" />
      {tasks.length === 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Aucune tâche en cours</Text>
          <Text style={styles.cardSub}>Tirez pour rafraîchir après sync.</Text>
        </Card>
      ) : (
        tasks.map((t) => {
          const b = statusBadge(t.status);
          return (
            <Card key={t.id} onPress={() => navigation.navigate('Tasks')}>
              <View style={styles.taskRow}>
                <View style={styles.taskMeta}>
                  <Text style={styles.cardTitle}>{t.title}</Text>
                  <Text style={styles.cardSub}>
                    {t.priority || 'MEDIUM'}
                    {t.due_at ? ` · ${t.due_at.slice(0, 10)}` : ''}
                  </Text>
                </View>
                <Badge label={b.label} tone={b.tone} />
              </View>
            </Card>
          );
        })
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
  msg: {
    marginBottom: 8,
    color: colors.greenDeep,
    fontWeight: '600',
  },
  insightRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskMeta: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
});
