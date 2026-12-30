import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  ChipRow,
  confirmQueued,
  FormPage,
  InfoCard,
  isoDay,
  Pair,
  SelectField,
  Stepper,
  TextBox,
} from '../form';
import {
  enqueueOperation,
  getCachedBatches,
  getCachedBuildings,
  getEggsPerTray,
} from '../sync';
import { useShell } from '../shell/ShellContext';
import { GhostButton, PrimaryButton } from '../ui';
import { ProductionView } from './ProductionView';

const GRADES = [
  { key: 'S', label: 'Petit' },
  { key: 'M', label: 'Moyen' },
  { key: 'L', label: 'Gros' },
  { key: 'XL', label: 'Extra' },
];
const DETAIL_GRADES = [...GRADES, { key: 'REJECT', label: 'Déclassés' }];
const NO_DETAIL: Record<string, string> = {};

export function EggsScreen() {
  const { roleCode } = useShell();
  return roleCode === 'FARM_MANAGER' ? <EggsForm /> : <ProductionView first="eggs" />;
}

function EggsForm() {
  const [batches, setBatches] = useState<any[]>([]);
  const [buildings, setBuildings] = useState<any[]>([]);
  const [eggsPerTray, setEggsPerTray] = useState(30);
  const [batchId, setBatchId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [trays, setTrays] = useState('0');
  const [broken, setBroken] = useState('0');
  const [grade, setGrade] = useState('M');
  const [detailed, setDetailed] = useState(false);
  const [grades, setGrades] = useState(NO_DETAIL);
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

  const num = (v: string) => Number(v.replace(',', '.')) || 0;
  const traysN = Math.round(num(trays));
  const brokenN = Math.round(num(broken));
  const gross = traysN * eggsPerTray;
  const net = Math.max(0, gross - brokenN);
  const heads = Number(batches.find((b) => b.id === batchId)?.current_count || 0);
  const percent = (part: number, whole: number) =>
    whole > 0
      ? `${((part / whole) * 100).toFixed(1).replace('.', ',')} %`
      : undefined;

  const save = async () => {
    if (!batchId) {
      Alert.alert('Lot manquant', 'Choisissez un lot de pondeuses.');
      return;
    }
    if (traysN <= 0) {
      Alert.alert('Plateaux', 'Indiquez le nombre de plateaux ramassés.');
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
        collected_at: isoDay(),
      };
      if (detailed) {
        const g: Record<string, number> = {};
        for (const { key } of DETAIL_GRADES) {
          const n = Math.round(num(grades[key] || ''));
          if (n > 0) g[key] = n;
        }
        if (Object.keys(g).length) payload.grades = g;
      } else {
        payload.grades = { [grade]: net };
      }
      await enqueueOperation('CREATE_EGG_COLLECTION', payload);
      setTrays('0');
      setBroken('0');
      setNotes('');
      setGrades(NO_DETAIL);
      await confirmQueued(`Collecte enregistrée : ${net} œufs`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton
          label="Enregistrer la collecte"
          onPress={save}
          busy={busy}
          disabled={!batches.length}
        />
      }
    >
      <SelectField
        label="Lot"
        value={batchId}
        onChange={setBatchId}
        options={batches.map((b) => ({
          key: b.id,
          label: `${b.code} · ${b.name} (${b.current_count})`,
        }))}
        empty="Aucun lot de volailles. Synchronisez d’abord."
      />
      {buildings.length > 0 && (
        <SelectField
          label="Poulailler"
          value={buildingId}
          onChange={setBuildingId}
          clearLabel="Non précisé"
          options={buildings.map((b) => ({
            key: b.id,
            label: `${b.code} · ${b.name}`,
          }))}
        />
      )}
      <Stepper
        label="Œufs ramassés"
        value={trays}
        onChange={setTrays}
        unit={`plateaux · ${gross} œufs`}
      />
      <Stepper
        label="Œufs cassés"
        value={broken}
        onChange={setBroken}
        unit="œufs"
      />
      {detailed ? (
        <>
          {[0, 2, 4].map((i) => (
            <Pair key={i}>
              {DETAIL_GRADES.slice(i, i + 2).map((g) => (
                <TextBox
                  key={g.key}
                  label={g.label}
                  keyboardType="number-pad"
                  value={grades[g.key] || ''}
                  onChangeText={(t) =>
                    setGrades((prev) => ({ ...prev, [g.key]: t }))
                  }
                />
              ))}
            </Pair>
          ))}
        </>
      ) : (
        <ChipRow
          label="Calibre principal"
          options={GRADES}
          value={grade}
          onChange={setGrade}
        />
      )}
      <GhostButton
        label={detailed ? 'Un seul calibre' : 'Détailler par calibre'}
        onPress={() => setDetailed((v) => !v)}
      />
      {traysN > 0 && (
        <InfoCard
          rows={[
            ['Œufs bons', String(net)],
            ['Taux de ponte', percent(gross, heads)],
            ['Casse', percent(brokenN, gross)],
          ]}
        />
      )}
      <TextBox label="Remarque (facultatif)" value={notes} onChangeText={setNotes} />
    </FormPage>
  );
}
