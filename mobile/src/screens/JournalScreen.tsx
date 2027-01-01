import React, { useCallback, useEffect, useState } from 'react';
import { Alert, Image, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchEmployees } from '../api';
import { Banner, ListCard, ListRow, Pill, SectionHead, Segmented, Tone } from '../blocks';
import { PhotoPicker, PickedPhoto } from '../components/PhotoPicker';
import { confirmQueued, FormPage, frDay, InfoCard, isoDay, Pair, SelectField, TextBox } from '../form';
import { navigateRoleTarget, NavTarget, STACK } from '../nav/roleNav';
import { checkReport, fetchReports, markRecorded, previewReport } from '../operations';
import { useShell } from '../shell/ShellContext';
import { enqueueOperation, getEggsPerTray } from '../sync';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';
import { localTime } from './DeliveriesScreen';

const TONE: Record<string, Tone> = { TO_CHECK: 'warn', VALIDATED: 'ok', CORRECTED: 'info' };

/** Écran où se reporte chaque information reconnue dans un message. */
const TARGETS: Record<string, { target: NavTarget; label: string }> = {
  EGGS: { target: { kind: 'tab', name: 'Eggs' }, label: 'Saisir la collecte' },
  MILK: { target: { kind: 'tab', name: 'Milk' }, label: 'Saisir la traite' },
  DEATHS: { target: { kind: 'tab', name: 'Eggs' }, label: 'Noter les morts' },
  BIRTHS: { target: STACK.animals, label: 'Ouvrir les animaux' },
  SICK: { target: { kind: 'tab', name: 'Health' }, label: 'Ouvrir la santé' },
  FEED_LEFT: { target: { kind: 'tab', name: 'Stocks' }, label: 'Ouvrir les stocks' },
  FEED_USED: { target: { kind: 'tab', name: 'Stocks' }, label: 'Ouvrir les stocks' },
};

/** « 145 œufs », « 3 sacs », « 9 kg ». */
function counted(i: any): string {
  const n = Number(i.quantity);
  const unit = n < 2 || !i.unit || ['kg', 'L'].includes(i.unit) ? i.unit : i.unit === 'plateau' ? 'plateaux' : `${i.unit}s`;
  return `${n.toLocaleString('fr-FR')} ${unit}`.trim();
}

/** Journal de la ferme : les rapports des employés, vérifiés par le gérant. */
export function JournalScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const [rows, setRows] = useState<any[]>([]);
  const [filter, setFilter] = useState<'TO_CHECK' | 'ALL'>('ALL');
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      setRows(await fetchReports(`?reported_at__date__gte=${isoDay(-60)}`));
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Chargement impossible');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const waiting = rows.filter((r) => r.status === 'TO_CHECK').length;
  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (filter === 'ALL' || r.status === filter) &&
      (!q || `${r.reporter_name} ${r.content}`.toLowerCase().includes(q))
  );
  return (
    <FormPage
      busy={busy}
      onRefresh={refresh}
      action={
        roleCode === 'FARM_MANAGER' ? (
          <PrimaryButton label="Nouveau rapport" onPress={() => navigation.navigate('ReportForm')} />
        ) : undefined
      }
    >
      <Segmented
        options={[
          { key: 'ALL', label: 'Tous' },
          { key: 'TO_CHECK', label: `À vérifier${waiting ? ` (${waiting})` : ''}` },
        ]}
        value={filter}
        onChange={setFilter}
      />
      <TextBox placeholder="Rechercher un mot, un employé…" value={query} onChangeText={setQuery} autoCapitalize="none" />
      {!online && <Banner icon="wifiOff" tone="warn" text="Hors ligne : vous pouvez saisir un rapport, il partira au retour du réseau." />}
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      <ListCard empty={busy ? 'Chargement…' : 'Aucun rapport.'}>
        {shown.map((r) => (
          <ListRow
            key={r.id}
            icon="file"
            lines={3}
            tone={TONE[r.status]}
            title={`${r.reporter_name} · ${r.activity_label}`}
            subtitle={`${frDay(r.reported_at)} à ${localTime(r.reported_at)}\n${r.content.replace(/\n+/g, ' · ')}`}
            pill={r.status_label}
            pillTone={TONE[r.status]}
            onPress={() => navigation.navigate('ReportDetail', { report: r })}
          />
        ))}
      </ListCard>
    </FormPage>
  );
}

