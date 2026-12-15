import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  TextInput,
  StyleSheet,
  Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { enqueueOperation, getCachedTasks } from '../sync';
import { KeyboardModalShell } from '../keyboard';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type TaskRow = {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  due_at: string | null;
};

function statusMeta(status: string) {
  if (status === 'COMPLETED') return { label: 'OK', tone: 'ok' as const };
  if (status === 'IN_PROGRESS') return { label: 'En cours', tone: 'warn' as const };
  if (status === 'OVERDUE') return { label: 'Retard', tone: 'danger' as const };
  return { label: 'À faire', tone: 'ok' as const };
}

export function TasksScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const [tasks, setTasks] = useState<TaskRow[]>([]);
  const [title, setTitle] = useState('');
  const [selected, setSelected] = useState<TaskRow | null>(null);
  const [filter, setFilter] = useState<'OPEN' | 'ALL'>('OPEN');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setTasks((await getCachedTasks()) as TaskRow[]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const visible = useMemo(() => {
    if (filter === 'ALL') return tasks;
    return tasks.filter((t) => t.status !== 'COMPLETED');
  }, [tasks, filter]);

  const createTask = async () => {
    if (!title.trim()) return;
    setBusy(true);
    try {
      await enqueueOperation('CREATE_TASK', {
        title: title.trim(),
        priority: 'MEDIUM',
        description: 'Créée depuis mobile',
        status: 'TODO',
      });
      setTitle('');
      Alert.alert('Tâche locale', 'Ajoutée en file de sync (PENDING).');
      await load();
    } finally {
      setBusy(false);
    }
  };

  const updateStatus = async (taskId: string, status: string, note: string) => {
    setBusy(true);
    try {
      await enqueueOperation('UPDATE_TASK_STATUS', {
        task_id: taskId,
        status,
        note,
      });
      setSelected(null);
      Alert.alert('Mise à jour locale', `${status} — en file PENDING.`);
      await load();
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>

<View style={styles.filters}>
        <Pressable
          style={[
            styles.filterChip,
            filter === 'OPEN' && {
              borderColor: theme.accent,
              backgroundColor: theme.soft,
            },
          ]}
          onPress={() => setFilter('OPEN')}
        >
          <Text
            style={[
              styles.filterText,
              filter === 'OPEN' && { color: theme.accent },
            ]}
          >
            Ouvertes
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.filterChip,
            filter === 'ALL' && {
              borderColor: theme.accent,
              backgroundColor: theme.soft,
            },
          ]}
          onPress={() => setFilter('ALL')}
        >
          <Text
            style={[
              styles.filterText,
              filter === 'ALL' && { color: theme.accent },
            ]}
          >
            Toutes
          </Text>
        </Pressable>
      </View>

      <View style={styles.row}>
        <TextInput
          style={styles.input}
          placeholder="Nouvelle tâche terrain"
          placeholderTextColor={colors.muted}
          value={title}
          onChangeText={setTitle}
        />
        <Pressable style={styles.add} onPress={createTask} disabled={busy}>
          <Text style={styles.addText}>+</Text>
        </Pressable>
      </View>

      <FlatList
        data={visible}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <Text style={styles.empty}>Aucune tâche — synchronisez ou créez-en une.</Text>
        }
        renderItem={({ item }) => {
          const meta = statusMeta(item.status);
          return (
            <Pressable style={styles.card} onPress={() => setSelected(item)}>
              <View style={styles.cardRow}>
                <View style={styles.cardMeta}>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.sub}>
                    {item.priority || 'MEDIUM'}
                    {item.due_at ? ` · ${String(item.due_at).slice(0, 16)}` : ''}
                  </Text>
                </View>
                <Badge label={meta.label} tone={meta.tone} />
              </View>
            </Pressable>
          );
        }}
      />

      <KeyboardModalShell
        visible={!!selected}
        onClose={() => setSelected(null)}
      >
              <Text style={styles.sheetTitle}>{selected?.title}</Text>
              <Text style={styles.pageSub}>
                {selected ? statusMeta(selected.status).label : ''} ·{' '}
                {selected?.priority || 'MEDIUM'}
              </Text>
              {!!selected?.description && (
                <Text style={styles.desc}>{selected.description}</Text>
              )}
              {!!selected?.due_at && (
                <Text style={styles.sub}>Échéance : {String(selected.due_at)}</Text>
              )}

              {selected && selected.status !== 'COMPLETED' && (
                <>
                  {selected.status === 'TODO' && (
                    <PrimaryButton
                      label="Démarrer"
                      onPress={() =>
                        updateStatus(
                          selected.id,
                          'IN_PROGRESS',
                          'Démarrée sur le terrain'
                        )
                      }
                      busy={busy}
                    />
                  )}
                  <View style={{ height: 8 }} />
                  <PrimaryButton
                    label="Marquer terminée"
                    onPress={() =>
                      updateStatus(
                        selected.id,
                        'COMPLETED',
                        'Terminée sur le terrain'
                      )
                    }
                    busy={busy}
                  />
                </>
              )}
              <Pressable onPress={() => setSelected(null)} style={{ marginTop: 14 }}>
                <Text style={styles.cancel}>Fermer</Text>
              </Pressable>
      </KeyboardModalShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  pageSub: { color: colors.muted, marginBottom: 12, marginTop: 2 },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  filterChip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterText: { fontWeight: '700', color: colors.muted, fontSize: 13 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  input: {
    flex: 1,
    backgroundColor: colors.greenMist,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
  },
  add: {
    width: 52,
    borderRadius: radius.md,
    backgroundColor: colors.greenPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { color: '#fff', fontSize: 26, fontWeight: '700' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadow.soft,
  },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardMeta: { flex: 1 },
  title: { fontWeight: '700', color: colors.ink, fontSize: 15 },
  sub: { color: colors.muted, marginTop: 4, fontSize: 13 },
  desc: {
    color: colors.ink,
    lineHeight: 20,
    marginBottom: 12,
    marginTop: 4,
  },
  empty: { textAlign: 'center', color: colors.muted, marginTop: 32 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  modalBackdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: 18,
    maxHeight: '70%',
  },
  sheetTitle: { fontWeight: '800', fontSize: 18, color: colors.ink },
  cancel: { textAlign: 'center', color: colors.danger, fontWeight: '600' },
});
