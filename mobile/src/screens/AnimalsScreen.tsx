import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { createAnimal, fetchAnimalsOnline, fetchSpecies } from '../api';
import { Banner, ListCard, ListRow, SectionHead, Tone } from '../blocks';
import { ChipRow, FormPage, SelectField, TextBox } from '../form';
import { SPECIES } from '../labels';
import { useShell } from '../shell/ShellContext';
import { getCachedAnimals, getCachedBatches, pullAndCache } from '../sync';
import { GhostButton, PrimaryButton } from '../ui';

export const ANIMAL_STATUS: Record<string, { label: string; tone: Tone }> = {
  ACTIVE: { label: 'Actif', tone: 'ok' },
  SICK: { label: 'Malade', tone: 'danger' },
  QUARANTINE: { label: 'Quarantaine', tone: 'warn' },
  SOLD: { label: 'Vendu', tone: 'neutral' },
  DEAD: { label: 'Mort', tone: 'neutral' },
  TRANSFERRED: { label: 'Transféré', tone: 'neutral' },
  OTHER: { label: 'Autre', tone: 'neutral' },
};
export const SEX: Record<string, string> = {
  FEMALE: 'Femelle',
  MALE: 'Mâle',
  UNKNOWN: 'Sexe inconnu',
};

const CAN_MANAGE = new Set(['FARM_MANAGER', 'OWNER']);

export function AnimalsScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const [animals, setAnimals] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBatches((await getCachedBatches()).filter((b) => b.species_code !== 'POULTRY'));
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    setBusy(true);
    const list = net.isConnected
      ? await fetchAnimalsOnline().catch(() => null)
      : null;
    setAnimals(list || (await getCachedAnimals()));
    setBusy(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const species = [...new Set(animals.map((a) => a.species_name).filter(Boolean))];
  const q = query.trim().toLowerCase();
  const shown = animals.filter(
    (a) =>
      (!filter || a.status === filter || a.species_name === filter) &&
      `${a.internal_id} ${a.tag_number || ''} ${a.name || ''}`
        .toLowerCase()
        .includes(q)
  );
  const lots = filter
    ? []
    : batches.filter((b) => `${b.code} ${b.name}`.toLowerCase().includes(q));

  return (
    <FormPage
      busy={busy}
      onRefresh={load}
      action={
        CAN_MANAGE.has(roleCode) ? (
          <PrimaryButton
            label="Nouvel animal"
            onPress={() => navigation.navigate('AnimalForm')}
            disabled={!online}
          />
        ) : null
      }
    >
      <Banner
        icon="egg"
        text="Les poules se suivent par lot et par bâtiment."
        action="Ouvrir"
        onPress={() => navigation.navigate('Main', { screen: 'Eggs' }, { pop: true })}
      />
      <GhostButton label="Scanner le QR d’un animal" onPress={() => navigation.navigate('Scan')} />
      <TextBox
        placeholder="Rechercher (boucle, nom, lot)…"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />
      <ChipRow
        options={[
          { key: '', label: 'Tous' },
          ...species.map((s) => ({ key: s, label: s })),
          { key: 'SICK', label: 'Malades' },
          { key: 'QUARANTINE', label: 'Quarantaine' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {!online && (
        <Banner
          icon="wifiOff"
          tone="warn"
          text="Hors ligne : liste enregistrée dans le téléphone."
        />
      )}
      <ListCard empty={busy ? 'Chargement…' : 'Aucun animal.'}>
        {shown.map((a) => {
          const s = ANIMAL_STATUS[a.status] || ANIMAL_STATUS.OTHER;
          return (
            <ListRow
              key={a.id}
              icon="leaf"
              tone={s.tone}
              title={a.name ? `${a.internal_id} · ${a.name}` : a.internal_id}
              subtitle={[
                a.species_name,
                SEX[a.sex],
                a.tag_number ? `boucle ${a.tag_number}` : '',
              ]
                .filter(Boolean)
                .join(' · ')}
              pill={s.label}
              onPress={() => navigation.navigate('AnimalDetail', { id: a.id })}
            />
          );
        })}
      </ListCard>
      {lots.length > 0 && (
        <>
          <SectionHead title="Lots" />
          <ListCard>
            {lots.map((b) => (
              <ListRow
                key={b.id}
                icon="leaf"
                title={`${b.code} · ${b.name}`}
                subtitle={SPECIES[b.species_code] || b.species_code}
                value={`${b.current_count ?? 0}`}
              />
            ))}
          </ListCard>
        </>
      )}
    </FormPage>
  );
}

export function AnimalFormScreen({ navigation }: any) {
  const [species, setSpecies] = useState<any[]>([]);
  const [internalId, setInternalId] = useState('');
  const [tagNumber, setTagNumber] = useState('');
  const [name, setName] = useState('');
  const [speciesId, setSpeciesId] = useState('');
  const [sex, setSex] = useState('FEMALE');
  const [status, setStatus] = useState('ACTIVE');
  const [observations, setObservations] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void fetchSpecies()
        .then((list) => setSpecies(list.filter((s: any) => s.code !== 'POULTRY')))
        .catch(() => setSpecies([]));
    }, [])
  );

  const save = async () => {
    if (!internalId.trim() || !speciesId) {
      Alert.alert('Champs manquants', 'L’identifiant et l’espèce sont obligatoires.');
      return;
    }
    setBusy(true);
    try {
      await createAnimal({
        internal_id: internalId.trim(),
        tag_number: tagNumber.trim(),
        name: name.trim(),
        species: speciesId,
        sex,
        status,
        observations: observations.trim(),
      });
      // Rend l'animal disponible pour les saisies hors ligne.
      await pullAndCache().catch(() => null);
      navigation.goBack();
    } catch (e: any) {
      Alert.alert('Animal non créé', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={<PrimaryButton label="Enregistrer" onPress={save} busy={busy} />}
    >
      <SelectField
        label="Espèce"
        value={speciesId}
        onChange={setSpeciesId}
        options={species.map((s) => ({ key: s.id, label: s.name }))}
        empty="Espèces indisponibles. Vérifiez la connexion."
      />
      <TextBox
        label="Identifiant"
        value={internalId}
        onChangeText={setInternalId}
        placeholder="Ex. BOV-001"
        autoCapitalize="characters"
      />
      <TextBox label="Numéro de boucle" value={tagNumber} onChangeText={setTagNumber} />
      <TextBox label="Nom (facultatif)" value={name} onChangeText={setName} />
      <ChipRow
        label="Sexe"
        options={[
          { key: 'FEMALE', label: 'Femelle' },
          { key: 'MALE', label: 'Mâle' },
          { key: 'UNKNOWN', label: 'Inconnu' },
        ]}
        value={sex}
        onChange={setSex}
      />
      <ChipRow
        label="État"
        options={['ACTIVE', 'SICK', 'QUARANTINE'].map((key) => ({
          key,
          label: ANIMAL_STATUS[key].label,
        }))}
        value={status}
        onChange={setStatus}
      />
      <TextBox
        label="Observations"
        value={observations}
        onChangeText={setObservations}
        multiline
      />
    </FormPage>
  );
}
