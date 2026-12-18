import React, { useCallback, useState } from 'react';
import { Alert, Linking } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  createHealthRecordOnline,
  uploadHealthPhotos,
  createVaccinationProtocol,
  decideHealthRecord,
  fetchHealthCalendar,
  fetchHealthNotifyLogs,
  fetchHealthRecords,
  fetchPendingHealthRecords,
  fetchSpecies,
  fetchVaccinationProtocols,
  patchHealthRecord,
  prepareHealthNotify,
} from '../api';
import {
  Banner,
  ListCard,
  ListRow,
  SectionHead,
  Segmented,
} from '../blocks';
import {
  ChipRow,
  confirmQueued,
  DayPicker,
  FormPage,
  frDay,
  InfoCard,
  isoDay,
  Option,
  Pair,
  SelectField,
  TextBox,
} from '../form';
import { useShell } from '../shell/ShellContext';
import { PhotoPicker, PickedPhoto } from '../components/PhotoPicker';
import { enqueueOperation, getCachedAnimals, getCachedBatches } from '../sync';
import { GhostButton, PrimaryButton } from '../ui';

const RECORD_TYPES: Record<string, string> = {
  OBSERVATION: 'Observation',
  DISEASE: 'Maladie',
  CONSULTATION: 'Consultation',
  TREATMENT: 'Traitement',
  VACCINATION: 'Vaccination',
  INTERVENTION: 'Intervention',
};
const TYPE_OPTIONS = Object.entries(RECORD_TYPES).map(([key, label]) => ({
  key,
  label,
}));

const SYMPTOMS = [
  'Toux / respiration',
  'Diarrhée',
  'Ne mange pas',
  'Blessure',
  'Boiterie',
  'Mort',
  'Autre',
].map((s) => ({ key: s, label: s }));

/** Rôles qui valident les signalements ; les autres signalent. */
const REVIEWERS = new Set(['VET', 'FARM_MANAGER', 'LIVESTOCK_MANAGER']);
/** Rôles dont les actes cliniques sont validés directement. */
const CLINICAL = new Set(['VET', 'FARM_MANAGER']);

const onlyDigits = (v: string) => v.replace(/\D/g, '');

function recordTitle(r: any) {
  return (
    r.diagnosis || r.symptoms || r.medication || RECORD_TYPES[r.record_type] || 'Acte'
  );
}

function recordTarget(r: any) {
  return r.batch_label || r.animal_label || '';
}

function useTargets() {
  const [animals, setAnimals] = useState<Option[]>([]);
  const [batches, setBatches] = useState<Option[]>([]);
  useFocusEffect(
    useCallback(() => {
      void (async () => {
        setAnimals(
          ((await getCachedAnimals()) as any[]).map((a) => ({
            key: a.id,
            label: a.name ? `${a.internal_id} · ${a.name}` : a.internal_id,
            hint: a.tag_number ? `Boucle ${a.tag_number}` : undefined,
          }))
        );
        setBatches(
          (await getCachedBatches()).map((b) => ({
            key: b.id,
            label: `${b.code} · ${b.name} (${b.current_count})`,
          }))
        );
      })();
    }, [])
  );
  return { animals, batches };
}

export function HealthScreen(props: any) {
  const { roleCode } = useShell();
  return REVIEWERS.has(roleCode) ? (
    <HealthBoard {...props} />
  ) : (
    <HealthReport />
  );
}

