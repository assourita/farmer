import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
} from 'react-native';
import { enqueueOperation } from '../sync';
import { FormScroll } from '../keyboard';
import { colors, radius, spacing, themeForRole } from '../theme';
import {
  Panel,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

export function PurchaseDraftScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const isManager = roleCode === 'FARM_MANAGER';
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!description.trim()) {
      Alert.alert('Description', 'Indiquez le matériel demandé.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_PURCHASE_REQUEST_DRAFT', {
        description: description.trim(),
        quantity: quantity || '1',
        unit_price_xof: '0',
        category: 'OTHER',
        notes: (notes.trim() || 'Saisie mobile') + ' [besoin matériel terrain]',
      });
      Alert.alert(
        'Demande enregistrée',
        isManager
          ? 'En file. Après sync, soumettez-la puis approuvez en ligne.'
          : 'En file hors ligne. Après sync : en attente du gérant.'
      );
      setDescription('');
      setQuantity('1');
      setNotes('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScroll contentContainerStyle={styles.container}>

<View style={styles.warn}>
        <Text style={styles.warnText}>
          Hors ligne : saisie puis sync. L’approbation reste réservée au gérant
          en ligne.
        </Text>
      </View>

      <Panel>
        <Text style={styles.label}>Description *</Text>
        <TextInput
          style={styles.input}
          placeholder="Ex. Abreuvoirs, fil de fer…"
          placeholderTextColor={colors.muted}
          value={description}
          onChangeText={setDescription}
        />

        <Text style={styles.label}>Quantité</Text>
        <TextInput
          style={styles.input}
          placeholder="1"
          placeholderTextColor={colors.muted}
          keyboardType="numeric"
          value={quantity}
          onChangeText={setQuantity}
        />

        <Text style={styles.label}>Notes</Text>
        <TextInput
          style={[styles.input, styles.multiline]}
          placeholder="Urgence, lieu…"
          placeholderTextColor={colors.muted}
          value={notes}
          onChangeText={setNotes}
          multiline
        />
      </Panel>

      <PrimaryButton
        label={isManager ? 'Enregistrer la DA' : 'Envoyer la demande'}
        onPress={save}
        busy={busy}
      />
    </FormScroll>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  warn: {
    backgroundColor: colors.warnSoft,
    padding: 12,
    borderRadius: radius.md,
    marginBottom: 12,
  },
  warnText: { color: '#92400e', fontWeight: '600', lineHeight: 18 },
  label: {
    fontWeight: '700',
    color: colors.inkSoft,
    marginBottom: 6,
    marginTop: 8,
    fontSize: 13,
  },
  input: {
    backgroundColor: colors.greenMist,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    paddingHorizontal: 12,
    paddingVertical: 11,
    marginBottom: 4,
    color: colors.ink,
  },
  multiline: { minHeight: 88, textAlignVertical: 'top' },
});
