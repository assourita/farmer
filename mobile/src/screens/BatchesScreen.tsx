import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { KpiGrid, ListCard, ListRow, SectionHead } from '../blocks';
import { ChipRow, confirmQueued, FormPage, isoDay, Stepper, TextBox } from '../form';
import { SPECIES } from '../labels';
import { enqueueOperation, getCachedBatches } from '../sync';
import { PrimaryButton } from '../ui';

type Batch = Awaited<ReturnType<typeof getCachedBatches>>[number];


const EVENT_TYPES = [
  { key: 'DEATH', label: 'Mort' },
  { key: 'ENTRY', label: 'Entrée' },
  { key: 'EXIT', label: 'Sortie' },
  { key: 'BIRTH', label: 'Naissance' },
  { key: 'SALE', label: 'Vente' },
  { key: 'ADJUSTMENT', label: 'Ajustement' },
];

export function BatchesScreen({ navigation }: any) {
  const [batches, setBatches] = useState<Batch[]>([]);
  const [filter, setFilter] = useState('');

  useFocusEffect(
    useCallback(() => {
      // Les volailles ont leur écran : « Poules et œufs ».
      void getCachedBatches().then((list) => setBatches(list.filter((b) => b.species_code !== 'POULTRY')));
    }, [])
  );

  const species = [...new Set(batches.map((b) => b.species_code).filter(Boolean))];
  const shown = batches.filter((b) => !filter || b.species_code === filter);

  return (
    <FormPage>
      <KpiGrid
        items={[
          { label: 'Lots actifs', value: shown.length },
          {
            label: 'Têtes',
            value: shown.reduce((s, b) => s + Number(b.current_count || 0), 0),
          },
        ]}
      />
      {species.length > 1 && (
        <ChipRow
          options={[
            { key: '', label: 'Tous' },
            ...species.map((c) => ({ key: c, label: SPECIES[c] || c })),
          ]}
          value={filter}
          onChange={setFilter}
        />
      )}
      <ListCard empty="Aucun lot. Synchronisez d’abord.">
        {shown.map((b) => (
          <ListRow
            key={b.id}
            icon="leaf"
            title={`${b.code} · ${b.name}`}
            subtitle={SPECIES[b.species_code] || b.species_code}
            value={`${b.current_count}`}
            onPress={() => navigation.navigate('BatchDetail', { batch: b })}
          />
        ))}
      </ListCard>
    </FormPage>
  );
}

/** Effectif d'un lot et saisie d'un événement, même sans réseau. */
export function BatchDetailScreen({ navigation, route }: any) {
  const batch: Batch = route.params.batch;
  const poultry = batch.species_code === 'POULTRY';
  const [eventType, setEventType] = useState('DEATH');
  const [quantity, setQuantity] = useState('1');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const qty = Math.round(Number(quantity.replace(',', '.')));
    if (!qty) {
      Alert.alert('Quantité', 'Indiquez une quantité positive.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_BATCH_EVENT', {
        batch: batch.id,
        event_type: eventType,
        quantity: qty,
        reason: reason.trim(),
        event_date: isoDay(),
      });
      await confirmQueued('Événement enregistré');
      navigation.goBack();
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton label="Enregistrer l’événement" onPress={save} busy={busy} />
      }
    >
      <KpiGrid
        items={[
          { label: batch.name, value: batch.code, hint: batch.building_name || undefined },
          {
            label: 'Effectif',
            value: batch.current_count,
            hint: poultry ? 'poules' : SPECIES[batch.species_code] || 'têtes',
          },
        ]}
      />
      <SectionHead title="Nouvel événement" />
      <ChipRow
        options={EVENT_TYPES.filter((t) => !poultry || t.key !== 'BIRTH')}
       value={eventType} onChange={setEventType} />
      <Stepper
        label={poultry ? 'Nombre de poules' : 'Nombre de têtes'}
        value={quantity}
        onChange={setQuantity}
        min={1}
      />
      <TextBox
        label="Motif"
        value={reason}
        onChangeText={setReason}
        placeholder="Ex. maladie, transfert…"
      />
    </FormPage>
  );
}
