import React, { useCallback, useMemo, useState } from 'react';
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
  getCachedBuildings,
  getEggsPerTray,
} from '../sync';
import { FormScroll } from '../keyboard';
import { colors, radius, spacing, themeForRole } from '../theme';
import {
  Panel,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

const GRADES = ['S', 'M', 'L', 'XL', 'REJECT'] as const;

export function EggsScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const [batches, setBatches] = useState<any[]>([]);
  const [buildings, setBuildings] = useState<any[]>([]);
  const [eggsPerTray, setEggsPerTray] = useState(30);
  const [batchId, setBatchId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [trays, setTrays] = useState('');
  const [broken, setBroken] = useState('0');
  const [grade, setGrade] = useState<string>('M');
  const [useAdvancedGrades, setUseAdvancedGrades] = useState(false);
  const [grades, setGrades] = useState<Record<string, string>>({
    S: '',
    M: '',
    L: '',
    XL: '',
    REJECT: '',
  });
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const b = await getCachedBatches('POULTRY');
        setBatches(b);
        setBuildings(await getCachedBuildings());
        setEggsPerTray(await getEggsPerTray());
        setBatchId((prev) => prev || (b[0]?.id ?? ''));
      })();
    }, [])
  );

  const traysN = Number(trays) || 0;
  const brokenN = Number(broken) || 0;
  const gross = traysN * eggsPerTray;
  const net = Math.max(0, gross - brokenN);

  const estimateLabel = useMemo(() => {
    if (!traysN) return '—';
    return `${net} œufs nets (${gross} − ${brokenN} cassés)`;
  }, [traysN, gross, brokenN, net]);

  const save = async () => {
    if (!batchId) {
      Alert.alert('Lot requis', 'Choisissez un lot pondeuses (sync d’abord).');
      return;
    }
    if (traysN <= 0) {
      Alert.alert('Plateaux', 'Indiquez le nombre de plateaux.');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        batch: batchId,
        building: buildingId || null,
        unit_mode: 'TRAY',
        trays_count: traysN,
        broken: brokenN,
        notes: notes.trim(),
        collected_at: new Date().toISOString().slice(0, 10),
      };
      if (useAdvancedGrades) {
        const g: Record<string, number> = {};
        for (const key of GRADES) {
          const n = Number(grades[key]) || 0;
          if (n > 0) g[key] = n;
        }
        if (Object.keys(g).length) payload.grades = g;
      } else if (grade) {
        payload.grades = { [grade]: net };
      }
      await enqueueOperation('CREATE_EGG_COLLECTION', payload);
      Alert.alert(
        'En file',
        `Collecte ~${net} œufs nets — synchronisée à la connexion.`
      );
      setTrays('');
      setBroken('0');
      setNotes('');
      setGrades({ S: '', M: '', L: '', XL: '', REJECT: '' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScroll contentContainerStyle={styles.container}>

<Panel>
        <Text style={styles.label}>Lot pondeuses *</Text>
        {batches.length === 0 ? (
          <Text style={styles.empty}>
            Aucun lot volailles en cache — synchronisez.
          </Text>
        ) : (
          batches.map((b) => (
            <Pressable
              key={b.id}
              style={[styles.chip, batchId === b.id && styles.chipOn]}
              onPress={() => setBatchId(b.id)}
            >
              <Text style={styles.chipText}>
                {b.code} — {b.name} ({b.current_count})
              </Text>
            </Pressable>
          ))
        )}

        <Text style={styles.label}>Poulailler</Text>
        <Pressable
          style={[styles.chip, !buildingId && styles.chipOn]}
          onPress={() => setBuildingId('')}
        >
          <Text style={styles.chipText}>— aucun —</Text>
        </Pressable>
        {buildings.map((b) => (
          <Pressable
            key={b.id}
            style={[styles.chip, buildingId === b.id && styles.chipOn]}
            onPress={() => setBuildingId(b.id)}
          >
            <Text style={styles.chipText}>
              {b.code} — {b.name}
            </Text>
          </Pressable>
        ))}

        <Text style={styles.label}>Plateaux *</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={trays}
          onChangeText={setTrays}
          placeholder="Ex. 8"
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>Œufs cassés</Text>
        <TextInput
          style={styles.input}
          keyboardType="number-pad"
          value={broken}
          onChangeText={setBroken}
          placeholder="0"
          placeholderTextColor={colors.muted}
        />

        <Text style={styles.label}>Calibre (opt.)</Text>
        <View style={styles.row}>
          {(['S', 'M', 'L', 'XL'] as const).map((g) => (
            <Pressable
              key={g}
              style={[styles.chip, !useAdvancedGrades && grade === g && styles.chipOn]}
              onPress={() => {
                setUseAdvancedGrades(false);
                setGrade(g);
              }}
            >
              <Text style={styles.chipText}>{g}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.estimate}>
          Estimation nette :{' '}
          <Text style={styles.estimateStrong}>{estimateLabel}</Text>
        </Text>

        <Pressable
          style={styles.check}
          onPress={() => setUseAdvancedGrades((v) => !v)}
        >
          <Text style={styles.chipText}>
            {useAdvancedGrades ? '☑' : '☐'} Répartition détaillée par calibre
          </Text>
        </Pressable>
        {useAdvancedGrades &&
          GRADES.map((g) => (
            <View key={g} style={styles.gradeRow}>
              <Text style={styles.gradeLabel}>{g}</Text>
              <TextInput
                style={[styles.input, styles.gradeInput]}
                keyboardType="number-pad"
                value={grades[g]}
                onChangeText={(t) =>
                  setGrades((prev) => ({ ...prev, [g]: t }))
                }
              />
            </View>
          ))}

        <Text style={styles.label}>Notes</Text>
        <TextInput
          style={styles.input}
          value={notes}
          onChangeText={setNotes}
          placeholderTextColor={colors.muted}
        />
      </Panel>

      <PrimaryButton
        label="Enregistrer la collecte"
        onPress={save}
        busy={busy}
        disabled={!batches.length}
      />
    </FormScroll>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  label: {
    fontWeight: '700',
    color: colors.inkSoft,
    marginTop: 10,
    marginBottom: 6,
    fontSize: 13,
  },
  empty: { color: colors.muted, marginBottom: 8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: 10,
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
    borderRadius: radius.md,
    padding: 12,
    backgroundColor: colors.greenMist,
    marginBottom: 4,
    color: colors.ink,
  },
  estimate: {
    marginTop: 14,
    color: colors.muted,
    fontSize: 14,
    backgroundColor: colors.greenMist,
    borderRadius: radius.md,
    padding: 12,
  },
  estimateStrong: { color: colors.greenDeep, fontWeight: '800' },
  check: { marginVertical: 10 },
  gradeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 4,
  },
  gradeLabel: { width: 56, fontWeight: '700', color: colors.ink },
  gradeInput: { flex: 1 },
});
