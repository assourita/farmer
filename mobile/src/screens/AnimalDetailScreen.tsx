import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TextInput,
  StyleSheet,
  Alert,
  Pressable,
  RefreshControl,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect, useRoute, useNavigation } from '@react-navigation/native';
import { FormScroll } from '../keyboard';
import {
  archiveAnimal,
  createAnimalMovement,
  createAnimalWeight,
  createHealthRecordOnline,
  fetchAnimal,
  fetchAnimalMovements,
  fetchAnimalWeights,
  fetchHealthRecords,
  updateAnimal,
} from '../api';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
  StatTile,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type TabId = 'identite' | 'poids' | 'sante' | 'mouvements';

const UPDATE_ROLES = new Set([
  'LIVESTOCK_MANAGER',
  'FARM_MANAGER',
  'ADMIN',
  'OWNER',
]);
const HEALTH_ROLES = new Set([
  'VET',
  'FARM_MANAGER',
  'LIVESTOCK_MANAGER',
]);

const STATUSES = [
  { value: 'ACTIVE', label: 'Actif' },
  { value: 'SICK', label: 'Malade' },
  { value: 'QUARANTINE', label: 'Quarantaine' },
  { value: 'SOLD', label: 'Vendu' },
  { value: 'DEAD', label: 'Mort' },
  { value: 'TRANSFERRED', label: 'Transféré' },
  { value: 'OTHER', label: 'Autre' },
];

const HEALTH_TYPES = [
  { value: 'TREATMENT', label: 'Traitement' },
  { value: 'VACCINATION', label: 'Vaccination' },
  { value: 'DISEASE', label: 'Maladie' },
  { value: 'CONSULTATION', label: 'Consultation' },
  { value: 'INTERVENTION', label: 'Intervention' },
];

const MOVEMENT_TYPES = [
  { value: 'ENCLOSURE_TRANSFER', label: 'Transfert enclos' },
  { value: 'BUILDING_TRANSFER', label: 'Transfert bâtiment' },
  { value: 'SALE', label: 'Vente' },
  { value: 'DEATH', label: 'Décès' },
  { value: 'FARM_ENTRY', label: 'Entrée ferme' },
  { value: 'FARM_EXIT', label: 'Sortie ferme' },
  { value: 'OTHER', label: 'Autre' },
];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function sexLabel(sex?: string) {
  if (sex === 'FEMALE') return 'Femelle';
  if (sex === 'MALE') return 'Mâle';
  return sex || '—';
}