/** Signalement du terrain : attend ensuite la validation du vétérinaire. */
export function HealthReport() {
  const { animals, batches } = useTargets();
  const [target, setTarget] = useState<'animal' | 'batch'>('animal');
  const [animalId, setAnimalId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [symptom, setSymptom] = useState(SYMPTOMS[0].key);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const id = target === 'animal' ? animalId : batchId;
    if (!id) {
      Alert.alert(
        target === 'animal' ? 'Animal manquant' : 'Lot manquant',
        'Choisissez qui est concerné.'
      );
      return;
    }
    setBusy(true);
    try {
      const record = {
        record_type: 'DISEASE',
        symptoms: symptom,
        observations: note.trim(),
        recorded_at: isoDay(),
      };
      if (target === 'animal') {
        await enqueueOperation('CREATE_HEALTH_RECORD', { ...record, animal_id: id });
        await confirmQueued(
          'Signalement enregistré',
          'Le vétérinaire devra le valider.'
        );
      } else {
        // La file hors ligne du serveur n'accepte que des animaux.
        if (!(await NetInfo.fetch()).isConnected) {
          Alert.alert(
            'Réseau nécessaire',
            'Le signalement d’un lot entier demande du réseau. Sans réseau, signalez un animal.'
          );
          return;
        }
        await createHealthRecordOnline({ ...record, batch: id });
        Alert.alert('Signalement envoyé', 'Le vétérinaire devra le valider.');
      }
      setNote('');
    } catch (e: any) {
      Alert.alert('Signalement non envoyé', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton label="Envoyer le signalement" onPress={save} busy={busy} />
      }
    >
      <Segmented
        options={[
          { key: 'animal', label: 'Un animal' },
          { key: 'batch', label: 'Un lot' },
        ]}
        value={target}
        onChange={setTarget}
      />
      {target === 'animal' ? (
        <SelectField
          label="Animal"
          value={animalId}
          onChange={setAnimalId}
          options={animals}
        />
      ) : (
        <SelectField
          label="Lot"
          value={batchId}
          onChange={setBatchId}
          options={batches}
        />
      )}
      <ChipRow
        label="Que se passe-t-il ?"
        options={SYMPTOMS}
        value={symptom}
        onChange={setSymptom}
      />
      <TextBox
        label="Note (nombre touché, depuis quand…)"
        value={note}
        onChangeText={setNote}
        multiline
      />
      <Banner
        icon="heart"
        tone="info"
        text="Le signalement reste « en attente » jusqu’à la validation du vétérinaire."
      />
    </FormPage>
  );
}

type Board = 'pending' | 'reminders' | 'history';

function HealthBoard({ navigation, route }: any) {
  const { roleCode } = useShell();
  const [view, setView] = useState<Board>(route?.params?.view || 'pending');
  const [pending, setPending] = useState<any[]>([]);
  const [reminders, setReminders] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState('');

  const asked: Board | undefined = route?.params?.view;
  React.useEffect(() => {
    if (!asked) return;
    setView(asked);
    navigation.setParams({ view: undefined });
  }, [asked, navigation]);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const net = await NetInfo.fetch();
        setOnline(!!net.isConnected);
        if (!net.isConnected) return;
        try {
          const [p, c, h] = await Promise.all([
            fetchPendingHealthRecords(),
            fetchHealthCalendar(isoDay(-30), isoDay(30)),
            fetchHealthRecords(),
          ]);
          setPending(p);
          setReminders(c.results || []);
          setHistory(h.filter((r) => r.validation_status !== 'PENDING'));
          setError('');
        } catch (e: any) {
          setError(e?.message || 'Chargement impossible');
        }
      })();
    }, [])
  );

  const today = isoDay();
  const late = reminders.filter((r) => r.overdue || r.due_date < today);
  const coming = reminders.filter((r) => !late.includes(r));
  const n = (list: any[]) => (list.length ? ` (${list.length})` : '');

  const reminderRow = (r: any, i: number, isLate: boolean) => (
    <ListRow
      key={`${r.due_date}-${r.label}-${i}`}
      icon="cal"
      tone={isLate ? 'danger' : 'warn'}
      title={r.label || 'Suivi sanitaire'}
      subtitle={[r.batch_label || r.animal_label, frDay(r.due_date)]
        .filter(Boolean)
        .join(' · ')}
      pill={isLate ? 'Retard' : undefined}
      onPress={() => navigation.navigate('HealthNotify', { reminder: r })}
    />
  );

  return (
    <FormPage
      footer={
        // Le vétérinaire a déjà ce raccourci au centre de la barre.
        roleCode === 'VET' ? null : (
          <PrimaryButton
            label="Nouvel acte de santé"
            onPress={() => navigation.navigate('HealthForm')}
          />
        )
      }
    >
      <Segmented
        options={[
          { key: 'pending', label: `À valider${n(pending)}` },
          { key: 'reminders', label: `Rappels${n(reminders)}` },
          { key: 'history', label: 'Historique' },
        ]}
        value={view}
        onChange={setView}
      />
      {!online && (
        <Banner
          icon="wifiOff"
          tone="warn"
          text="Hors ligne : seule la saisie d’un acte est possible."
        />
      )}
      {!!error && <Banner icon="alert" tone="danger" text={error} />}

      {view === 'pending' && (
        <ListCard empty="Aucun signalement à valider.">
          {pending.map((r) => (
            <ListRow
              key={r.id}
              icon="heart"
              tone="warn"
              title={recordTitle(r)}
              subtitle={`${recordTarget(r)} · ${frDay(r.recorded_at)}`}
              pill="En attente"
              onPress={() => navigation.navigate('HealthReview', { record: r })}
            />
          ))}
        </ListCard>
      )}

      {view === 'reminders' && (
        <>
          {late.length > 0 && (
            <>
              <SectionHead title="En retard" />
              <ListCard>{late.map((r, i) => reminderRow(r, i, true))}</ListCard>
            </>
          )}
          <SectionHead title="Dans les 30 jours" />
          <ListCard empty="Aucun rappel à venir.">
            {coming.map((r, i) => reminderRow(r, i, false))}
          </ListCard>
          <GhostButton
            label="Protocoles de vaccination"
            onPress={() => navigation.navigate('Protocols')}
          />
        </>
      )}

      {view === 'history' && (
        <ListCard empty="Aucun acte enregistré.">
          {history.map((r) => {
            const rejected = r.validation_status === 'REJECTED';
            return (
              <ListRow
                key={r.id}
                icon={rejected ? 'x' : 'check'}
                tone={rejected ? 'danger' : 'ok'}
                title={recordTitle(r)}
                subtitle={[
                  RECORD_TYPES[r.record_type],
                  recordTarget(r),
                  frDay(r.recorded_at),
                ]
                  .filter(Boolean)
                  .join(' · ')}
                pill={rejected ? 'Rejeté' : undefined}
              />
            );
          })}
        </ListCard>
      )}
    </FormPage>
  );
}

