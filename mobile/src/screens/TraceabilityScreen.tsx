import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
  RefreshControl,
  Alert,
  ActivityIndicator,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect, useRoute } from '@react-navigation/native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  downloadTraceCertificatePdf,
  issueTraceCertificate,
  listTraceCertificates,
  traceDossier,
  traceLookup,
  type TraceCertificate,
  type TraceDossier,
  type TraceLookupResult,
} from '../api';
import { FormScroll } from '../keyboard';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import {
  Badge,
  Card,
  PrimaryButton,
  SectionLabel,
} from '../ui';
import { useShell } from '../shell/ShellContext';

const ISSUE_ROLES = new Set(['FARM_MANAGER', 'OWNER']);

function kindLabel(kind: string) {
  const map: Record<string, string> = {
    ORIGIN: 'Origine',
    MOVEMENT: 'Mouvement',
    HEALTH: 'Santé',
    SALE: 'Vente',
    DELIVERY: 'Livraison',
    BATCH_EVENT: 'Lot',
  };
  return map[kind] || kind;
}

function kindTone(kind: string): 'ok' | 'warn' | 'danger' | 'off' {
  if (kind === 'HEALTH') return 'warn';
  if (kind === 'SALE' || kind === 'DELIVERY') return 'ok';
  if (kind === 'MOVEMENT') return 'off';
  return 'ok';
}

function formatDate(iso?: string | null) {
  if (!iso) return '—';
  const d = iso.slice(0, 10);
  const [y, m, day] = d.split('-');
  if (!y || !m || !day) return iso;
  return `${day}/${m}/${y}`;
}

async function sharePdf(certId: string, number?: string) {
  const { filename, base64 } = await downloadTraceCertificatePdf(certId);
  const safeName = (number || filename || certId).replace(/[^\w.-]+/g, '_');
  const path = `${FileSystem.cacheDirectory}tracabilite-${safeName}.pdf`;
  await FileSystem.writeAsStringAsync(path, base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    Alert.alert(
      'PDF enregistré',
      `Fichier prêt : ${path}\nLe partage n’est pas disponible sur cet appareil.`
    );
    return;
  }
  await Sharing.shareAsync(path, {
    mimeType: 'application/pdf',
    dialogTitle: `Certificat ${number || ''}`.trim(),
    UTI: 'com.adobe.pdf',
  });
}

const STATUS: Record<string, string> = {
  ACTIVE: 'Actif',
  SICK: 'Malade',
  QUARANTINE: 'En quarantaine',
  SOLD: 'Vendu',
  DEAD: 'Mort',
  SLAUGHTERED: 'Abattu',
  STOLEN: 'Volé',
  LOST: 'Perdu',
  CLOSED: 'Clôturé',
};

