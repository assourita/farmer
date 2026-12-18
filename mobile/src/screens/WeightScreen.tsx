import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  confirmQueued,
  FormPage,
  isoDay,
  SelectField,
  Stepper,
  TextBox,
} from '../form';
import { enqueueOperation, getCachedAnimals } from '../sync';
import { PrimaryButton } from '../ui';

export function WeightScreen() {
  const [animals, setAnimals] = useState<any[]>([]);
  const [animalId, setAnimalId] = useState('');
  const [weight, setWeight] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void getCachedAnimals().then(setAnimals);
    }, [])
  );

  const save = async () => {
    const kg = Number(weight.replace(',', '.'));
    if (!animalId || !kg || kg <= 0) {
      Alert.alert('Champs manquants', 'Choisissez un animal et indiquez son poids.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_WEIGHT_RECORD', {
        animal_id: animalId,
        weight_kg: String(kg),
        notes: notes.trim(),
        recorded_at: isoDay(),
      });
      // Prêt pour l'animal suivant.
      setAnimalId('');
      setWeight('');
      setNotes('');
      await confirmQueued('Pesée enregistrée');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton
          label="Enregistrer la pesée"
          onPress={save}
          busy={busy}
          disabled={!animalId || !weight}
        />
      }
    >
      <SelectField
        label="Animal"
        value={animalId}
        onChange={setAnimalId}
        options={animals.map((a) => ({
          key: a.id,
          label: a.name ? `${a.internal_id} · ${a.name}` : a.internal_id,
          hint: a.tag_number ? `Boucle ${a.tag_number}` : undefined,
        }))}
      />
      <Stepper label="Poids" value={weight} onChange={setWeight} unit="kg" />
      <TextBox label="Remarque" value={notes} onChangeText={setNotes} multiline />
    </FormPage>
  );
}