/** Message WhatsApp collé ou rapport écrit à la main ; fonctionne sans réseau. */
export function ReportFormScreen({ navigation }: any) {
  const [content, setContent] = useState('');
  const [employees, setEmployees] = useState<any[]>([]);
  const [who, setWho] = useState('');
  const [name, setName] = useState('');
  const [source, setSource] = useState<'WHATSAPP' | 'ORAL'>('WHATSAPP');
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchEmployees('ACTIVE').then(setEmployees).catch(() => null);
  }, []);
  // Lecture du message pendant la saisie, si le réseau répond.
  useEffect(() => {
    let alive = true;
    const timer = setTimeout(() => {
      if (!content.trim()) return setItems([]);
      previewReport(content)
        .then((res: any) => alive && setItems(res.items))
        .catch(() => null);
    }, 500);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [content]);

  const save = async () => {
    const reporter = who || name.trim();
    if (!content.trim() || !reporter) {
      Alert.alert('À compléter', 'Indiquez le message et le nom de l’employé.');
      return;
    }
    setBusy(true);
    await enqueueOperation('CREATE_DAILY_REPORT', {
      content: content.trim(),
      reporter_name: reporter,
      source,
      reported_at: new Date().toISOString(),
      ...(photos[0] ? { photo_base64: photos[0].base64 } : {}),
    });
    setBusy(false);
    navigation.goBack();
    await confirmQueued('Rapport enregistré', 'Vérifiez-le ensuite dans le journal.');
  };

  return (
    <FormPage footer={<PrimaryButton label="Enregistrer le rapport" onPress={save} busy={busy} />}>
      <Segmented
        options={[
          { key: 'WHATSAPP', label: 'Groupe WhatsApp' },
          { key: 'ORAL', label: 'Dit par l’employé' },
        ]}
        value={source}
        onChange={setSource}
      />
      <TextBox
        label="Message de l’employé"
        placeholder={'Collez ici le message.\nEx. Œufs collectés : 145'}
        value={content}
        onChangeText={setContent}
        multiline
        style={{ minHeight: 130, textAlignVertical: 'top' }}
      />
      {items.length > 0 && (
        <InfoCard rows={items.map((i) => [i.label, counted(i)])} />
      )}
      {employees.length > 0 && (
        <SelectField
          label="Employé"
          value={who}
          onChange={setWho}
          clearLabel="Autre personne"
          options={employees.map((e) => {
            const full = `${e.first_name} ${e.last_name}`.trim();
            return { key: full, label: full, hint: e.job_title };
          })}
        />
      )}
      {!who && <TextBox label="Nom de l’employé" value={name} onChangeText={setName} />}
      <PhotoPicker photos={photos} onChange={(p) => setPhotos(p.slice(-1))} />
    </FormPage>
  );
}

