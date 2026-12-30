import React, { useCallback, useState } from 'react';
import { Alert, Linking, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { onAutoSync } from '../autoSync';
import { Banner, formatFcfa, Greeting, ListCard, Pill, SectionHead, SyncBanner } from '../blocks';
import { PhotoPicker, PickedPhoto } from '../components/PhotoPicker';
import { QuantityField } from '../components/QuantityField';
import { confirmQueued, FormPage, frDay, TextBox } from '../form';
import { missionAmount, missionTone, qty, Step, toNumber } from '../operations';
import { useShell } from '../shell/ShellContext';
import {
  enqueueOperation,
  getCachedMissions,
  getEggsPerTray,
  pendingCount,
  runFullSync,
} from '../sync';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';

const OPEN = ['ASSIGNED', 'PICKED_UP'];

/** Missions lues dans le téléphone, rafraîchies à chaque synchronisation. */
function useMissions() {
  const [missions, setMissions] = useState<any[]>([]);
  const [perTray, setPerTray] = useState(30);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const read = useCallback(async () => {
    setMissions(await getCachedMissions());
    setPerTray(await getEggsPerTray());
    setPending(await pendingCount());
  }, []);

  const sync = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return read();
    setBusy(true);
    try {
      await runFullSync();
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Synchronisation impossible');
    }
    setBusy(false);
    await read();
  }, [read]);

  useFocusEffect(
    useCallback(() => {
      void read();
      void sync();
      return onAutoSync(() => void read());
    }, [read, sync])
  );
  return { missions, perTray, online, pending, busy, error, sync };
}

/** Accueil du coursier : ce qu’il doit enlever et livrer. */
export function CourierHomeScreen({ navigation }: any) {
  const { username, farmName } = useShell();
  const { missions, perTray, online, pending, busy, error, sync } = useMissions();
  const open = missions.filter((m) => OPEN.includes(m.status));
  const go = (mission: any, step: Step) => navigation.navigate('MissionStep', { mission, step });

  return (
    <FormPage busy={busy} onRefresh={sync}>
      <SyncBanner online={online} pending={pending} busy={busy} onPress={() => navigation.navigate('Outbox')} />
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      <Greeting name={username} subtitle={farmName} />
      <SectionHead title={open.length > 1 ? `${open.length} missions` : 'Vos missions'} />
      {open.length === 0 && (
        <ListCard empty={busy ? 'Chargement…' : 'Aucune mission pour le moment.'} />
      )}
      {open.map((m) => (
        <View key={m.id} style={styles.card}>
          <Header mission={m} />
          {!!m.address && <Text style={styles.text}>{m.address}</Text>}
          {m.lines.map((l: any) => (
            <Text key={l.id} style={styles.text}>
              {l.label} :{' '}
              <Text style={styles.strong}>
                {qty(m.status === 'PICKED_UP' ? l.quantity_picked_up : l.quantity_planned, l, perTray)}
              </Text>
            </Text>
          ))}
          <Text style={styles.text}>
            Valeur : <Text style={styles.strong}>{formatFcfa(missionAmount(m))} FCFA</Text>
          </Text>
          {!!m.instructions && <Banner icon="file" tone="info" text={m.instructions} />}
          {m.status === 'ASSIGNED' ? (
            <PrimaryButton label="J’enlève les produits" onPress={() => go(m, 'pickup')} />
          ) : (
            <PrimaryButton label="Livraison faite" onPress={() => go(m, 'deliver')} />
          )}
          {!!m.contact_phone && (
            <GhostButton
              label={`Appeler ${m.contact_phone}`}
              onPress={() => void Linking.openURL(`tel:${m.contact_phone}`)}
            />
          )}
          <GhostButton label="Signaler un incident" tone="danger" onPress={() => go(m, 'incident')} />
        </View>
      ))}
    </FormPage>
  );
}

/** Livraisons confirmées, avec les retours et les pertes. */
export function CourierHistoryScreen() {
  const { missions, perTray, busy, sync } = useMissions();
  const past = missions.filter((m) => !OPEN.includes(m.status));
  return (
    <FormPage busy={busy} onRefresh={sync}>
      {past.length === 0 && <ListCard empty="Aucune livraison passée." />}
      {past.map((m) => (
        <View key={m.id} style={styles.card}>
          <Header mission={m} />
          {m.lines.map((l: any) => (
            <View key={l.id}>
              <Text style={styles.text}>
                {l.label} : <Text style={styles.strong}>{qty(l.quantity_delivered, l, perTray)}</Text>
              </Text>
              {(Number(l.quantity_returned) > 0 || Number(l.quantity_lost) > 0) && (
                <Text style={styles.muted}>
                  Rapporté {qty(l.quantity_returned, l, perTray)}, perdu {qty(l.quantity_lost, l, perTray)}
                </Text>
              )}
            </View>
          ))}
          {Number(m.cash_collected_xof) > 0 && (
            <Text style={styles.text}>
              Argent encaissé : <Text style={styles.strong}>{formatFcfa(m.cash_collected_xof)} FCFA</Text>
            </Text>
          )}
        </View>
      ))}
    </FormPage>
  );
}

function Header({ mission: m }: { mission: any }) {
  return (
    <View style={styles.head}>
      <View style={styles.flex}>
        <Text style={styles.title}>{m.customer_name}</Text>
        <Text style={styles.muted}>
          {m.number} · {frDay(m.scheduled_for)}
          {m.waiting ? ' · à envoyer' : ''}
        </Text>
      </View>
      <Pill label={m.status_label} tone={missionTone[m.status]} />
    </View>
  );
}

