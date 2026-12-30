import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Segmented } from '../blocks';
import {
  ChipRow,
  confirmQueued,
  FormPage,
  InfoCard,
  isoDay,
  Pair,
  SelectField,
  TextBox,
} from '../form';
import { litersText } from '../labels';
import { useShell } from '../shell/ShellContext';
import { enqueueOperation, getCachedDairyFemales } from '../sync';
import { PrimaryButton } from '../ui';
import { ProductionView } from './ProductionView';

const SPECIES = [
  { key: 'CATTLE', label: 'Vaches' },
  { key: 'GOAT', label: 'Chèvres' },
  { key: 'SHEEP', label: 'Brebis' },
];

const num = (v: string) => Number(v.replace(',', '.')) || 0;
const nowSession = () => (new Date().getHours() < 14 ? 'MORNING' : 'EVENING');

export function MilkScreen({ route, navigation }: any) {
  const { roleCode } = useShell();
  if (roleCode !== 'FARM_MANAGER') return <ProductionView first="milk" />;
  return <MilkForm route={route} navigation={navigation} />;
}

/** Saisie d'une traite ; fonctionne sans réseau comme la collecte d'œufs. */
function MilkForm({ route, navigation }: any) {
  const [session, setSession] = useState(nowSession());
  const [species, setSpecies] = useState('CATTLE');
  const [females, setFemales] = useState<any[]>([]);
  const [animalId, setAnimalId] = useState('');
  const [heads, setHeads] = useState('');
  const [liters, setLiters] = useState('');
  const [home, setHome] = useState('');
  const [lost, setLost] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Litres dictés depuis la saisie vocale.
  const spoken = route?.params?.liters;
  React.useEffect(() => {
    if (spoken) setLiters(String(spoken).replace('.', ','));
  }, [spoken]);

  // Chiffres repris d’un rapport du journal.
  const prefill = route?.params?.prefill;
  React.useEffect(() => {
    if (!prefill) return;
    setLiters(String(prefill.total || '').replace('.', ','));
    setLost(String(prefill.lost || '').replace('.', ','));
  }, [prefill]);

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      setSession(nowSession());
      void getCachedDairyFemales(species).then((list) => {
        if (alive) setFemales(list);
      });
      return () => {
        alive = false;
      };
    }, [species])
  );

  const total = num(liters);
  const toSell = Math.round((total - num(home) - num(lost)) * 100) / 100;

  const save = async () => {
    if (total <= 0) {
      Alert.alert('Litres', 'Indiquez le nombre de litres traits.');
      return;
    }
    if (toSell < 0) {
      Alert.alert('Litres', 'La part gardée et les pertes dépassent les litres traits.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_MILK_COLLECTION', {
        species_code: species,
        animal: animalId || null,
        session,
        animals_milked: animalId ? 1 : Math.round(num(heads)) || null,
        quantity_l: total,
        home_use_l: num(home),
        lost_l: num(lost),
        notes: notes.trim(),
        collected_at: prefill?.date || isoDay(),
        ...(prefill ? { report: prefill.report } : {}),
      });
      setAnimalId('');
      setLiters('');
      setHome('');
      setLost('');
      setNotes('');
      navigation.setParams({ prefill: undefined });
      await confirmQueued(`Traite enregistrée : ${litersText(total)} L`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton label="Enregistrer la traite" onPress={save} busy={busy} />
      }
    >
      <Segmented
        options={[
          { key: 'MORNING', label: 'Matin' },
          { key: 'EVENING', label: 'Soir' },
        ]}
        value={session}
        onChange={setSession}
      />
      <ChipRow
        label="Femelles traites"
        options={SPECIES}
        value={species}
        onChange={(k: string) => {
          setSpecies(k);
          setAnimalId('');
        }}
      />
      {females.length > 0 && (
        <SelectField
          label="Animal"
          value={animalId}
          onChange={setAnimalId}
          clearLabel="Tout le troupeau"
          options={females.map((a) => ({
            key: a.id,
            label: [a.internal_id, a.name].filter(Boolean).join(' · '),
          }))}
        />
      )}
      <Pair>
        <TextBox
          label="Litres traits"
          keyboardType="decimal-pad"
          placeholder="12,5"
          value={liters}
          onChangeText={setLiters}
        />
        {!animalId && (
          <TextBox
            label="Nombre de têtes"
            keyboardType="number-pad"
            value={heads}
            onChangeText={setHeads}
          />
        )}
      </Pair>
      <Pair>
        <TextBox
          label="Gardés à la ferme"
          keyboardType="decimal-pad"
          placeholder="Famille, berger, petits"
          value={home}
          onChangeText={setHome}
        />
        <TextBox
          label="Perdus ou tournés"
          keyboardType="decimal-pad"
          value={lost}
          onChangeText={setLost}
        />
      </Pair>
      {total > 0 && <InfoCard rows={[['Lait à vendre', `${litersText(toSell)} L`]]} />}
      <TextBox label="Remarque (facultatif)" value={notes} onChangeText={setNotes} />
    </FormPage>
  );
}