/** Rapport : vérification, correction, puis report des chiffres. */
export function ReportDetailScreen({ navigation, route }: any) {
  const { roleCode } = useShell();
  const records = roleCode === 'FARM_MANAGER';
  const [r, setReport] = useState<any>(route.params.report);
  const [text, setText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // De retour d’une saisie : les lignes reportées sont cochées par le serveur.
  useFocusEffect(
    useCallback(() => {
      const id = route.params.report.id;
      void fetchReports(`?reported_at__date__gte=${route.params.report.reported_at.slice(0, 10)}`)
        .then((list) => {
          const fresh = list.find((x) => x.id === id);
          if (fresh) setReport(fresh);
        })
        .catch(() => null);
    }, [route.params.report])
  );

  const run = async (job: () => Promise<any>) => {
    setBusy(true);
    try {
      setReport(await job());
      setText(null);
    } catch (e: any) {
      Alert.alert('Opération refusée', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const open = async (item: any) => {
    const t = TARGETS[item.code].target;
    if (!['EGGS', 'MILK'].includes(item.code)) return navigateRoleTarget(navigation, t);
    const perTray = await getEggsPerTray();
    const amount = (code: string) => {
      const row = r.items.find((i: any) => i.code === code);
      if (!row) return 0;
      return Number(row.quantity) * (row.unit === 'plateau' ? perTray : 1);
    };
    navigation.navigate('Main', {
      screen: t.name,
      params: {
        prefill: {
          report: r.id,
          date: r.reported_at.slice(0, 10),
          total: amount(item.code),
          lost: amount(item.code === 'EGGS' ? 'EGGS_BROKEN' : 'MILK_LOST'),
        },
      },
    }, { pop: true });
  };

  let footer: React.ReactNode;
  if (records && text !== null) {
    footer = (
      <Pair>
        <GhostButton label="Annuler" onPress={() => setText(null)} />
        <PrimaryButton label="Enregistrer" busy={busy} onPress={() => run(() => checkReport(r.id, { content: text }))} />
      </Pair>
    );
  } else if (records) {
    footer = (
      <Pair>
        <GhostButton label="Corriger" onPress={() => setText(r.content)} disabled={busy} />
        {r.status === 'TO_CHECK' && (
          <PrimaryButton label="Valider" busy={busy} onPress={() => run(() => checkReport(r.id, {}))} />
        )}
      </Pair>
    );
  }

  return (
    <FormPage footer={footer}>
      <Pill label={r.status_label} tone={TONE[r.status]} />
      {text === null ? (
        <View style={styles.message}>
          <Text style={styles.text}>{r.content}</Text>
        </View>
      ) : (
        <TextBox label="Texte corrigé" value={text} onChangeText={setText} multiline style={{ minHeight: 130, textAlignVertical: 'top' }} />
      )}
      {!!r.photo && <Image source={{ uri: r.photo }} style={styles.photo} accessibilityLabel="Photo du rapport" />}
      <InfoCard
        rows={[
          ['Employé', r.reporter_name],
          ['Reçu le', `${frDay(r.reported_at)} à ${localTime(r.reported_at)}`],
          ['Activité', r.activity_label],
          ['Origine', r.source_label],
          ['Saisi par', r.entered_by_name],
          ['Vérifié par', r.checked_by_name],
        ]}
      />
      {r.items.length > 0 && text === null && (
        <>
          <SectionHead title="Chiffres du rapport" />
          <ListCard>
            {r.items.map((i: any) => (
              <ListRow
                key={i.code}
                icon={i.recorded ? 'check' : 'list'}
                tone={i.recorded ? 'ok' : 'neutral'}
                title={`${i.label} : ${counted(i)}`}
                subtitle={records && !i.recorded ? TARGETS[i.code]?.label : undefined}
                pill={i.recorded ? 'Reporté' : undefined}
                onPress={records && !i.recorded && TARGETS[i.code] ? () => void open(i) : undefined}
              />
            ))}
          </ListCard>
          {records && r.items.some((i: any) => !i.recorded) && (
            <GhostButton
              label="Tout est déjà reporté"
              disabled={busy}
              onPress={() =>
                void run(() => markRecorded(r.id, r.items.filter((i: any) => !i.recorded).map((i: any) => i.code)))
              }
            />
          )}
        </>
      )}
      {r.changes.length > 0 && (
        <>
          <SectionHead title="Historique" />
          <ListCard>
            {r.changes.map((c: any) => (
              <ListRow
                key={c.id}
                icon="sync"
                lines={12}
                tone="neutral"
                title={`${c.status_label} par ${c.user_name}`}
                subtitle={[`${frDay(c.created_at)} à ${localTime(c.created_at)}`, c.previous_content && `Avant : ${c.previous_content}`].filter(Boolean).join('\n')}
              />
            ))}
          </ListCard>
        </>
      )}
    </FormPage>
  );
}

const styles = StyleSheet.create({
  message: {
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  text: { color: colors.ink, fontSize: 16, lineHeight: 24 },
  photo: { width: '100%', height: 220, borderRadius: 16 },
});
