import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  createBatch,
  createFacility,
  createPoultryType,
  fetchPoultryTypes,
  fetchSpecies,
  FlockBuilding,
  PoultryType,
  updateBuilding,
} from '../api';
import { Segmented } from '../blocks';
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
  CachedBatch,
  enqueueOperation,
  flockLabel,
  getCachedBatches,
  getCachedBuildings,
  getEggsPerTray,
  pullAndCache,
} from '../sync';
import { useShell } from '../shell/ShellContext';
import { GhostButton, PrimaryButton } from '../ui';
import { FlocksView } from './FlocksView';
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
  return roleCode === 'FARM_MANAGER' ? <PoultryScreen route={route} navigation={navigation} /> : <ProductionView first="eggs" />;
}

type View = 'houses' | 'collect' | 'new' | 'house';

/** Poules et œufs au même endroit : les enclos et leurs lots, puis la collecte. */
function PoultryScreen({ route, navigation }: any) {
  const params = route?.params;
  const [view, setView] = useState<View>(params?.prefill || params?.collect ? 'collect' : 'houses');
  const [batchId, setBatchId] = useState('');
  const [house, setHouse] = useState<FlockBuilding>();

  // Arrivée par le raccourci « Œufs » ou par un rapport du journal.
  React.useEffect(() => {
    if (params?.prefill || params?.collect) setView('collect');
  }, [params?.prefill, params?.collect]);

  if (view === 'new') return <NewFlock onDone={() => setView('houses')} />;
  if (view === 'house') return <HouseForm house={house} onDone={() => setView('houses')} />;
  const tabs = (
    <Segmented
      options={[
        { key: 'houses', label: 'Enclos' },
        { key: 'collect', label: 'Collecte d’œufs' },
      ]}
      value={view}
      onChange={(v) => {
        navigation.setParams({ collect: undefined });
        setView(v as View);
      }}
    />
  );
  if (view === 'collect') {
    return <EggsForm key={batchId} first={batchId} tabs={tabs} route={route} navigation={navigation} />;
  }
  return (
    <FormPage>
      {tabs}
      <FlocksView
        kpis
        days="7"
        onCollect={(id) => {
          setBatchId(id);
          setView('collect');
        }}
        onHouse={(h) => {
          setHouse(h);
          setView('house');
        }}
        onOpen={(f, building_name) =>
          navigation.navigate('BatchDetail', {
            batch: { ...f, species_code: 'POULTRY', building_name },
          })
        }
      />
      <Pair>
        <GhostButton label="Nouveau lot" onPress={() => setView('new')} />
        <GhostButton
          label="Nouvel enclos"
          onPress={() => {
            setHouse(undefined);
            setView('house');
          }}
        />
      </Pair>
    </FormPage>
  );
}

/** Valeur « + Nouvel enclos » ou « + Autre type » d'une liste. */
const NEW = 'new';

/** Nom et type d'un enclos ; le type peut être créé au passage. */
function useHouse(house?: FlockBuilding) {
  const [types, setTypes] = useState<PoultryType[]>([]);
  const [name, setName] = useState(house?.name || '');
  const [type, setType] = useState(house?.type_id || '');
  const [typeName, setTypeName] = useState('');
  const [lays, setLays] = useState('no');

  React.useEffect(() => {
    void fetchPoultryTypes()
      .then(setTypes)
      .catch(() => setTypes([]));
  }, []);

  const problem = !name.trim()
    ? 'Donnez un nom à l’enclos.'
    : !type
      ? 'Choisissez le type d’enclos.'
      : type === NEW && !typeName.trim()
        ? 'Donnez un nom au nouveau type.'
        : '';

  const save = async () => {
    let poultry_type = type;
    if (type === NEW) {
      const made = await createPoultryType({ name: typeName.trim(), lays_eggs: lays === 'yes' });
      poultry_type = made.id;
      // Si l'enclos est refusé, le type existe déjà : on le garde choisi.
      setTypes((prev) => [...prev, made]);
      setType(made.id);
    }
    if (house) return updateBuilding(house.id, { name: name.trim(), poultry_type });
    return createFacility('buildings', {
      code: name.trim().toUpperCase().slice(0, 50),
      name: name.trim(),
      building_type: 'POULTRY_HOUSE',
      poultry_type,
    });
  };

  const fields = (
    <>
      <TextBox label="Nom de l’enclos" value={name} onChangeText={setName} placeholder="Ex. Enclos 1" />
      <SelectField
        label="Type d’enclos"
        value={type}
        onChange={setType}
        options={[
          ...types.map((t) => ({ key: t.id, label: t.name })),
          { key: NEW, label: '+ Autre type' },
        ]}
      />
      {type === NEW && (
        <>
          <TextBox
            label="Nom du nouveau type"
            value={typeName}
            onChangeText={setTypeName}
            maxLength={60}
            placeholder="Ex. Reproducteurs"
          />
          <ChipRow
            label="Ces volailles pondent des œufs ?"
            options={[
              { key: 'yes', label: 'Oui' },
              { key: 'no', label: 'Non' },
            ]}
            value={lays}
            onChange={setLays}
          />
        </>
      )}
    </>
  );
  return { fields, problem, save };
}

