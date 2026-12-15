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
  CachedInventoryItem,
  enqueueOperation,
  getCachedInventoryItems,
} from '../sync';
import { FormScroll } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import { PrimaryButton } from '../ui';
import { useShell } from '../shell/ShellContext';

export function StockIssueScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'STOREKEEPER');
  const [items, setItems] = useState<CachedInventoryItem[]>([]);
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const list = await getCachedInventoryItems();
        setItems(list);
        setItemId((prev) => prev || (list[0]?.id ?? ''));
      })();
    }, [])
  );

  const save = async () => {
    if (!itemId || !quantity.trim()) {
      Alert.alert('Champs requis', 'Article et quantité sont obligatoires.');
      return;
    }
    const qty = Number(quantity.replace(',', '.'));
    if (!qty || qty <= 0) {
      Alert.alert('Quantité', 'Indiquez une quantité positive.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_STOCK_MOVEMENT', {
        item: itemId,
        movement_type: 'OUT',
        quantity: String(qty),
        reason: reason.trim(),
        notes: notes.trim(),
        moved_at: new Date().toISOString(),
      });
      Alert.alert('En file', 'Sortie stock en attente de synchronisation.');
      setQuantity('');
      setReason('');
      setNotes('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScroll contentContainerStyle={styles.container}>
      <View style={styles.panel}>
        <Text style={styles.label}>Article *</Text>
        {items.length === 0 ? (
          <Text style={styles.empty}>Aucun article en cache — synchronisez.</Text>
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
          placeholder="ex. 10"
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>Motif</Text>
        <TextInput
          style={styles.input}
          value={reason}
          onChangeText={setReason}
          placeholder="Usage, bâtiment…"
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
        disabled={!items.length}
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
