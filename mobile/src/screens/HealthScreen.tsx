import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  Pressable,
  TextInput,
  StyleSheet,
  Alert,
} from 'react-native';
import { FormScroll } from '../keyboard';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchHealthCalendar, fetchHealthReminders } from '../api';
import { enqueueOperation, getCachedAnimals, getCachedBatches } from '../sync';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type Mode = 'report' | 'calendar';

const SEVERITIES = [
  { value: 'LOW', label: 'Faible' },
  { value: 'MEDIUM', label: 'Moyenne' },
  { value: 'HIGH', label: 'Élevée' },
] as const;

const RECORD_TYPES = [
  { value: 'TREATMENT', label: 'Traitement' },
  { value: 'VACCINATION', label: 'Vaccination' },
  { value: 'OBSERVATION', label: 'Observation' },
  { value: 'DISEASE', label: 'Maladie' },
  { value: 'CONSULTATION', label: 'Consultation' },
] as const;

export function HealthScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'VET');
  const isVet = roleCode === 'VET';
  const [mode, setMode] = useState<Mode>('report');
  const [animals, setAnimals] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [animalId, setAnimalId] = useState('');
  const [batchHint, setBatchHint] = useState('');
  const [observation, setObservation] = useState('');
  const [severity, setSeverity] = useState<(typeof SEVERITIES)[number]['value']>(
    'MEDIUM'
  );
  const [advanced, setAdvanced] = useState(isVet);
  const [recordType, setRecordType] = useState('TREATMENT');
  const [diagnosis, setDiagnosis] = useState('');
  const [medication, setMedication] = useState('');
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(true);
  const [calendarItems, setCalendarItems] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [period, setPeriod] = useState('');

  const loadBase = useCallback(async () => {
    const a = (await getCachedAnimals()) as Array<{ id: string }>;
    setAnimals(a);
    setBatches(await getCachedBatches());
    setAnimalId((prev) => prev || (a[0]?.id ?? ''));
  }, []);

  const loadCalendar = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setCalendarItems([]);
      setReminders([]);
      return;
    }
    const today = new Date();
    const from = new Date(today);
    from.setDate(1);
    const to = new Date(today);
    to.setDate(to.getDate() + 45);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    try {
      const [cal, rem] = await Promise.all([
        fetchHealthCalendar(iso(from), iso(to)),
        fetchHealthReminders(45),
      ]);
      setCalendarItems(cal.results || []);
      setPeriod(`${cal.period_start} → ${cal.period_end}`);
      setReminders(rem);
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Calendrier indisponible');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadBase();
      if (mode === 'calendar') loadCalendar();
    }, [loadBase, loadCalendar, mode])
  );

  const saveObservation = async () => {
    if (!animalId) {
      Alert.alert('Animal requis', 'Choisissez un animal (sync d’abord).');
      return;
    }
    const note = observation.trim();
    if (!note) {
      Alert.alert('Observation', 'Décrivez ce que vous avez vu.');
      return;
    }
    setBusy(true);
    try {
      const sev =
        SEVERITIES.find((s) => s.value === severity)?.label || severity;
      const full = [
        `[Gravité: ${sev}]`,
        batchHint ? `[Lot/lieu: ${batchHint}]` : '',
        note,
      ]
        .filter(Boolean)
        .join(' ');
      await enqueueOperation('CREATE_ANIMAL_OBSERVATION', {
        animal_id: animalId,
        observation: full,
      });
      Alert.alert(
        'Signalement enregistré',
        'Observation en file PENDING — sync à la reconnexion.'
      );
      setObservation('');
      setBatchHint('');
      setSeverity('MEDIUM');
    } finally {
      setBusy(false);
    }
  };

  const saveAdvanced = async () => {
    if (!animalId) {
      Alert.alert('Animal requis', 'Choisissez un animal.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_HEALTH_RECORD', {
        animal_id: animalId,
        record_type: recordType,
        diagnosis: diagnosis.trim(),
        medication: medication.trim(),
        symptoms: '',
        observations: observation.trim(),
        next_action_at: null,
        recorded_at: new Date().toISOString().slice(0, 10),
      });
      Alert.alert(
        'Acte enregistré',
        'Acte sanitaire en file PENDING — sync à la reconnexion.'
      );
      setDiagnosis('');
      setMedication('');
      setObservation('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScroll contentContainerStyle={styles.container}>

<View style={styles.seg}>
        <Pressable
          style={[
            styles.segBtn,
            mode === 'report' && {
              borderColor: theme.accent,
              backgroundColor: theme.soft,
            },
          ]}
          onPress={() => setMode('report')}
        >
          <Text
            style={[
              styles.segText,
              mode === 'report' && { color: theme.accent },
            ]}
          >
            Signalement
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.segBtn,
            mode === 'calendar' && {
              borderColor: theme.accent,
              backgroundColor: theme.soft,
            },
          ]}
          onPress={() => {
            setMode('calendar');
            loadCalendar();
          }}
        >
          <Text
            style={[
              styles.segText,
              mode === 'calendar' && { color: theme.accent },
            ]}
          >
            Calendrier
          </Text>
        </Pressable>
      </View>

      {mode === 'calendar' ? (
        <View>
          <Text style={styles.calSub}>
            {online
              ? period || 'Chargement…'
              : 'Hors ligne — reconnectez-vous'}
          </Text>
          <Text style={styles.section}>Rappels (45 j)</Text>
          {reminders.length === 0 ? (
            <Text style={styles.empty}>Aucun rappel prochain.</Text>
          ) : (
            reminders.map((r) => (
              <View key={r.id} style={styles.calCard}>
                <View style={styles.calRow}>
                  <Text style={styles.calTitle}>
                    {r.diagnosis || r.medication || r.record_type}
                  </Text>
                  <Badge
                    label={r.next_action_at || '—'}
                    tone="warn"
                  />
                </View>
                <Text style={styles.calMeta}>
                  {r.animal_internal_id || r.animal || 'Animal'} ·{' '}
                  {r.validation_status || ''}
                </Text>
              </View>
            ))
          )}
          <Text style={styles.section}>Échéances calendrier</Text>
          {calendarItems.length === 0 ? (
            <Text style={styles.empty}>
              Aucune échéance (protocoles / next_action).
            </Text>
          ) : (
            calendarItems.map((item, idx) => (
              <View
                key={`${item.due_date}-${item.label}-${idx}`}
                style={styles.calCard}
              >
                <View style={styles.calRow}>
                  <Text style={styles.calTitle}>{item.label || 'Acte'}</Text>
                  <Badge
                    label={item.due_date || '—'}
                    tone={item.overdue ? 'danger' : 'ok'}
                  />
                </View>
                <Text style={styles.calMeta}>
                  {[item.animal_label, item.batch_label, item.source]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </Text>
              </View>
            ))
          )}
        </View>
      ) : (
        <>
      <View style={styles.panel}>
        <Text style={styles.label}>Animal *</Text>
        {animals.length === 0 ? (
          <Text style={styles.empty}>Aucun animal en cache — synchronisez.</Text>
        ) : (
          animals.slice(0, 40).map((a) => (
            <Pressable
              key={a.id}
              style={[
                styles.chip,
                animalId === a.id && {
                  borderColor: theme.accent,
                  backgroundColor: theme.soft,
                },
              ]}
              onPress={() => setAnimalId(a.id)}
            >
              <Text style={styles.chipText}>
                {a.internal_id}
                {a.name ? ` · ${a.name}` : ''} · {a.status}
              </Text>
            </Pressable>
          ))
        )}

        <Text style={styles.label}>Lieu / lot (opt.)</Text>
        <View style={styles.row}>
          {batches.slice(0, 12).map((b) => (
            <Pressable
              key={b.id}
              style={[
                styles.chip,
                batchHint === b.code && {
                  borderColor: theme.accent,
                  backgroundColor: theme.soft,
                },
              ]}
              onPress={() =>
                setBatchHint((prev) => (prev === b.code ? '' : b.code))
              }
            >
              <Text style={styles.chipText}>{b.code}</Text>
            </Pressable>
          ))}
        </View>
        <TextInput
          style={styles.input}
          placeholder="Ou saisie libre (ex. Poulailler A)"
          placeholderTextColor={colors.muted}
          value={batchHint}
          onChangeText={setBatchHint}
        />

        <Text style={styles.label}>Observation *</Text>
        <TextInput
          style={[styles.input, styles.multiline]}
          placeholder="Ex. boiterie légère, perte d’appétit…"
          placeholderTextColor={colors.muted}
          value={observation}
          onChangeText={setObservation}
          multiline
        />

        <Text style={styles.label}>Gravité</Text>
        <View style={styles.row}>
          {SEVERITIES.map((s) => (
            <Pressable
              key={s.value}
              style={[
                styles.chip,
                severity === s.value && {
                  borderColor: theme.accent,
                  backgroundColor: theme.soft,
                },
              ]}
              onPress={() => setSeverity(s.value)}
            >
              <Text style={styles.chipText}>{s.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <PrimaryButton
        label="Enregistrer hors ligne"
        onPress={saveObservation}
        busy={busy}
        disabled={!animals.length}
      />

      <Pressable style={styles.advancedToggle} onPress={() => setAdvanced((v) => !v)}>
        <Text style={[styles.advancedText, { color: theme.accent }]}>
          {advanced ? '▼' : '▶'} Acte sanitaire avancé (véto / gérant)
        </Text>
      </Pressable>

      {advanced && (
        <View style={styles.panel}>
          <Text style={styles.label}>Type</Text>
          <View style={styles.row}>
            {RECORD_TYPES.map((t) => (
              <Pressable
                key={t.value}
                style={[
                  styles.chip,
                  recordType === t.value && {
                    borderColor: theme.accent,
                    backgroundColor: theme.soft,
                  },
                ]}
                onPress={() => setRecordType(t.value)}
              >
                <Text style={styles.chipText}>{t.label}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            style={styles.input}
            placeholder="Diagnostic"
            placeholderTextColor={colors.muted}
            value={diagnosis}
            onChangeText={setDiagnosis}
          />
          <TextInput
            style={styles.input}
            placeholder="Médicament"
            placeholderTextColor={colors.muted}
            value={medication}
            onChangeText={setMedication}
          />
          <PrimaryButton
            label="Enregistrer l’acte"
            onPress={saveAdvanced}
            busy={busy}
            disabled={!animals.length}
          />
        </View>
      )}
        </>
      )}
    </FormScroll>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  seg: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  segBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  segText: { fontWeight: '700', color: colors.muted },
  calSub: { color: colors.muted, marginBottom: 8, fontSize: 13 },
  section: {
    marginTop: 12,
    marginBottom: 8,
    fontWeight: '800',
    color: colors.ink,
  },
  calCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 10,
    ...shadow.soft,
  },
  calRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    alignItems: 'center',
  },
  calTitle: { flex: 1, fontWeight: '700', color: colors.ink },
  calMeta: { color: colors.muted, marginTop: 4, fontSize: 12 },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 16,
    marginBottom: 14,
    ...shadow.soft,
  },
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
  chipText: { color: colors.ink, fontWeight: '600', fontSize: 13 },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    padding: 12,
    backgroundColor: colors.greenMist,
    marginBottom: 4,
    color: colors.ink,
  },
  multiline: { minHeight: 96, textAlignVertical: 'top' },
  advancedToggle: { marginTop: 8, marginBottom: 10 },
  advancedText: { color: colors.muted, fontWeight: '700' },
});