/** Le vétérinaire complète le signalement, puis le valide ou le rejette. */
export function HealthReviewScreen({ navigation, route }: any) {
  const r = route.params.record;
  const [diagnosis, setDiagnosis] = useState(r.diagnosis || '');
  const [medication, setMedication] = useState(r.medication || '');
  const [dosage, setDosage] = useState(r.dosage || '');
  const [duration, setDuration] = useState(
    r.duration_days ? String(r.duration_days) : ''
  );
  const [cost, setCost] = useState(r.cost_xof ? onlyDigits(String(Math.round(Number(r.cost_xof)))) : '');
  const [next, setNext] = useState((r.next_action_at || '').slice(0, 10));
  const [busy, setBusy] = useState(false);

  const decide = async (decision: 'validate' | 'reject') => {
    setBusy(true);
    try {
      if (decision === 'validate') {
        await patchHealthRecord(r.id, {
          diagnosis: diagnosis.trim(),
          medication: medication.trim(),
          dosage: dosage.trim(),
          duration_days: Number(duration) || null,
          cost_xof: cost || null,
          next_action_at: next || null,
        });
      }
      await decideHealthRecord(r.id, decision);
      navigation.goBack();
    } catch (e: any) {
      Alert.alert('Décision non enregistrée', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const confirmReject = () =>
    Alert.alert('Rejeter ce signalement ?', recordTitle(r), [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Rejeter', style: 'destructive', onPress: () => void decide('reject') },
    ]);

  return (
    <FormPage
      footer={
        <Pair>
          <GhostButton
            label="Rejeter"
            tone="danger"
            onPress={confirmReject}
            disabled={busy}
          />
          <PrimaryButton
            label="Valider"
            onPress={() => decide('validate')}
            busy={busy}
          />
        </Pair>
      }
    >
      <InfoCard
        rows={[
          ['Concerne', recordTarget(r)],
          ['Signalé le', frDay(r.recorded_at)],
          ['Symptômes', r.symptoms],
          ['Note', r.observations],
        ]}
      />
      <TextBox
        label="Diagnostic"
        value={diagnosis}
        onChangeText={setDiagnosis}
        placeholder="Ex. Suspicion de mycoplasmose"
      />
      <Pair>
        <TextBox label="Médicament" value={medication} onChangeText={setMedication} />
        <TextBox
          label="Durée (jours)"
          value={duration}
          onChangeText={(t) => setDuration(onlyDigits(t))}
          keyboardType="number-pad"
        />
      </Pair>
      <TextBox label="Posologie" value={dosage} onChangeText={setDosage} />
      <TextBox
        label="Coût en FCFA"
        value={cost}
        onChangeText={(t) => setCost(onlyDigits(t))}
        keyboardType="number-pad"
      />
      <DayPicker
        label="Prochain contrôle"
        value={next}
        onChange={setNext}
        days={[1, 3, 5, 7, 14]}
      />
    </FormPage>
  );
}

export function HealthFormScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const { animals, batches } = useTargets();
  const [type, setType] = useState('VACCINATION');
  const [target, setTarget] = useState<'animal' | 'batch'>('animal');
  const [animalId, setAnimalId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [protocols, setProtocols] = useState<any[]>([]);
  const [protocolId, setProtocolId] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [medication, setMedication] = useState('');
  const [dosage, setDosage] = useState('');
  const [cost, setCost] = useState('');
  const [next, setNext] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const net = await NetInfo.fetch();
        setOnline(!!net.isConnected);
        if (net.isConnected) {
          setProtocols(await fetchVaccinationProtocols().catch(() => []));
        }
      })();
    }, [])
  );

  const save = async () => {
    const id = target === 'animal' ? animalId : batchId;
    if (!id) {
      Alert.alert('Animal ou lot manquant', 'Choisissez qui est concerné.');
      return;
    }
    setBusy(true);
    try {
      const record = {
        record_type: type,
        recorded_at: isoDay(),
        diagnosis: diagnosis.trim(),
        medication: medication.trim(),
        observations: notes.trim(),
        next_action_at: next || null,
      };
      if (online) {
        const created = await createHealthRecordOnline({
          ...record,
          [target]: id,
          dosage: dosage.trim(),
          cost_xof: cost || null,
          protocol: type === 'VACCINATION' && protocolId ? protocolId : null,
        });
        const failed = await uploadHealthPhotos(created.id, photos.map((p) => p.base64));
        if (failed) Alert.alert('Photos', `${failed} photo(s) n’ont pas pu être envoyées. L’acte est bien enregistré.`);
      } else {
        await enqueueOperation('CREATE_HEALTH_RECORD', {
          ...record,
          symptoms: '',
          animal_id: id,
          photos_base64: photos.map((p) => p.base64),
        });
        await confirmQueued('Acte enregistré');
      }
      navigation.goBack();
    } catch (e: any) {
      Alert.alert('Acte non enregistré', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={<PrimaryButton label="Enregistrer l’acte" onPress={save} busy={busy} />}
    >
      <ChipRow label="Type d’acte" options={TYPE_OPTIONS} value={type} onChange={setType} />
      {online ? (
        <Segmented
          options={[
            { key: 'animal', label: 'Animal' },
            { key: 'batch', label: 'Lot' },
          ]}
          value={target}
          onChange={setTarget}
        />
      ) : (
        <Banner
          icon="wifiOff"
          tone="warn"
          text="Hors ligne : acte sur un animal seulement, sans coût ni protocole."
        />
      )}
      {target === 'animal' || !online ? (
        <SelectField label="Animal" value={animalId} onChange={setAnimalId} options={animals} />
      ) : (
        <SelectField label="Lot" value={batchId} onChange={setBatchId} options={batches} />
      )}
      {type === 'VACCINATION' && online && (
        <SelectField
          label="Protocole"
          value={protocolId}
          onChange={setProtocolId}
          clearLabel="Sans protocole"
          options={protocols.map((p) => ({
            key: p.id,
            label: p.name,
            hint: `${p.species_name} · tous les ${p.interval_days} jours`,
          }))}
        />
      )}
      {type !== 'VACCINATION' && (
        <TextBox label="Diagnostic" value={diagnosis} onChangeText={setDiagnosis} />
      )}
      <TextBox
        label={type === 'VACCINATION' ? 'Vaccin' : 'Médicament'}
        value={medication}
        onChangeText={setMedication}
      />
      {online && (
        <Pair>
          <TextBox label="Dose" value={dosage} onChangeText={setDosage} />
          <TextBox
            label="Coût en FCFA"
            value={cost}
            onChangeText={(t) => setCost(onlyDigits(t))}
            keyboardType="number-pad"
          />
        </Pair>
      )}
      <DayPicker
        label="Prochain rappel"
        value={next}
        onChange={setNext}
        days={[7, 14, 21, 30, 90]}
      />
      <TextBox label="Remarque" value={notes} onChangeText={setNotes} multiline />
      <PhotoPicker photos={photos} onChange={setPhotos} />
      {CLINICAL.has(roleCode) && (
        <Banner icon="check" text="Cet acte est validé directement." />
      )}
    </FormPage>
  );
}

/** Prépare le message de rappel, puis ouvre WhatsApp ou les SMS du téléphone. */
export function HealthNotifyScreen({ route }: any) {
  const r = route.params.reminder;
  const [channel, setChannel] = useState<'WHATSAPP' | 'SMS'>('WHATSAPP');
  const [phone, setPhone] = useState('');
  const [logs, setLogs] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLogs(await fetchHealthNotifyLogs().catch(() => []));
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const open = async () => {
    if (onlyDigits(phone).length < 8) {
      Alert.alert('Numéro', 'Indiquez le numéro du destinataire.');
      return;
    }
    setBusy(true);
    try {
      const log = await prepareHealthNotify({
        channel,
        phone: phone.trim(),
        label: r.label || '',
        due_date: r.due_date || null,
        animal_label: r.animal_label || '',
        batch_label: r.batch_label || '',
      });
      await load();
      await Linking.openURL(
        channel === 'WHATSAPP'
          ? log.whatsapp_url
          : `sms:${log.target_phone}?body=${encodeURIComponent(log.message)}`
      );
    } catch (e: any) {
      Alert.alert('Message non préparé', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton
          label={channel === 'WHATSAPP' ? 'Ouvrir WhatsApp' : 'Ouvrir les SMS'}
          onPress={open}
          busy={busy}
        />
      }
    >
      <InfoCard
        rows={[
          ['Rappel', r.label || 'Suivi sanitaire'],
          ['Concerne', r.batch_label || r.animal_label],
          ['Prévu le', frDay(r.due_date)],
        ]}
      />
      <Segmented
        options={[
          { key: 'WHATSAPP', label: 'WhatsApp' },
          { key: 'SMS', label: 'SMS' },
        ]}
        value={channel}
        onChange={setChannel}
      />
      <TextBox
        label="Numéro du destinataire"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
        placeholder="+223 …"
      />
      <Banner
        icon="phone"
        tone="info"
        text="Le message s’ouvre déjà rédigé. C’est vous qui appuyez sur Envoyer."
      />
      <SectionHead title="Messages préparés" />
      <ListCard empty="Aucun message pour le moment.">
        {logs.slice(0, 10).map((l) => (
          <ListRow
            key={l.id}
            icon={l.channel === 'SMS' ? 'phone' : 'whatsapp'}
            title={`${l.label || 'Rappel'} · ${l.target_phone}`}
            subtitle={frDay(l.created_at)}
          />
        ))}
      </ListCard>
    </FormPage>
  );
}

const APPLIES: Record<string, string> = {
  ANIMAL: 'Animaux',
  BATCH: 'Lots',
  BOTH: 'Animaux et lots',
};

export function ProtocolsScreen() {
  const { roleCode } = useShell();
  const [rows, setRows] = useState<any[]>([]);
  const [species, setSpecies] = useState<any[]>([]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [speciesId, setSpeciesId] = useState('');
  const [interval, setInterval] = useState('90');
  const [first, setFirst] = useState('0');
  const [applies, setApplies] = useState('BOTH');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [list, sp] = await Promise.all([
        fetchVaccinationProtocols(),
        fetchSpecies().catch(() => []),
      ]);
      setRows(list);
      setSpecies(sp);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Protocoles indisponibles');
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const save = async () => {
    if (!name.trim() || !speciesId || !Number(interval)) {
      Alert.alert('Champs manquants', 'Nom, espèce et intervalle sont obligatoires.');
      return;
    }
    setBusy(true);
    try {
      await createVaccinationProtocol({
        name: name.trim(),
        species: speciesId,
        interval_days: Number(interval),
        first_due_days: Number(first) || 0,
        applies_to: applies,
      });
      setAdding(false);
      setName('');
      await load();
    } catch (e: any) {
      Alert.alert('Protocole non créé', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const canAdd = CLINICAL.has(roleCode);
  return (
    <FormPage
      footer={
        !canAdd ? null : adding ? (
          <Pair>
            <GhostButton label="Annuler" onPress={() => setAdding(false)} />
            <PrimaryButton label="Enregistrer" onPress={save} busy={busy} />
          </Pair>
        ) : (
          <PrimaryButton label="Nouveau protocole" onPress={() => setAdding(true)} />
        )
      }
    >
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      {adding ? (
        <>
          <TextBox label="Nom" value={name} onChangeText={setName} placeholder="Ex. Newcastle" />
          <SelectField
            label="Espèce"
            value={speciesId}
            onChange={setSpeciesId}
            options={species.map((s) => ({ key: s.id, label: s.name }))}
          />
          <Pair>
            <TextBox
              label="Premier vaccin (jour)"
              value={first}
              onChangeText={(t) => setFirst(onlyDigits(t))}
              keyboardType="number-pad"
            />
            <TextBox
              label="Rappel tous les (jours)"
              value={interval}
              onChangeText={(t) => setInterval(onlyDigits(t))}
              keyboardType="number-pad"
            />
          </Pair>
          <ChipRow
            label="S’applique à"
            options={Object.entries(APPLIES).map(([key, label]) => ({ key, label }))}
            value={applies}
            onChange={setApplies}
          />
        </>
      ) : (
        <>
          <ListCard empty="Aucun protocole enregistré.">
            {rows.map((p) => (
              <ListRow
                key={p.id}
                icon="file"
                tone={p.is_active ? 'ok' : 'neutral'}
                title={p.name}
                subtitle={`${p.species_name} · tous les ${p.interval_days} jours · ${APPLIES[p.applies_to] || ''}`}
                pill={p.is_active ? undefined : 'Inactif'}
              />
            ))}
          </ListCard>
          <Banner
            icon="cal"
            tone="info"
            text="Les rappels sont calculés à partir de ces protocoles."
          />
        </>
      )}
    </FormPage>
  );
}