export function AnimalDetailScreen() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const animalId: string = route.params?.id || '';
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const canUpdate = UPDATE_ROLES.has(roleCode || '');
  const canHealth = HEALTH_ROLES.has(roleCode || '');

  const [tab, setTab] = useState<TabId>('identite');
  const [animal, setAnimal] = useState<any>(null);
  const [weights, setWeights] = useState<any[]>([]);
  const [health, setHealth] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [name, setName] = useState('');
  const [tagNumber, setTagNumber] = useState('');
  const [status, setStatus] = useState('ACTIVE');
  const [enclosure, setEnclosure] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [observations, setObservations] = useState('');

  const [newWeight, setNewWeight] = useState('');
  const [weightNotes, setWeightNotes] = useState('');

  const [recordType, setRecordType] = useState('TREATMENT');
  const [diagnosis, setDiagnosis] = useState('');
  const [medication, setMedication] = useState('');
  const [healthObs, setHealthObs] = useState('');

  const [movementType, setMovementType] = useState('ENCLOSURE_TRANSFER');
  const [destination, setDestination] = useState('');
  const [reason, setReason] = useState('');

  const refresh = useCallback(async () => {
    if (!animalId) {
      setError('Animal introuvable.');
      return;
    }
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setError('Fiche animal en ligne uniquement.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const [a, w, h, m] = await Promise.all([
        fetchAnimal(animalId),
        fetchAnimalWeights(animalId).catch(() => []),
        fetchHealthRecords(animalId).catch(() => []),
        fetchAnimalMovements(animalId).catch(() => []),
      ]);
      setAnimal(a);
      setWeights(w);
      setHealth(h);
      setMovements(m);
      setName(a.name || '');
      setTagNumber(a.tag_number || '');
      setStatus(a.status || 'ACTIVE');
      setEnclosure(a.enclosure_label || '');
      setWeightKg(
        a.current_weight_kg != null ? String(a.current_weight_kg) : ''
      );
      setObservations(a.observations || '');
    } catch (e: any) {
      setError(e?.message || 'Impossible de charger la fiche.');
    } finally {
      setBusy(false);
    }
  }, [animalId]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const saveIdentity = async () => {
    if (!canUpdate || !animalId) return;
    if (!online) {
      Alert.alert('En ligne requis', 'Mise à jour hors ligne impossible.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const updated = await updateAnimal(animalId, {
        name: name.trim(),
        tag_number: tagNumber.trim(),
        status,
        enclosure_label: enclosure.trim(),
        observations: observations.trim(),
        current_weight_kg: weightKg.trim() || null,
      });
      setAnimal(updated);
      setMessage('Fiche mise à jour.');
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Mise à jour refusée');
    } finally {
      setBusy(false);
    }
  };

  const addWeight = async () => {
    if (!canUpdate) return;
    if (!newWeight.trim()) {
      Alert.alert('Poids requis', 'Indiquez le poids en kg.');
      return;
    }
    setBusy(true);
    try {
      await createAnimalWeight({
        animal: animalId,
        weight_kg: newWeight.trim(),
        recorded_at: todayIso(),
        notes: weightNotes.trim(),
      });
      setNewWeight('');
      setWeightNotes('');
      setMessage('Poids enregistré.');
      await refresh();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Enregistrement poids impossible');
    } finally {
      setBusy(false);
    }
  };

  const addHealth = async () => {
    if (!canHealth) return;
    setBusy(true);
    try {
      await createHealthRecordOnline({
        animal: animalId,
        record_type: recordType,
        recorded_at: todayIso(),
        diagnosis: diagnosis.trim(),
        medication: medication.trim(),
        observations: healthObs.trim(),
      });
      setDiagnosis('');
      setMedication('');
      setHealthObs('');
      setMessage('Acte sanitaire enregistré.');
      await refresh();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Enregistrement sanitaire impossible');
    } finally {
      setBusy(false);
    }
  };

  const addMovement = async () => {
    if (!canUpdate) return;
    setBusy(true);
    try {
      await createAnimalMovement({
        animal: animalId,
        movement_type: movementType,
        destination: destination.trim(),
        reason: reason.trim(),
        moved_at: new Date().toISOString(),
        quantity: 1,
      });
      setDestination('');
      setReason('');
      setMessage('Mouvement enregistré.');
      await refresh();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Mouvement refusé');
    } finally {
      setBusy(false);
    }
  };

  const doArchive = () => {
    if (!canUpdate || animal?.is_archived) return;
    Alert.alert('Archiver', 'Archiver cet animal ? (pas de suppression)', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Archiver',
        style: 'destructive',
        onPress: async () => {
          setBusy(true);
          try {
            const updated = await archiveAnimal(animalId);
            setAnimal(updated);
            setMessage('Animal archivé.');
            setStatus(updated.status || status);
          } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Archivage impossible');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const title = animal
    ? `${animal.internal_id}${animal.name ? ` · ${animal.name}` : ''}`
    : 'Fiche animal';

  return (
    <View style={styles.container}>
      <FormScroll
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        contentContainerStyle={{ paddingBottom: 40 }}
      >

{!!error && <Text style={styles.error}>{error}</Text>}
        {!!message && <Text style={styles.ok}>{message}</Text>}

        {animal && (
          <View style={styles.stats}>
            <StatTile
              label="Poids"
              value={
                animal.current_weight_kg != null
                  ? `${animal.current_weight_kg} kg`
                  : '—'
              }
            />
            <StatTile
              label="Boucle"
              value={animal.tag_number || '—'}
            />
            <StatTile label="Actes" value={health.length} />
            <StatTile label="Mouv." value={movements.length} />
          </View>
        )}

<ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabs}
        >
          {(
            [
              { id: 'identite' as TabId, label: 'Identité' },
              { id: 'poids' as TabId, label: 'Poids' },
              { id: 'sante' as TabId, label: 'Sanitaire' },
              { id: 'mouvements' as TabId, label: 'Mouvements' },
            ] as const
          ).map((t) => (
            <Pressable
              key={t.id}
              style={[styles.chip, tab === t.id && styles.chipOn]}
              onPress={() => setTab(t.id)}
            >
              <Text
                style={[styles.chipText, tab === t.id && styles.chipTextOn]}
              >
                {t.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {tab === 'identite' && animal && (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Identité</Text>
            {canUpdate && !animal.is_archived ? (
              <>
                <Text style={styles.label}>Nom</Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholderTextColor={colors.muted}
                />
                <Text style={styles.label}>N° boucle</Text>
                <TextInput
                  style={styles.input}
                  value={tagNumber}
                  onChangeText={setTagNumber}
                  placeholderTextColor={colors.muted}
                />
                <Text style={styles.label}>Statut</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  {STATUSES.map((s) => (
                    <Pressable
                      key={s.value}
                      style={[styles.chip, status === s.value && styles.chipOn]}
                      onPress={() => setStatus(s.value)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          status === s.value && styles.chipTextOn,
                        ]}
                      >
                        {s.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Text style={styles.label}>Enclos</Text>
                <TextInput
                  style={styles.input}
                  value={enclosure}
                  onChangeText={setEnclosure}
                  placeholderTextColor={colors.muted}
                />
                <Text style={styles.label}>Poids actuel (kg)</Text>
                <TextInput
                  style={styles.input}
                  value={weightKg}
                  onChangeText={setWeightKg}
                  keyboardType="decimal-pad"
                  placeholderTextColor={colors.muted}
                />
                <Text style={styles.label}>Observations</Text>
                <TextInput
                  style={[styles.input, styles.multiline]}
                  value={observations}
                  onChangeText={setObservations}
                  multiline
                  placeholderTextColor={colors.muted}
                />
                <Text style={styles.meta}>
                  Acquisition : {animal.acquisition_date || '—'} · Prix :{' '}
                  {animal.acquisition_price || '—'} FCFA · Origine :{' '}
                  {animal.origin || '—'}
                </Text>
                <PrimaryButton
                  label={busy ? 'Enregistrement…' : 'Enregistrer'}
                  onPress={saveIdentity}
                  disabled={busy || !online}
                  busy={busy}
                />
                <Pressable onPress={doArchive}>
                  <Text style={styles.danger}>Archiver</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Text style={styles.meta}>
                  {animal.name || '—'} · {animal.tag_number || 'sans boucle'} ·{' '}
                  {animal.status} · {animal.enclosure_label || '—'}
                </Text>
                <Text style={styles.meta}>
                  Poids :{' '}
                  {animal.current_weight_kg != null
                    ? `${animal.current_weight_kg} kg`
                    : '—'}
                </Text>
                <Text style={styles.obs}>
                  {(animal.observations || '').trim() ||
                    'Aucune observation.'}
                </Text>
                {animal.is_archived && (
                  <Badge label="Archivé" tone="off" />
                )}
              </>
            )}
            <PrimaryButton
              label="Traçabilité"
              onPress={() =>
                navigation.navigate('Traceability', {
                  q: animal.internal_id || animal.tag_number || '',
                })
              }
            />
          </View>
        )}

        {tab === 'poids' && (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Historique poids</Text>
            {canUpdate && (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Poids kg *"
                  placeholderTextColor={colors.muted}
                  value={newWeight}
                  onChangeText={setNewWeight}
                  keyboardType="decimal-pad"
                />
                <TextInput
                  style={styles.input}
                  placeholder="Note"
                  placeholderTextColor={colors.muted}
                  value={weightNotes}
                  onChangeText={setWeightNotes}
                />
                <PrimaryButton
                  label="Ajouter un poids"
                  onPress={addWeight}
                  disabled={busy || !online}
                />
              </>
            )}
            {weights.length === 0 ? (
              <Text style={styles.empty}>Aucun poids enregistré.</Text>
            ) : (
              weights.map((w) => (
                <View key={w.id} style={styles.rowCard}>
                  <Text style={styles.rowTitle}>
                    {(w.recorded_at || '').slice(0, 10)} — {w.weight_kg} kg
                  </Text>
                  {!!w.notes && (
                    <Text style={styles.rowSub}>{w.notes}</Text>
                  )}
                </View>
              ))
            )}
          </View>
        )}

        {tab === 'sante' && (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Actes sanitaires</Text>
            {canHealth && (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginBottom: 8 }}
                >
                  {HEALTH_TYPES.map((t) => (
                    <Pressable
                      key={t.value}
                      style={[
                        styles.chip,
                        recordType === t.value && styles.chipOn,
                      ]}
                      onPress={() => setRecordType(t.value)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          recordType === t.value && styles.chipTextOn,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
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
                <TextInput
                  style={styles.input}
                  placeholder="Observations"
                  placeholderTextColor={colors.muted}
                  value={healthObs}
                  onChangeText={setHealthObs}
                />
                <PrimaryButton
                  label="Ajouter un acte"
                  onPress={addHealth}
                  disabled={busy || !online}
                />
              </>
            )}
            {!canHealth && (
              <Text style={styles.hint}>
                Saisie sanitaire : vétérinaire / gérant / élevage.
              </Text>
            )}
            {health.length === 0 ? (
              <Text style={styles.empty}>Aucun acte sanitaire.</Text>
            ) : (
              health.map((h) => (
                <View key={h.id} style={styles.rowCard}>
                  <View style={styles.cardTop}>
                    <Text style={styles.rowTitle}>
                      {(h.recorded_at || '').slice(0, 10)}
                    </Text>
                    <Badge label={h.record_type || '—'} tone="ok" />
                  </View>
                  <Text style={styles.rowSub}>
                    {h.diagnosis || h.medication || h.observations || '—'}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}

        {tab === 'mouvements' && (
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Mouvements</Text>
            {canUpdate && (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={{ marginBottom: 8 }}
                >
                  {MOVEMENT_TYPES.map((t) => (
                    <Pressable
                      key={t.value}
                      style={[
                        styles.chip,
                        movementType === t.value && styles.chipOn,
                      ]}
                      onPress={() => setMovementType(t.value)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          movementType === t.value && styles.chipTextOn,
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <TextInput
                  style={styles.input}
                  placeholder="Destination"
                  placeholderTextColor={colors.muted}
                  value={destination}
                  onChangeText={setDestination}
                />
                <TextInput
                  style={styles.input}
                  placeholder="Motif"
                  placeholderTextColor={colors.muted}
                  value={reason}
                  onChangeText={setReason}
                />
                <PrimaryButton
                  label="Ajouter un mouvement"
                  onPress={addMovement}
                  disabled={busy || !online}
                />
              </>
            )}
            {movements.length === 0 ? (
              <Text style={styles.empty}>Aucun mouvement.</Text>
            ) : (
              movements.map((m) => (
                <View key={m.id} style={styles.rowCard}>
                  <Text style={styles.rowTitle}>
                    {(m.moved_at || '').slice(0, 10)} · {m.movement_type}
                  </Text>
                  <Text style={styles.rowSub}>
                    {m.destination || m.origin || m.reason || '—'}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
      </FormScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  tabs: { marginBottom: 10, maxHeight: 44 },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 12,
  },
  panelTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 8,
  },
  label: {
    marginTop: 10,
    marginBottom: 6,
    fontWeight: '700',
    color: colors.ink,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 4,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  multiline: { minHeight: 72, textAlignVertical: 'top' },
  meta: { color: colors.muted, marginTop: 10, marginBottom: 8, lineHeight: 20 },
  obs: { color: colors.ink, marginTop: 8, lineHeight: 20 },
  error: { color: '#b42318', marginBottom: 8, fontWeight: '600' },
  ok: { color: colors.greenDeep, marginBottom: 8, fontWeight: '600' },
  empty: { color: colors.muted, marginTop: 12 },
  hint: { color: colors.muted, marginBottom: 8, fontSize: 12 },
  danger: {
    textAlign: 'center',
    marginTop: 12,
    marginBottom: 8,
    color: colors.danger,
    fontWeight: '700',
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    backgroundColor: colors.bg,
  },
  chipOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenPrimary,
  },
  chipText: { color: colors.ink, fontWeight: '600', fontSize: 13 },
  chipTextOn: { color: '#fff' },
  rowCard: {
    borderTopWidth: 1,
    borderTopColor: colors.lineSoft,
    paddingTop: 10,
    marginTop: 10,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  rowTitle: { fontWeight: '700', color: colors.ink, flex: 1 },
  rowSub: { color: colors.muted, marginTop: 4 },
});