export function TraceabilityScreen() {
  const route = useRoute<any>();
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const canIssue = ISSUE_ROLES.has(roleCode || '');
  const initialQ = String(route.params?.q || '');

  const [online, setOnline] = useState(true);
  const [query, setQuery] = useState(initialQ);
  const [lookup, setLookup] = useState<TraceLookupResult | null>(null);
  const [dossier, setDossier] = useState<TraceDossier | null>(null);
  const [certificates, setCertificates] = useState<TraceCertificate[]>([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const refreshNet = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    return !!net.isConnected;
  }, []);

  const search = useCallback(
    async (term?: string) => {
      const q = term !== undefined ? term : query;
      setError('');
      setMessage('');
      const isOn = await refreshNet();
      if (!isOn) {
        setError('Traçabilité en ligne uniquement — reconnectez-vous.');
        return;
      }
      setBusy(true);
      try {
        setLookup(await traceLookup(q));
      } catch (e: any) {
        setError(e?.message || 'Recherche impossible.');
      } finally {
        setBusy(false);
      }
    },
    [query, refreshNet]
  );

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const isOn = await refreshNet();
        if (!isOn) {
          setError('Traçabilité en ligne uniquement — reconnectez-vous.');
          return;
        }
        const seed = String(route.params?.q || '');
        if (seed) setQuery(seed);
        setBusy(true);
        try {
          setLookup(await traceLookup(seed));
          setError('');
        } catch (e: any) {
          setError(e?.message || 'Recherche impossible.');
        } finally {
          setBusy(false);
        }
      })();
      const unsub = NetInfo.addEventListener((state) => {
        setOnline(!!state.isConnected);
      });
      return () => unsub();
    }, [refreshNet, route.params?.q])
  );

  const loadDossier = async (params: { animal?: string; batch?: string }) => {
    setError('');
    setMessage('');
    const isOn = await refreshNet();
    if (!isOn) {
      setError('Traçabilité en ligne uniquement — reconnectez-vous.');
      return;
    }
    setBusy(true);
    try {
      const d = await traceDossier(params);
      setDossier(d);
      setCertificates(await listTraceCertificates(params).catch(() => []));
      setNotes('');
    } catch (e: any) {
      setError(e?.message || 'Dossier introuvable.');
    } finally {
      setBusy(false);
    }
  };

  const clearDossier = () => {
    setDossier(null);
    setCertificates([]);
    setNotes('');
    setMessage('');
  };

  const issue = async () => {
    if (!canIssue || !dossier) return;
    setBusy(true);
    setError('');
    try {
      const payload: {
        animal_id?: string;
        batch_id?: string;
        notes?: string;
      } = { notes: notes.trim() };
      if (dossier.animal_id) payload.animal_id = dossier.animal_id;
      if (dossier.batch_id) payload.batch_id = dossier.batch_id;
      const cert = await issueTraceCertificate(payload);
      setMessage(`Certificat ${cert.number} émis.`);
      setCertificates((list) => [cert, ...list]);
      setPdfBusy(cert.id);
      try {
        await sharePdf(cert.id, cert.number);
      } catch (e: any) {
        setError(e?.message || 'PDF émis mais partage impossible.');
      } finally {
        setPdfBusy(null);
      }
    } catch (e: any) {
      setError(e?.message || 'Émission impossible.');
    } finally {
      setBusy(false);
    }
  };

  const onShareCert = async (cert: TraceCertificate) => {
    setPdfBusy(cert.id);
    setError('');
    try {
      await sharePdf(cert.id, cert.number);
    } catch (e: any) {
      setError(e?.message || 'Partage PDF impossible.');
    } finally {
      setPdfBusy(null);
    }
  };

  return (
    <FormScroll
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl
          refreshing={busy && !dossier}
          onRefresh={() => search()}
        />
      }
    >

