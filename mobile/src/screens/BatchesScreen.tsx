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
import { enqueueOperation, getCachedBatches } from '../sync';
import { FormScroll } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import { PrimaryButton } from '../ui';
import { useShell } from '../shell/ShellContext';

const EVENT_TYPES = [
  { value: 'DEATH', label: 'Décès' },
  { value: 'ENTRY', label: 'Entrée' },
  { value: 'EXIT', label: 'Sortie' },
  { value: 'BIRTH', label: 'Naissance' },
  { value: 'SALE', label: 'Vente' },
  { value: 'ADJUSTMENT', label: 'Ajustement' },
];

export function BatchesScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'LIVESTOCK_MANAGER');
  const [batches, setBatches] = useState<any[]>([]);
  const [batchId, setBatchId] = useState('');
  const [eventType, setEventType] = useState('DEATH');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const b = await getCachedBatches();
        setBatches(b);
        setBatchId((prev) => prev || (b[0]?.id ?? ''));
      })();
    }, [])
  );

  const selected = batches.find((b) => b.id === batchId);

  const save = async () => {
    if (!batchId) {
      Alert.alert('Lot requis', 'Choisissez un lot.');
      return;
    }
    const qty = Number(quantity);
    if (!qty || qty === 0) {
      Alert.alert('Quantité', 'Indiquez une quantité non nulle.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_BATCH_EVENT', {
        batch: batchId,
        event_type: eventType,
        quantity: Math.abs(qty),
        reason: reason.trim(),
        event_date: new Date().toISOString().slice(0, 10),
      });
      Alert.alert('En file', 'Événement de lot en attente de sync.');
      setQuantity('1');
      setReason('');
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
                {b.code} — {b.name} · {b.current_count} têtes
              </Text>
            </Pressable>
          ))
        )}
        {selected && (
          <Text style={styles.meta}>
            Effectif actuel : {selected.current_count}
          </Text>
        )}

        <Text style={styles.label}>Type d’événement</Text>
        <View style={styles.row}>
          {EVENT_TYPES.map((t) => (
            <Pressable
              key={t.value}
              style={[styles.chip, eventType === t.value && styles.chipOn]}
              onPress={() => setEventType(t.value)}
            >
              <Text style={styles.chipText}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Quantité *</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={quantity}
          onChangeText={setQuantity}
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>Motif</Text>
        <TextInput
          style={styles.input}
          value={reason}
          onChangeText={setReason}
          placeholder="Ex. maladie, transfert…"
          placeholderTextColor={colors.muted}
        />
      </View>

      <PrimaryButton
        label="Enregistrer hors ligne"
        onPress={save}
        busy={busy}
        disabled={!batches.length}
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
  meta: { color: colors.greenDeep, fontWeight: '600', marginBottom: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
