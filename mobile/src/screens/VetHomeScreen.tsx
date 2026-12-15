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
import { getCachedAnimals, pendingCount, runFullSync } from '../sync';
import { colors, spacing, themeForRole } from '../theme';
import {
  FirstUseCard,
  HomePrimaryActions,
  HOME_FIRST_TIPS,
} from '../homeUx';
import {
  Badge,
  Card,
  SectionLabel,
} from '../ui';
import {
  ChartCard,
  InsightStat,
  VBarChart,
} from '../viz';
import { useShell } from '../shell/ShellContext';
import { navigateRoleTarget } from '../nav/roleNav';

type TaskRow = {
  id: string;
  title: string;
  status: string;
  priority: string;
  due_at: string | null;
};

function statusBadge(status: string) {
  if (status === 'IN_PROGRESS') return { label: 'En cours', tone: 'warn' as const };
  if (status === 'OVERDUE') return { label: 'Retard', tone: 'danger' as const };
  if (status === 'COMPLETED') return { label: 'OK', tone: 'ok' as const };
  return { label: 'À faire', tone: 'ok' as const };
}

export function VetHomeScreen({ navigation }: any) {
  const { refreshShell, username, roleCode, farmName } = useShell();
  const theme = themeForRole(roleCode || 'VET');
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [animalCount, setAnimalCount] = useState(0);
  const [sickCount, setSickCount] = useState(0);
  const [tasks, setTasks] = useState<TaskRow[]>([]);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);

    const animals = await getCachedAnimals();
    setAnimalCount(animals.length);
    setSickCount(
      animals.filter(
        (a: any) => a.status === 'SICK' || a.status === 'QUARANTINE'
      ).length
    );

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
  const greet = username ? `Bonjour, ${username}` : 'Espace sanitaire';

  const loadChart = useMemo(
    () => [
      {
        label: 'Tâches',
        value: tasks.length,
        color: theme.accent,
      },
      {
        label: 'Fiches',
        value: animalCount,
        color: colors.greenPrimary,
      },
      {
        label: 'À risque',
        value: sickCount,
        color: colors.danger,
      },
    ],
    [tasks.length, animalCount, sickCount, theme.accent]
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
        roleKey="vet"
        title={HOME_FIRST_TIPS.vet.title}
        tips={HOME_FIRST_TIPS.vet.tips}
        accent={theme.accent}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.insightRow}>
        <InsightStat
          label="Tâches"
          value={tasks.length}
          hint="Ouvertes aujourd’hui"
          tone={tasks.length > 0 ? 'warn' : 'ok'}
          barPct={Math.min(100, tasks.length * 18)}
          onPress={() => go({ kind: 'tab', name: 'Tasks' })}
        />
        <InsightStat
          label="À risque"
          value={sickCount}
          hint={`${animalCount} fiches`}
          tone={sickCount > 0 ? 'danger' : 'ok'}
          barPct={
            animalCount > 0
              ? Math.round((sickCount / animalCount) * 100)
              : 0
          }
          onPress={() => go({ kind: 'tab', name: 'Animals' })}
        />
      </View>

      <ChartCard
        title="Charge sanitaire"
        subtitle="Tâches · fiches · animaux à risque"
      >
        <VBarChart data={loadChart} showValues maxHeight={72} />
      </ChartCard>

      <HomePrimaryActions
        actions={[
          {
            key: 'health',
            label: 'Nouvel acte santé',
            onPress: () => go({ kind: 'tab', name: 'Health' }),
          },
          {
            key: 'animals',
            label: 'Animaux à risque',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Animals' }),
          },
          {
            key: 'tasks',
            label: 'Mes tâches',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Tasks' }),
          },
        ]}
      />

      <SectionLabel label="Tâches sanitaires" />
      {tasks.length === 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Aucune tâche ouverte</Text>
          <Text style={styles.cardSub}>
            Les tâches sanitaires apparaîtront ici après sync.
          </Text>
        </Card>
      ) : (
        tasks.map((t) => {
          const b = statusBadge(t.status);
          return (
            <Card
              key={t.id}
              onPress={() => go({ kind: 'tab', name: 'Tasks' })}
            >
              <View style={styles.taskRow}>
                <View style={styles.taskMeta}>
                  <Text style={styles.cardTitle}>{t.title}</Text>
                  <Text style={styles.cardSub}>
                    {t.priority || 'MEDIUM'}
                    {t.due_at ? ` · ${String(t.due_at).slice(0, 10)}` : ''}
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
  container: {
    padding: spacing.xl,
    backgroundColor: colors.bg,
    flexGrow: 1,
    gap: 10,
  },
  row: { flexDirection: 'row', gap: 8, marginBottom: 4, flexWrap: 'wrap' },
  greetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 8,
  },
  msg: { color: colors.greenDeep, fontWeight: '600' },
  insightRow: { flexDirection: 'row', gap: 8 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskMeta: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
});
