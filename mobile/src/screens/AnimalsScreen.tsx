import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  Pressable,
  TextInput,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  createAnimal,
  fetchAnimalsOnline,
  fetchSpecies,
} from '../api';
import { getCachedAnimals, getCachedBatches, pullAndCache } from '../sync';
import { KeyboardModalShell } from '../keyboard';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type AnimalRow = {
  id: string;
  internal_id: string;
  tag_number?: string;
  name?: string;
  status?: string;
  sex?: string;
  observations?: string;
  species?: string;
  species_name?: string;
};

type BatchRow = {
  id: string;
  code: string;
  name: string;
  species_code?: string;
  current_count?: number;
  status?: string;
};

const SEXES = [
  { value: 'FEMALE', label: 'Femelle' },
  { value: 'MALE', label: 'Mâle' },
  { value: 'UNKNOWN', label: 'Inconnu' },
];

const STATUSES = [
  { value: 'ACTIVE', label: 'Actif' },
  { value: 'SICK', label: 'Malade' },
  { value: 'QUARANTINE', label: 'Quarantaine' },
];

const CAN_MANAGE = new Set([
  'LIVESTOCK_MANAGER',
  'VET',
  'FARM_MANAGER',
  'ADMIN',
  'OWNER',
]);

export function AnimalsScreen() {
  const navigation = useNavigation<any>();
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'LIVESTOCK_MANAGER');
  const canManage = CAN_MANAGE.has(roleCode || '');
  const [animals, setAnimals] = useState<AnimalRow[]>([]);
  const [batches, setBatches] = useState<BatchRow[]>([]);
  const [species, setSpecies] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [internalId, setInternalId] = useState('');
  const [tagNumber, setTagNumber] = useState('');
  const [name, setName] = useState('');
  const [speciesId, setSpeciesId] = useState('');
  const [sex, setSex] = useState('FEMALE');
  const [status, setStatus] = useState('ACTIVE');
  const [observations, setObservations] = useState('');

  const load = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    setBatches((await getCachedBatches()) as BatchRow[]);
    if (net.isConnected) {
      try {
        const [list, sp] = await Promise.all([
          fetchAnimalsOnline(),
          fetchSpecies().catch(() => []),
        ]);
        setAnimals(list as AnimalRow[]);
        setSpecies(sp);
        setSpeciesId((prev) => prev || (sp[0]?.id ?? ''));
        return;
      } catch {
        // fallback cache
      }
    }
    setAnimals((await getCachedAnimals()) as AnimalRow[]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const filteredAnimals = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return animals;
    return animals.filter((a) => {
      const hay =
        `${a.internal_id} ${a.tag_number || ''} ${a.name || ''} ${a.status || ''} ${a.species_name || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [animals, query]);

  const filteredBatches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return batches;
    return batches.filter((b) => {
      const hay = `${b.code} ${b.name} ${b.species_code || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [batches, query]);

  const listData = useMemo(() => {
    const rows: Array<
      | { kind: 'animal'; item: AnimalRow }
      | { kind: 'batch'; item: BatchRow }
    > = [
      ...filteredAnimals.map((item) => ({ kind: 'animal' as const, item })),
      ...filteredBatches.map((item) => ({ kind: 'batch' as const, item })),
    ];
    return rows;
  }, [filteredAnimals, filteredBatches]);

  const herdChart = useMemo(() => {
    const active = animals.filter((a) => a.status === 'ACTIVE').length;
    const sick = animals.filter((a) => a.status === 'SICK').length;
    const other = Math.max(0, animals.length - active - sick);
    return [
      { label: 'Actifs', value: active, color: colors.greenPrimary },
      { label: 'Malades', value: sick, color: colors.danger },
      { label: 'Autres', value: other, color: colors.muted },
      { label: 'Lots', value: batches.length, color: colors.info },
    ];
  }, [animals, batches.length]);

  const resetForm = () => {
    setInternalId('');
    setTagNumber('');
    setName('');
    setSex('FEMALE');
    setStatus('ACTIVE');
    setObservations('');
    setSpeciesId(species[0]?.id ?? '');
  };

  const openCreate = () => {
    if (!online) {
      Alert.alert('En ligne requis', 'Création animal impossible hors ligne.');
      return;
    }
    resetForm();
    setOpen(true);
  };

  const openDetail = (a: AnimalRow) => {
    navigation.navigate('AnimalDetail', { id: a.id });
  };

  const save = async () => {
    if (!internalId.trim() || !speciesId) {
      Alert.alert('Champs requis', 'ID interne et espèce sont obligatoires.');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        internal_id: internalId.trim(),
        tag_number: tagNumber.trim(),
        name: name.trim(),
        species: speciesId,
        sex,
        status,
        observations: observations.trim(),
      };
      await createAnimal(payload);
      Alert.alert('Créé', 'Animal enregistré.');
      setOpen(false);
      resetForm();
      try {
        await pullAndCache();
      } catch {
        /* cache optionnel */
      }
      await load();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Enregistrement échoué');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>

<TextInput
        style={styles.search}
        placeholder="Recherche ID, nom, lot…"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />

      {canManage && (
        <PrimaryButton
          label="+ Nouvel animal"
          onPress={openCreate}
          disabled={!online || !species.length}
        />
      )}

      <FlatList
        style={{ marginTop: canManage ? 12 : 0 }}
        data={listData}
        keyExtractor={(row) => `${row.kind}-${row.item.id}`}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <Text style={styles.empty}>
            Aucun résultat. Synchronisez ou créez une fiche.
          </Text>
        }
        renderItem={({ item: row }) => {
          if (row.kind === 'batch') {
            const b = row.item;
            return (
              <View style={styles.card}>
                <View style={styles.cardRow}>
                  <View style={styles.meta}>
                    <Text style={styles.title}>{b.code}</Text>
                    <Text style={styles.sub}>
                      {b.name}
                      {b.current_count != null
                        ? ` · ${b.current_count} têtes`
                        : ''}
                      {b.species_code ? ` · ${b.species_code}` : ''}
                    </Text>
                  </View>
                  <Badge label="Lot" tone="ok" />
                </View>
              </View>
            );
          }
          const a = row.item;
          return (
            <Pressable style={styles.card} onPress={() => openDetail(a)}>
              <View style={styles.cardRow}>
                <View style={styles.meta}>
                  <Text style={styles.title}>
                    {a.internal_id}
                    {a.name ? ` · ${a.name}` : ''}
                  </Text>
                  <Text style={styles.sub}>
                    {a.tag_number || 'Sans boucle'} · {a.status || '—'}
                    {a.sex ? ` · ${a.sex}` : ''}
                    {a.species_name ? ` · ${a.species_name}` : ''}
                  </Text>
                </View>
                <Badge
                  label={a.status === 'SICK' ? '!' : 'A'}
                  tone={a.status === 'SICK' ? 'warn' : 'ok'}
                />
              </View>
            </Pressable>
          );
        }}
      />

      <KeyboardModalShell visible={open} onClose={() => setOpen(false)}>
              <Text style={styles.sheetTitle}>Nouvel animal</Text>

              <Text style={styles.label}>ID interne *</Text>
              <TextInput
                style={styles.input}
                value={internalId}
                onChangeText={setInternalId}
                placeholder="ex. BOV-001"
                placeholderTextColor={colors.muted}
                autoCapitalize="characters"
              />

              <Text style={styles.label}>Boucle</Text>
              <TextInput
                style={styles.input}
                value={tagNumber}
                onChangeText={setTagNumber}
                placeholderTextColor={colors.muted}
              />

              <Text style={styles.label}>Nom</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholderTextColor={colors.muted}
              />

              <Text style={styles.label}>Espèce *</Text>
              {species.map((s) => (
                <Pressable
                  key={s.id}
                  style={[styles.chip, speciesId === s.id && styles.chipOn]}
                  onPress={() => setSpeciesId(s.id)}
                >
                  <Text style={styles.chipText}>
                    {s.name || s.code || s.id}
                  </Text>
                </Pressable>
              ))}

              <Text style={styles.label}>Sexe</Text>
              <View style={styles.row}>
                {SEXES.map((s) => (
                  <Pressable
                    key={s.value}
                    style={[styles.chip, sex === s.value && styles.chipOn]}
                    onPress={() => setSex(s.value)}
                  >
                    <Text style={styles.chipText}>{s.label}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Statut</Text>
              <View style={styles.row}>
                {STATUSES.map((s) => (
                  <Pressable
                    key={s.value}
                    style={[styles.chip, status === s.value && styles.chipOn]}
                    onPress={() => setStatus(s.value)}
                  >
                    <Text style={styles.chipText}>{s.label}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Observations</Text>
              <TextInput
                style={[styles.input, styles.multiline]}
                value={observations}
                onChangeText={setObservations}
                multiline
                placeholderTextColor={colors.muted}
              />

              <PrimaryButton
                label={busy ? 'Enregistrement…' : 'Enregistrer'}
                onPress={save}
                busy={busy}
              />
              <Pressable onPress={() => setOpen(false)}>
                <Text style={styles.cancel}>Annuler</Text>
              </Pressable>
      </KeyboardModalShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  search: {
    backgroundColor: colors.greenMist,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    color: colors.ink,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 10,
    borderColor: colors.lineSoft,
    borderWidth: 1,
    ...shadow.soft,
  },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { flex: 1 },
  title: { fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4 },
  empty: { color: colors.muted, marginTop: 32, textAlign: 'center' },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: 18,
    maxHeight: '88%',
  },
  sheetTitle: { fontWeight: '800', fontSize: 18, color: colors.ink },
  section: {
    marginTop: 14,
    marginBottom: 6,
    fontWeight: '700',
    color: colors.ink,
  },
  obs: { color: colors.ink, lineHeight: 20 },
  hint: { color: colors.muted, marginTop: 12, fontSize: 13 },
  cancel: {
    textAlign: 'center',
    marginTop: 16,
    color: colors.muted,
    fontWeight: '600',
  },
  danger: {
    textAlign: 'center',
    marginTop: 12,
    color: colors.danger,
    fontWeight: '700',
  },
  label: {
    fontWeight: '700',
    fontSize: 13,
    color: colors.inkSoft,
    marginBottom: 6,
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 4,
    color: colors.ink,
    backgroundColor: colors.greenMist,
  },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 6,
    backgroundColor: colors.surface,
  },
  chipOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
  },
  chipText: { fontWeight: '600', color: colors.ink },
});
