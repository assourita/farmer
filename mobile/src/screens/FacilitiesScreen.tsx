import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  createBreed,
  createFacility,
  fetchBreeds,
  fetchFacilities,
  fetchSpecies,
} from '../api';
import { Banner, ListCard, ListRow, SectionHead, Segmented } from '../blocks';
import { ChipRow, FormPage, Pair, SelectField, TextBox } from '../form';
import { GhostButton, PrimaryButton } from '../ui';

const BUILDING_TYPES: Record<string, string> = {
  POULTRY_HOUSE: 'Poulailler',
  BARN: 'Étable / hangar',
  STORE: 'Magasin',
  QUARANTINE: 'Quarantaine',
  OTHER: 'Autre',
};
const ENCLOSURE_TYPES: Record<string, string> = {
  PEN: 'Enclos',
  PADDOCK: 'Parc',
  CAGE: 'Cage',
  STALL: 'Box',
  OTHER: 'Autre',
};
const asOptions = (map: Record<string, string>) =>
  Object.entries(map).map(([key, label]) => ({ key, label }));

type Kind = 'buildings' | 'enclosures' | 'zones';

/** Zones, bâtiments et enclos de la ferme. */
export function FacilitiesScreen() {
  const [zones, setZones] = useState<any[]>([]);
  const [buildings, setBuildings] = useState<any[]>([]);
  const [enclosures, setEnclosures] = useState<any[]>([]);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState<Kind>('buildings');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [parent, setParent] = useState('');
  const [type, setType] = useState('POULTRY_HOUSE');
  const [capacity, setCapacity] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [z, b, e] = await Promise.all([
        fetchFacilities('zones'),
        fetchFacilities('buildings'),
        fetchFacilities('enclosures'),
      ]);
      setZones(z);
      setBuildings(b);
      setEnclosures(e);
      setError('');
    } catch (err: any) {
      setError(err?.message || 'Installations indisponibles');
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const pickKind = (next: Kind) => {
    setKind(next);
    setParent('');
    setType(next === 'enclosures' ? 'PEN' : 'POULTRY_HOUSE');
  };

  const save = async () => {
    if (!code.trim() || !name.trim()) {
      Alert.alert('Champs manquants', 'Le code et le nom sont obligatoires.');
      return;
    }
    const payload: Record<string, unknown> = { code: code.trim(), name: name.trim() };
    if (kind !== 'zones') payload.capacity = Number(capacity) || null;
    if (kind === 'buildings') {
      payload.building_type = type;
      payload.zone = parent || null;
    }
    if (kind === 'enclosures') {
      payload.enclosure_type = type;
      payload.building = parent || null;
    }
    setBusy(true);
    try {
      await createFacility(kind, payload);
      setAdding(false);
      setCode('');
      setName('');
      setCapacity('');
      await load();
    } catch (e: any) {
      Alert.alert('Installation non créée', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  if (adding) {
    return (
      <FormPage
        footer={
          <Pair>
            <GhostButton label="Annuler" onPress={() => setAdding(false)} />
            <PrimaryButton label="Enregistrer" onPress={save} busy={busy} />
          </Pair>
        }
      >
        <Segmented
          options={[
            { key: 'buildings', label: 'Bâtiment' },
            { key: 'enclosures', label: 'Enclos' },
            { key: 'zones', label: 'Zone' },
          ]}
          value={kind}
          onChange={pickKind}
        />
        <Pair>
          <TextBox label="Code" value={code} onChangeText={setCode} placeholder="Ex. B2" />
          {kind === 'zones' ? null : (
            <TextBox
              label="Capacité"
              value={capacity}
              onChangeText={(t) => setCapacity(t.replace(/\D/g, ''))}
              keyboardType="number-pad"
            />
          )}
        </Pair>
        <TextBox label="Nom" value={name} onChangeText={setName} />
        {kind !== 'zones' && (
          <>
            <ChipRow
              label="Type"
              options={asOptions(kind === 'buildings' ? BUILDING_TYPES : ENCLOSURE_TYPES)}
              value={type}
              onChange={setType}
            />
            <SelectField
              label={kind === 'buildings' ? 'Zone' : 'Bâtiment'}
              value={parent}
              onChange={setParent}
              clearLabel={kind === 'buildings' ? 'Sans zone' : 'Sans bâtiment'}
              options={(kind === 'buildings' ? zones : buildings).map((z) => ({
                key: z.id,
                label: `${z.code} · ${z.name}`,
              }))}
            />
          </>
        )}
      </FormPage>
    );
  }

  const groups = [
    ...zones.map((z) => ({
      id: z.id,
      title: z.name,
      rows: buildings.filter((b) => b.zone === z.id),
    })),
    {
      id: 'none',
      title: zones.length ? 'Sans zone' : 'Bâtiments',
      rows: buildings.filter((b) => !b.zone),
    },
  ].filter((g) => g.id !== 'none' || g.rows.length > 0 || zones.length === 0);

  return (
    <FormPage
      action={
        <PrimaryButton label="Ajouter une installation" onPress={() => setAdding(true)} />
      }
    >
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      {groups.map((g) => (
        <React.Fragment key={g.id}>
          <SectionHead title={g.title} />
          <ListCard empty="Aucun bâtiment.">
            {g.rows.map((b) => (
              <ListRow
                key={b.id}
                icon="home"
                tone="neutral"
                title={`${b.code} · ${b.name}`}
                subtitle={BUILDING_TYPES[b.building_type]}
                value={b.capacity ? `${b.capacity} places` : undefined}
              />
            ))}
          </ListCard>
        </React.Fragment>
      ))}
      <SectionHead title="Enclos" />
      <ListCard empty="Aucun enclos.">
        {enclosures.map((e) => (
          <ListRow
            key={e.id}
            icon="leaf"
            tone="neutral"
            title={`${e.code} · ${e.name}`}
            subtitle={[ENCLOSURE_TYPES[e.enclosure_type], e.building_name]
              .filter(Boolean)
              .join(' · ')}
            value={
              e.capacity ? `${e.current_occupancy || 0} / ${e.capacity}` : undefined
            }
          />
        ))}
      </ListCard>
    </FormPage>
  );
}

/** Espèces du système et races, dont celles propres à la ferme. */
export function BreedsScreen() {
  const [species, setSpecies] = useState<any[]>([]);
  const [breeds, setBreeds] = useState<any[]>([]);
  const [speciesId, setSpeciesId] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [traits, setTraits] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [sp, br] = await Promise.all([fetchSpecies(), fetchBreeds()]);
      setSpecies(sp);
      setBreeds(br);
      setSpeciesId((prev) => prev || sp[0]?.id || '');
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Espèces indisponibles');
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const save = async () => {
    if (!name.trim() || !code.trim()) {
      Alert.alert('Champs manquants', 'Le code et le nom sont obligatoires.');
      return;
    }
    setBusy(true);
    try {
      await createBreed({
        species: speciesId,
        code: code.trim().toUpperCase(),
        name: name.trim(),
        characteristics: traits.trim(),
      });
      setAdding(false);
      setName('');
      setCode('');
      setTraits('');
      await load();
    } catch (e: any) {
      Alert.alert('Race non créée', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const shown = breeds.filter((b) => b.species === speciesId);
  const list = (rows: any[], empty: string) => (
    <ListCard empty={empty}>
      {rows.map((b) => (
        <ListRow
          key={b.id}
          icon="leaf"
          tone={b.farm ? 'warn' : 'neutral'}
          title={b.name}
          subtitle={b.characteristics || b.code}
          pill={b.farm ? 'Ferme' : undefined}
        />
      ))}
    </ListCard>
  );

  return (
    <FormPage
      action={
        adding ? null : (
          <PrimaryButton
            label="Nouvelle race"
            onPress={() => setAdding(true)}
            disabled={!speciesId}
          />
        )
      }
      footer={
        adding ? (
          <Pair>
            <GhostButton label="Annuler" onPress={() => setAdding(false)} />
            <PrimaryButton label="Enregistrer" onPress={save} busy={busy} />
          </Pair>
        ) : null
      }
    >
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      <ChipRow
        label="Espèce"
        options={species.map((s) => ({ key: s.id, label: s.name }))}
        value={speciesId}
        onChange={setSpeciesId}
      />
      {adding ? (
        <>
          <TextBox label="Nom" value={name} onChangeText={setName} />
          <TextBox label="Code" value={code} onChangeText={setCode} autoCapitalize="characters" />
          <TextBox label="Caractéristiques" value={traits} onChangeText={setTraits} multiline />
        </>
      ) : (
        <>
          <SectionHead title="Races du système" />
          {list(shown.filter((b) => !b.farm), 'Aucune race.')}
          <SectionHead title="Races propres à la ferme" />
          {list(shown.filter((b) => b.farm), 'Aucune race ajoutée.')}
        </>
      )}
    </FormPage>
  );
}