const TEXT: Record<Step, { op: string; button: string; done: string }> = {
  pickup: { op: 'MISSION_PICKUP', button: 'Je pars avec ces produits', done: 'Produits enlevés. Bonne route.' },
  deliver: { op: 'MISSION_DELIVER', button: 'Confirmer la livraison', done: 'Livraison confirmée' },
  incident: { op: 'MISSION_INCIDENT', button: 'Envoyer au gérant', done: 'Incident signalé' },
};

type Entry = { line: any; quantity: number; lost: number; reason: string };

/** Enlèvement, livraison ou incident ; fonctionne sans réseau. */
export function MissionStepScreen({ navigation, route }: any) {
  const { mission, step }: { mission: any; step: Step } = route.params;
  const [perTray, setPerTray] = useState(0);
  const [entries, setEntries] = useState<Entry[]>(() =>
    mission.lines.map((line: any) => ({
      line,
      quantity: Number(step === 'pickup' ? line.quantity_planned : line.quantity_picked_up),
      lost: 0,
      reason: '',
    }))
  );
  const [receiver, setReceiver] = useState('');
  const [cash, setCash] = useState('');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    navigation.setOptions({
      title: { pickup: 'Enlèvement', deliver: 'Livraison faite', incident: 'Incident' }[step],
    });
    void getEggsPerTray().then(setPerTray);
  }, [navigation, step]);

  const set = (i: number, patch: Partial<Entry>) =>
    setEntries((list) => list.map((e, n) => (n === i ? { ...e, ...patch } : e)));
  const back = (e: Entry) => Number(e.line.quantity_picked_up) - e.quantity - e.lost;

  const problem = () => {
    if (step === 'incident') return note.trim() ? '' : 'Expliquez ce qui s’est passé.';
    if (step === 'pickup') {
      return entries.some((e) => e.quantity > 0) ? '' : 'Indiquez ce que vous emportez.';
    }
    if (entries.some((e) => back(e) < 0)) return 'Vous dépassez la quantité enlevée.';
    if (entries.some((e) => e.lost > 0 && !e.reason.trim())) return 'Indiquez la cause de la perte.';
    return '';
  };

  const save = async () => {
    const wrong = problem();
    if (wrong) {
      Alert.alert('À compléter', wrong);
      return;
    }
    setBusy(true);
    const payload: Record<string, unknown> = { mission: mission.id, note: note.trim() };
    if (step === 'pickup') {
      payload.lines = entries.map((e) => ({ id: e.line.id, quantity_picked_up: e.quantity }));
    } else {
      if (photos[0]) payload.photo_base64 = photos[0].base64;
      if (step === 'deliver') {
        payload.lines = entries.map((e) => ({
          id: e.line.id,
          quantity_delivered: e.quantity,
          quantity_lost: e.lost,
          loss_reason: e.reason.trim(),
        }));
        payload.receiver_name = receiver.trim();
        payload.cash_collected_xof = toNumber(cash);
      }
    }
    await enqueueOperation(TEXT[step].op, payload);
    setBusy(false);
    navigation.goBack();
    await confirmQueued(TEXT[step].done);
  };

  // Les plateaux se découpent selon le réglage de la ferme : on l’attend.
  if (!perTray) return null;

  return (
    <FormPage footer={<PrimaryButton label={TEXT[step].button} onPress={save} busy={busy} />}>
      <Header mission={mission} />
      {step === 'pickup' && (
        <Banner icon="box" tone="info" text="Comptez avant de partir : le stock de la ferme diminue de cette quantité." />
      )}
      {step !== 'incident' &&
        entries.map((e, i) => (
          <View key={e.line.id} style={styles.card}>
            <Text style={styles.title}>{e.line.label}</Text>
            {step === 'pickup' ? (
              <QuantityField
                label={`Emporté (prévu : ${qty(e.line.quantity_planned, e.line, perTray)})`}
                line={e.line}
                perTray={perTray}
                value={e.quantity}
                onChange={(quantity) => set(i, { quantity })}
              />
            ) : (
              <>
                <QuantityField label="Remis au client" line={e.line} perTray={perTray} value={e.quantity} onChange={(quantity) => set(i, { quantity })} />
                <QuantityField label="Cassé ou perdu" line={e.line} perTray={perTray} value={e.lost} onChange={(lost) => set(i, { lost })} />
                {e.lost > 0 && (
                  <TextBox label="Cause de la perte" placeholder="Ex. Casse sur la route" value={e.reason} onChangeText={(reason) => set(i, { reason })} />
                )}
                <Text style={[styles.muted, back(e) < 0 && { color: colors.danger }]}>
                  {back(e) < 0
                    ? 'Vous dépassez la quantité enlevée.'
                    : `À rapporter à la ferme : ${qty(back(e), e.line, perTray)}`}
                </Text>
              </>
            )}
          </View>
        ))}
      {step === 'deliver' && (
        <>
          <TextBox label="Reçu par" placeholder="Nom de la personne" value={receiver} onChangeText={setReceiver} />
          <TextBox label="Argent encaissé (FCFA)" placeholder="0" keyboardType="number-pad" value={cash} onChangeText={setCash} />
        </>
      )}
      <TextBox
        label={step === 'incident' ? 'Que s’est-il passé ?' : 'Observation (facultatif)'}
        value={note}
        onChangeText={setNote}
        multiline
      />
      {step !== 'pickup' && <PhotoPicker photos={photos} onChange={(p) => setPhotos(p.slice(-1))} />}
    </FormPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  card: {
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  title: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  text: { color: colors.ink, fontSize: 15 },
  strong: { fontWeight: '800' },
  muted: { color: colors.muted, fontSize: 13 },
});
