import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  enqueueOperation,
  getCachedBatches,
  getCachedFeedItems,
} from '../sync';
import { FormScroll } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import { PrimaryButton } from '../ui';
import { useShell } from '../shell/ShellContext';

export function FeedScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'LIVESTOCK_MANAGER');
  const [batches, setBatches] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [batchId, setBatchId] = useState('');
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const b = await getCachedBatches();
        const i = await getCachedFeedItems();
        setBatches(b);
        setItems(i);
        setBatchId((prev) => prev || (b[0]?.id ?? ''));
        setItemId((prev) => prev || (i[0]?.id ?? ''));
      })();
    }, [])
  );

  const save = async () => {
    if (!batchId || !itemId || !quantity.trim()) {
      Alert.alert('Champs requis', 'Lot, article et quantité sont obligatoires.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_FEED_CONSUMPTION', {
        batch: batchId,
        item: itemId,
        quantity: quantity.trim(),
        notes: notes.trim(),
        consumed_at: new Date().toISOString().slice(0, 10),
      });
      Alert.alert('En file', 'Consommation d’aliment en attente de sync.');
      setQuantity('');
      setNotes('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScroll contentContainerStyle={styles.container}>
      <View style={styles.panel}>
        <Text style={styles.label}>Lot *</Text>
        {batches.length === 0 ? (
          <Text style={styles.empty}>Aucun lot en cache — synchronisez.</Text>
        ) : (
          batches.map((b) => (
            <Pressable
              key={b.id}
              style={[styles.chip, batchId === b.id && styles.chipOn]}
              onPress={() => setBatchId(b.id)}
            >
              <Text style={styles.chipText}>
                {b.code} — {b.name}
              </Text>
            </Pressable>
          ))
        )}

        <Text style={styles.label}>Article aliment *</Text>
        {items.length === 0 ? (
          <Text style={styles.empty}>Aucun article FEED en cache.</Text>
        ) : (
          items.map((i) => (
            <Pressable
              key={i.id}
              style={[styles.chip, itemId === i.id && styles.chipOn]}
              onPress={() => setItemId(i.id)}
            >
              <Text style={styles.chipText}>
                {i.code} — {i.name} ({i.quantity_on_hand} {i.unit})
              </Text>
            </Pressable>
          ))
        )}

        <Text style={styles.label}>Quantité *</Text>
        <TextInput
          style={styles.input}
          keyboardType="decimal-pad"
          value={quantity}
          onChangeText={setQuantity}
          placeholder="ex. 25"
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>Notes</Text>
        <TextInput
          style={styles.input}
          value={notes}
          onChangeText={setNotes}
          placeholderTextColor={colors.muted}
        />
      </View>

      <PrimaryButton
        label="Enregistrer hors ligne"
        onPress={save}
        busy={busy}
        disabled={!batches.length || !items.length}
      />
    </FormScroll>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  pageTitle: { fontSize: 22, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 14, marginTop: 2 },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 14,
  },
  label: {
    fontWeight: '700',
    color: colors.ink,
    marginTop: 10,
    marginBottom: 6,
    fontSize: 13,
  },
  empty: { color: colors.muted, marginBottom: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.greenMist,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  chipOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
  },
  chipText: { color: colors.ink, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 10,
    backgroundColor: colors.greenMist,
    marginBottom: 4,
    color: colors.ink,
  },
});