<View style={styles.row}>
        <Badge
          label={online ? 'En ligne' : 'Hors ligne'}
          tone={online ? 'ok' : 'off'}
        />
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}
      {!!message && <Text style={styles.ok}>{message}</Text>}

      {!dossier && (
        <>
          <View style={styles.searchRow}>
            <TextInput
              style={styles.search}
              placeholder="N° interne, boucle, code lot…"
              placeholderTextColor={colors.muted}
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
              onSubmitEditing={() => search()}
              editable={online && !busy}
            />
            <Pressable
              style={[
                styles.searchBtn,
                { backgroundColor: theme.accent },
                (!online || busy) && { opacity: 0.5 },
              ]}
              onPress={() => search()}
              disabled={!online || busy}
            >
              {busy ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.searchBtnText}>OK</Text>
              )}
            </Pressable>
          </View>

          {lookup && (
            <>
              <SectionLabel label={`Animaux (${(lookup.animals || []).length})`} />
              {(lookup.animals || []).length === 0 ? (
                <Text style={styles.muted}>Aucun animal.</Text>
              ) : (
                (lookup.animals || []).map((a) => (
                  <Card key={a.id} onPress={() => loadDossier({ animal: a.id })}>
                    <Text style={styles.cardTitle}>{a.label}</Text>
                    <Text style={styles.cardSub}>
                      {a.species || '—'} · {a.origin || 'origine —'} ·{' '}
                      {STATUS[a.status] || a.status}
                    </Text>
                  </Card>
                ))
              )}

              <SectionLabel label={`Lots (${(lookup.batches || []).length})`} />
              {(lookup.batches || []).length === 0 ? (
                <Text style={styles.muted}>Aucun lot.</Text>
              ) : (
                (lookup.batches || []).map((b) => (
                  <Card key={b.id} onPress={() => loadDossier({ batch: b.id })}>
                    <Text style={styles.cardTitle}>{b.label}</Text>
                    <Text style={styles.cardSub}>
                      {b.species || '—'} · {b.origin || 'origine —'} ·{' '}
                      {STATUS[b.status] || b.status}
                    </Text>
                  </Card>
                ))
              )}
            </>
          )}
        </>
      )}

      {!!dossier && (
        <>
          <View style={styles.dossierHead}>
            <View style={styles.dossierMeta}>
              <Text style={styles.dossierTitle}>{dossier.label}</Text>
              <Text style={styles.cardSub}>
                {dossier.subject_type === 'ANIMAL' ? 'Animal' : 'Lot'}
                {dossier.species ? ` · ${dossier.species}` : ''}
                {' · Origine : '}
                {dossier.origin || 'non renseignée'}
              </Text>
            </View>
            <Pressable onPress={clearDossier} hitSlop={8}>
              <Text style={[styles.close, { color: theme.accent }]}>Fermer</Text>
            </Pressable>
          </View>

          <SectionLabel label="Chronologie" />
          {(dossier.events || []).length === 0 ? (
            <Card>
              <Text style={styles.muted}>Aucun événement enregistré.</Text>
            </Card>
          ) : (
            (dossier.events || []).map((e, idx) => (
              <View key={`${e.kind}-${e.ref || idx}-${e.date}`} style={styles.event}>
                <View style={styles.eventTop}>
                  <Text style={styles.when}>{formatDate(e.date)}</Text>
                  <Badge label={kindLabel(e.kind)} tone={kindTone(e.kind)} />
                </View>
                <Text style={styles.cardTitle}>{e.title}</Text>
                {!!e.detail && (
                  <Text style={styles.cardSub}>{e.detail}</Text>
                )}
              </View>
            ))
          )}

          {canIssue ? (
            <View style={styles.issueBox}>
              <Text style={styles.issueTitle}>Émettre un certificat</Text>
              <TextInput
                style={styles.notes}
                placeholder="Notes (ex. vente client Bamako)"
                placeholderTextColor={colors.muted}
                value={notes}
                onChangeText={setNotes}
                editable={!busy}
              />
              <PrimaryButton
                label={busy ? 'Émission…' : 'Générer PDF certificat'}
                onPress={issue}
                busy={busy}
                disabled={!online || busy}
              />
            </View>
          ) : (
            <Text style={styles.muted}>
              Consultation seule — l’émission est réservée au gérant /
              commercial / élevage / propriétaire.
            </Text>
          )}

          <SectionLabel label={`Certificats (${certificates.length})`} />
          {certificates.length === 0 ? (
            <Card>
              <Text style={styles.muted}>Aucun certificat pour ce sujet.</Text>
            </Card>
          ) : (
            certificates.map((c) => (
              <Card key={c.id}>
                <View style={styles.certRow}>
                  <View style={styles.dossierMeta}>
                    <Text style={styles.cardTitle}>{c.number}</Text>
                    <Text style={styles.cardSub}>
                      {formatDate(c.issued_at)}
                      {c.customer_name ? ` · ${c.customer_name}` : ''}
                      {c.sales_order_number
                        ? ` · ${c.sales_order_number}`
                        : ''}
                    </Text>
                  </View>
                  <Pressable
                    style={[
                      styles.pdfBtn,
                      { borderColor: theme.accent },
                      pdfBusy === c.id && { opacity: 0.5 },
                    ]}
                    onPress={() => onShareCert(c)}
                    disabled={!!pdfBusy}
                  >
                    {pdfBusy === c.id ? (
                      <ActivityIndicator color={theme.accent} />
                    ) : (
                      <Text style={[styles.pdfBtnText, { color: theme.accent }]}>
                        PDF
                      </Text>
                    )}
                  </Pressable>
                </View>
              </Card>
            ))
          )}
        </>
      )}
    </FormScroll>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: spacing.xl,
    backgroundColor: colors.bg,
    flexGrow: 1,
    paddingBottom: 40,
  },
  row: { flexDirection: 'row', gap: 8, marginBottom: 10, flexWrap: 'wrap' },
  error: { color: colors.danger, fontWeight: '600', marginBottom: 8 },
  ok: { color: colors.charcoal, fontWeight: '600', marginBottom: 8 },
  muted: { color: colors.muted, marginBottom: 10 },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  search: {
    flex: 1,
    backgroundColor: colors.mist,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
  },
  searchBtn: {
    width: 52,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBtnText: { color: '#fff', fontWeight: '800' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4, lineHeight: 18 },
  dossierHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    ...shadow.soft,
  },
  dossierMeta: { flex: 1 },
  dossierTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.2,
  },
  close: { fontWeight: '800', fontSize: 14 },
  event: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 10,
    ...shadow.soft,
  },
  eventTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    gap: 8,
  },
  when: { color: colors.muted, fontWeight: '700', fontSize: 12 },
  issueBox: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 16,
    marginVertical: 12,
    ...shadow.soft,
  },
  issueTitle: {
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 10,
    fontSize: 15,
  },
  notes: {
    backgroundColor: colors.mist,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    marginBottom: 12,
  },
  certRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  pdfBtn: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    minWidth: 56,
    alignItems: 'center',
  },
  pdfBtnText: { fontWeight: '800', fontSize: 13 },
});
