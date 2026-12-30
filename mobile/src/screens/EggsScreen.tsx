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

export function EggsScreen({ route, navigation }: any) {
  const { roleCode } = useShell();
  return roleCode === 'FARM_MANAGER' ? <EggsForm route={route} navigation={navigation} /> : <ProductionView first="eggs" />;
}

function EggsForm({ route, navigation }: any) {
  const [batches, setBatches] = useState<any[]>([]);
  const [buildings, setBuildings] = useState<any[]>([]);
  const [eggsPerTray, setEggsPerTray] = useState(30);
  const [batchId, setBatchId] = useState('');
  const [buildingId, setBuildingId] = useState('');
  const [trays, setTrays] = useState('0');
  const [loose, setLoose] = useState('0');
  const [broken, setBroken] = useState('0');
  const [grade, setGrade] = useState('M');
  const [detailed, setDetailed] = useState(false);
  const [grades, setGrades] = useState(NO_DETAIL);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  // Chiffres repris d’un rapport du journal.
  const prefill = route?.params?.prefill;
  React.useEffect(() => {
    if (!prefill) return;
    const eggs = Math.round(Number(prefill.total) || 0);
    setTrays(String(Math.floor(eggs / eggsPerTray)));
    setLoose(String(eggs % eggsPerTray));
    setBroken(String(Math.round(Number(prefill.lost) || 0)));
  }, [prefill, eggsPerTray]);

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
  const looseN = Math.round(num(loose));
  const gross = traysN * eggsPerTray + looseN;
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
    if (gross <= 0) {
      Alert.alert('Œufs', 'Indiquez les plateaux ou les œufs ramassés.');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        batch: batchId,
        building: buildingId || null,
        ...(looseN > 0
          ? { unit_mode: 'EGG', quantity: gross }
          : { unit_mode: 'TRAY', trays_count: traysN }),
        broken: brokenN,
        notes: notes.trim(),
        collected_at: prefill?.date || isoDay(),
        ...(prefill ? { report: prefill.report } : {}),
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
      setLoose('0');
      setBroken('0');
      setNotes('');
      setGrades(NO_DETAIL);
      navigation.setParams({ prefill: undefined });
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
      <Stepper label="Œufs en plus des plateaux" value={loose} onChange={setLoose} unit="œufs" />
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
      {gross > 0 && (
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
