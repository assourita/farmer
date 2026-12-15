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
import { enqueueOperation, getCachedAnimals } from '../sync';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import { PrimaryButton } from '../ui';
import { useShell } from '../shell/ShellContext';

export function WeightScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'LIVESTOCK_MANAGER');
  const [animals, setAnimals] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<any | null>(null);
  const [weight, setWeight] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      getCachedAnimals().then(setAnimals);
    }, [])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return animals;
    return animals.filter((a) =>
      `${a.internal_id} ${a.name || ''} ${a.tag_number || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [animals, query]);

  const save = async () => {
    if (!selected || !weight.trim()) return;
    setBusy(true);
    try {
      await enqueueOperation('CREATE_WEIGHT_RECORD', {
        animal_id: selected.id,
        weight_kg: weight.trim(),
        notes: notes.trim(),
        recorded_at: new Date().toISOString().slice(0, 10),
      });
      Alert.alert('En file', 'Pesée en attente de synchronisation.');
      setWeight('');
      setNotes('');
      setSelected(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.search}
        placeholder="Rechercher un animal…"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <Text style={styles.empty}>Aucun animal en cache. Synchronisez.</Text>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => setSelected(item)}>
            <Text style={styles.title}>
              {item.internal_id} · {item.tag_number || '—'}
            </Text>
            <Text style={styles.sub}>
              {item.name || 'Sans nom'} · {item.status}
            </Text>
          </Pressable>
        )}
      />

      <KeyboardModalShell
        visible={!!selected}
        onClose={() => setSelected(null)}
      >
              <Text style={styles.sheetTitle}>
                Pesée — {selected?.internal_id}
              </Text>
              <Text style={styles.label}>Poids (kg) *</Text>
              <TextInput
                style={styles.input}
                placeholder="ex. 42.5"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                value={weight}
                onChangeText={setWeight}
              />
              <Text style={styles.label}>Notes</Text>
              <TextInput
                style={styles.input}
                placeholderTextColor={colors.muted}
                value={notes}
                onChangeText={setNotes}
              />
              <PrimaryButton
                label="Enregistrer hors ligne"
                onPress={save}
                busy={busy}
                disabled={!weight.trim()}
              />
              <Pressable onPress={() => setSelected(null)}>
                <Text style={styles.cancel}>Annuler</Text>
              </Pressable>
      </KeyboardModalShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  pageTitle: { fontSize: 22, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 12, marginTop: 2 },
  search: {
    backgroundColor: colors.greenMist,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 12,
    color: colors.ink,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 14,
    marginBottom: 8,
    borderColor: colors.lineSoft,
    borderWidth: 1,
  },
  title: { fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4 },
  empty: { color: colors.muted, marginTop: 24, textAlign: 'center' },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(23,37,28,0.35)',
  },
  sheet: {
    backgroundColor: colors.greenMist,
    padding: 16,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '70%',
  },
  sheetTitle: { fontWeight: '800', fontSize: 18, marginBottom: 8, color: colors.ink },
  label: {
    fontWeight: '700',
    fontSize: 13,
    color: colors.ink,
    marginBottom: 6,
    marginTop: 4,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 10,
    marginBottom: 10,
    color: colors.ink,
  },
  cancel: { textAlign: 'center', marginTop: 12, color: colors.muted, fontWeight: '600' },
});