/** Nouvel enclos, ou enclos à renommer ou à changer de type. */
function HouseForm({ house, onDone }: { house?: FlockBuilding; onDone: () => void }) {
  const form = useHouse(house);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (form.problem) {
      Alert.alert('Enclos', form.problem);
      return;
    }
    setBusy(true);
    try {
      await form.save();
      await pullAndCache().catch(() => null);
      onDone();
    } catch (e: any) {
      Alert.alert('Enclos non enregistré', e?.message || 'Vérifiez le réseau, puis réessayez.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormPage
      footer={
        <Pair>
          <GhostButton label="Annuler" onPress={onDone} />
          <PrimaryButton label="Enregistrer" onPress={save} busy={busy} />
        </Pair>
      }
    >
      {form.fields}
    </FormPage>
  );
}

/** Un lot, un enclos, un nombre de têtes : aucune fiche par poule. */
function NewFlock({ onDone }: { onDone: () => void }) {
  const [houses, setHouses] = useState<{ id: string; name: string }[]>([]);
  const [house, setHouse] = useState('');
  const form = useHouse();
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [count, setCount] = useState('');
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    void getCachedBuildings().then((list) => {
      setHouses(list);
      if (list.length < 2) setHouse(list[0]?.id || NEW);
    });
  }, []);

  const save = async () => {
    const heads = Number(count);
    const problem = !house ? 'Indiquez l’enclos où va ce lot.' : house === NEW ? form.problem : '';
    if (problem) {
      Alert.alert('Enclos', problem);
      return;
    }
    if (!code.trim() || !heads) {
      Alert.alert('Champs manquants', 'Le code du lot et le nombre de têtes sont obligatoires.');
      return;
    }
    setBusy(true);
    try {
      let building = house;
      if (house === NEW) {
        const made = await form.save();
        building = made.id;
        // Si le lot est refusé, l'enclos existe déjà : on le garde choisi.
        setHouses((prev) => [...prev, made]);
        setHouse(made.id);
      }
      const species = (await fetchSpecies()).find((s: any) => s.code === 'POULTRY');
      await createBatch({
        code: code.trim(),
        name: name.trim() || code.trim(),
        species: species?.id,
        building,
        initial_count: heads,
        formed_at: isoDay(),
      });
      await pullAndCache().catch(() => null);
      onDone();
    } catch (e: any) {
      Alert.alert('Lot non créé', e?.message || 'Vérifiez le réseau, puis réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <Pair>
          <GhostButton label="Annuler" onPress={onDone} />
          <PrimaryButton label="Créer le lot" onPress={save} busy={busy} />
        </Pair>
      }
    >
      <SelectField
        label="Enclos"
        value={house}
        onChange={setHouse}
        options={[
          ...houses.map((h) => ({ key: h.id, label: h.name })),
          { key: NEW, label: '+ Nouvel enclos' },
        ]}
      />
      {house === NEW && form.fields}
      <Pair>
        <TextBox label="Code du lot" value={code} onChangeText={setCode} placeholder="Ex. P-12" />
        <TextBox
          label="Nombre de têtes"
          value={count}
          onChangeText={(t) => setCount(t.replace(/\D/g, ''))}
          keyboardType="number-pad"
        />
      </Pair>
      <TextBox
        label="Nom (facultatif)"
        value={name}
        onChangeText={setName}
        placeholder="Ex. Pondeuses rousses"
      />
    </FormPage>
  );
}

function EggsForm({ route, navigation, tabs, first }: any) {
  const [batches, setBatches] = useState<CachedBatch[]>([]);
  const [eggsPerTray, setEggsPerTray] = useState(30);
  const [batchId, setBatchId] = useState<string>(first);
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
        const b = (await getCachedBatches('POULTRY')).filter((x) => x.lays_eggs !== '0');
        setBatches(b);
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
      {tabs}
      <SelectField
        label="Lot et enclos"
        value={batchId}
        onChange={setBatchId}
        options={batches.map((b) => ({
          key: b.id,
          label: flockLabel(b),
        }))}
        empty="Aucun lot de pondeuses. Synchronisez d’abord."
      />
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
