import React, { useCallback, useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { apiFetch } from '../api';
import { confirmQueued, FormPage, InfoCard, isoDay, SelectField, TextBox } from '../form';
import { enqueueOperation, getCachedBatches, getEggsPerTray } from '../sync';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';

type Command = {
  text: string;
  intent: 'EGGS' | 'DEATH' | 'FEED' | 'WEIGHT' | 'SALE' | 'MILK' | null;
  quantity: number | null;
  unit: 'TRAY' | 'EGG' | 'KG' | 'BAG' | 'HEAD' | 'LITER' | null;
  target: string | null;
  missing: string[];
};

const INTENT_LABEL: Record<string, string> = {
  EGGS: 'Collecte d’œufs',
  DEATH: 'Mortalité',
  FEED: 'Aliment distribué',
  WEIGHT: 'Pesée',
  SALE: 'Vente',
  MILK: 'Traite du lait',
};
const UNIT_LABEL: Record<string, string> = {
  TRAY: 'plateau(x)',
  EGG: 'œuf(s)',
  KG: 'kg',
  BAG: 'sac(s)',
  HEAD: 'tête(s)',
  LITER: 'litre(s)',
};
const EXAMPLES = ['12 plateaux lot B', '15 litres de lait', '3 morts poulailler 2', 'fan tan ni naani lot A', '2 sacs aliment bande 4'];

/**
 * Saisie vocale : on dicte (micro du clavier, en français ; les nombres
 * bambara sont compris) et la saisie se remplit. Le texte est analysé par le
 * serveur (/assist/voice/) ; hors ligne, on renvoie vers le formulaire classique.
 */
export function VoiceScreen() {
  const navigation = useNavigation<any>();
  const [text, setText] = useState('');
  const [cmd, setCmd] = useState<Command | null>(null);
  const [batches, setBatches] = useState<any[]>([]);
  const [batchId, setBatchId] = useState('');
  const [eggsPerTray, setEggsPerTray] = useState(30);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        setBatches(await getCachedBatches());
        setEggsPerTray(await getEggsPerTray());
      })();
    }, [])
  );

  const options = useMemo(
    () => batches.map((b) => ({ key: b.id, label: `${b.code} · ${b.building_name || b.name}` })),
    [batches]
  );

  /** Rapproche « lot B » / « poulailler 2 » d'un lot connu. */
  const matchBatch = (target: string | null) => {
    if (!target) return '';
    const t = target.toLowerCase().replace(/^(lot|bande|poulailler|batiment|bâtiment|enclos)\s*/, '').trim();
    const hit =
      batches.find((b) => String(b.code).toLowerCase() === t) ||
      batches.find((b) => String(b.code).toLowerCase().endsWith(t)) ||
      batches.find((b) => String(b.building_name || '').toLowerCase().endsWith(t)) ||
      batches.find((b) => String(b.name).toLowerCase().includes(t));
    return hit?.id ?? '';
  };

  const understand = async () => {
    if (!text.trim()) return;
    setBusy(true);
    try {
      const res = await apiFetch('/assist/voice/', {
        method: 'POST',
        body: JSON.stringify({ text: text.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        Alert.alert('Pas compris', data.detail || 'Reformulez, par exemple « 12 plateaux lot B ».');
        return;
      }
      const c: Command = data.command;
      setCmd(c);
      setBatchId(matchBatch(c.target) || batches[0]?.id || '');
    } catch {
      Alert.alert('Hors ligne', 'La saisie vocale a besoin du réseau. Utilisez le formulaire habituel : il fonctionne sans réseau.');
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!cmd || !cmd.intent || !cmd.quantity) return;
    if (cmd.intent === 'FEED') return navigation.navigate('Feed');
    if (cmd.intent === 'WEIGHT') return navigation.navigate('Weight');
    if (cmd.intent === 'MILK') {
      return navigation.navigate('Main', { screen: 'Milk', params: { liters: cmd.quantity } }, { pop: true });
    }
    if (cmd.intent === 'SALE') {
      Alert.alert('Vente', 'Les ventes se saisissent depuis l’écran Ventes.');
      return;
    }
    if (!batchId) {
      Alert.alert('Lot', 'Choisissez le lot concerné.');
      return;
    }
    setBusy(true);
    try {
      if (cmd.intent === 'EGGS') {
        const trays = cmd.unit === 'EGG' ? cmd.quantity / eggsPerTray : cmd.quantity;
        await enqueueOperation('CREATE_EGG_COLLECTION', {
          batch: batchId,
          unit_mode: 'TRAY',
          trays_count: Math.round(trays * 100) / 100,
          broken: 0,
          notes: `Saisie vocale : « ${cmd.text} »`,
          collected_at: isoDay(),
        });
        await confirmQueued(`Collecte enregistrée : ${cmd.quantity} ${UNIT_LABEL[cmd.unit || 'TRAY']}`);
      } else if (cmd.intent === 'DEATH') {
        await enqueueOperation('CREATE_BATCH_EVENT', {
          batch: batchId,
          event_type: 'DEATH',
          quantity: Math.round(cmd.quantity),
          reason: `Saisie vocale : « ${cmd.text} »`,
          event_date: isoDay(),
        });
        await confirmQueued(`Mortalité enregistrée : ${cmd.quantity}`);
      }
      setText('');
      setCmd(null);
    } finally {
      setBusy(false);
    }
  };

  const ready = !!cmd?.intent && !!cmd?.quantity;
  const direct = cmd?.intent === 'EGGS' || cmd?.intent === 'DEATH';

  return (
    <FormPage
      footer={
        cmd ? (
          <View style={styles.row}>
            <View style={styles.flex}>
              <GhostButton label="Recommencer" onPress={() => setCmd(null)} />
            </View>
            <View style={styles.flex}>
              <PrimaryButton
                label={direct ? 'Enregistrer' : 'Ouvrir le formulaire'}
                onPress={save}
                busy={busy}
                disabled={!ready}
              />
            </View>
          </View>
        ) : (
          <PrimaryButton label="Comprendre" onPress={understand} busy={busy} disabled={!text.trim()} />
        )
      }
    >
      <Text style={styles.lead}>
        Touchez la zone ci-dessous puis le micro 🎤 du clavier, et dites par exemple :
      </Text>
      <View style={styles.examples}>
        {EXAMPLES.map((e) => (
          <Text key={e} style={styles.example} onPress={() => setText(e)}>
            « {e} »
          </Text>
        ))}
      </View>
      <TextBox
        label="Ce que vous avez dit"
        value={text}
        onChangeText={(v) => {
          setText(v);
          setCmd(null);
        }}
        placeholder="12 plateaux lot B"
        multiline
        autoFocus
      />
      {cmd && (
        <>
          <InfoCard
            rows={[
              ['Action', cmd.intent ? INTENT_LABEL[cmd.intent] : 'Non comprise', cmd.intent ? undefined : colors.danger],
              ['Quantité', cmd.quantity !== null ? `${cmd.quantity} ${UNIT_LABEL[cmd.unit || ''] || ''}` : 'Non comprise', cmd.quantity !== null ? undefined : colors.danger],
              ['Lot dit', cmd.target],
            ]}
          />
          {direct && (
            <SelectField label="Lot" value={batchId} options={options} onChange={setBatchId} />
          )}
          {!!cmd.missing.length && (
            <Text style={styles.warn}>Il manque : {cmd.missing.join(', ')}. Reformulez ou corrigez le texte.</Text>
          )}
          {ready && !direct && (
            <Text style={styles.hint}>Cette saisie demande plus de détails : le formulaire va s’ouvrir.</Text>
          )}
        </>
      )}
    </FormPage>
  );
}

const styles = StyleSheet.create({
  lead: { fontSize: 16, color: colors.ink, marginBottom: 8 },
  examples: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  example: {
    backgroundColor: colors.mist,
    color: colors.ink,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  warn: { color: colors.danger, marginTop: 10 },
  hint: { color: colors.muted, marginTop: 10 },
  row: { flexDirection: 'row', gap: 10 },
  flex: { flex: 1 },
});
