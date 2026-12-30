import React, { useCallback, useEffect, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  approvePurchaseRequest,
  authorizeInvoicePayment,
  fetchInvoices,
  fetchPurchaseRequests,
  rejectPurchaseRequest,
  submitPurchaseRequest,
} from '../api';
import {
  Banner,
  formatFcfa,
  ListCard,
  ListRow,
  SectionHead,
  Tone,
  TotalCard,
} from '../blocks';
import { ChipRow, FormPage, frDay, InfoCard, Pair, TextBox } from '../form';
import {
  CachedPurchaseRequest,
  getCachedPurchaseRequests,
  pullAndCache,
} from '../sync';
import { decideSpending, fetchSpending } from '../operations';
import { useShell } from '../shell/ShellContext';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';

type Mode = 'sp' | 'pr' | 'ff' | 'done';

const SPENDING: Record<string, { label: string; tone: Tone }> = {
  PENDING: { label: 'Attente', tone: 'warn' },
  APPROVED: { label: 'Accordée', tone: 'ok' },
  REJECTED: { label: 'Refusée', tone: 'danger' },
  CANCELLED: { label: 'Retirée', tone: 'neutral' },
};

const STATUS: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Brouillon', tone: 'neutral' },
  PENDING_APPROVAL: { label: 'Attente', tone: 'warn' },
  APPROVED: { label: 'Approuvée', tone: 'ok' },
  ORDERED: { label: 'Commandée', tone: 'ok' },
  REJECTED: { label: 'Rejetée', tone: 'danger' },
  CANCELLED: { label: 'Annulée', tone: 'neutral' },
};

/** Factures fournisseur à payer, pas encore autorisées. */
function awaitsAuthorization(i: any) {
  return (
    i.status !== 'PAID' &&
    i.status !== 'CANCELLED' &&
    Number(i.balance_due_xof || 0) > 0 &&
    !i.payment_authorized_at
  );
}

/** Dépenses, achats et factures : le gérant prépare, le propriétaire donne son accord. */
export function ApprovalsScreen({ navigation, route }: any) {
  const [mode, setMode] = useState<Mode>('sp');
  const { roleCode } = useShell();
  const decides = roleCode === 'OWNER';
  const [spending, setSpending] = useState<any[]>([]);
  const [rows, setRows] = useState<CachedPurchaseRequest[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [done, setDone] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const asked: Mode | undefined = route?.params?.mode;
  useEffect(() => {
    if (!asked) return;
    setMode(asked);
    // Effacé aussitôt, pour qu'un second appui sur le raccourci marche aussi.
    navigation.setParams({ mode: undefined });
  }, [asked, navigation]);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    setRows(
      (await getCachedPurchaseRequests()).filter((r) =>
        (decides ? ['PENDING_APPROVAL'] : ['PENDING_APPROVAL', 'DRAFT']).includes(r.status)
      )
    );
    if (!net.isConnected) {
      setInvoices([]);
      setDone([]);
      return;
    }
    try {
      const [supplier, all, sp] = await Promise.all([
        fetchInvoices('SUPPLIER'),
        fetchPurchaseRequests(),
        fetchSpending(),
      ]);
      setSpending(sp);
      setInvoices(supplier.filter(awaitsAuthorization));
      setDone(
        all.filter((r: any) =>
          ['APPROVED', 'ORDERED', 'REJECTED'].includes(r.status)
        )
      );
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Chargement impossible');
    }
  }, [decides]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const authorize = (inv: any) =>
    Alert.alert(
      'Autoriser le paiement ?',
      `${inv.number} : ${formatFcfa(inv.balance_due_xof)} FCFA\nLe gérant pourra ensuite enregistrer le paiement.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Autoriser',
          onPress: async () => {
            setBusyId(inv.id);
            try {
              await authorizeInvoicePayment(inv.id);
              await refresh();
            } catch (e: any) {
              Alert.alert('Paiement non autorisé', e?.message || 'Réessayez.');
            } finally {
              setBusyId('');
            }
          },
        },
      ]
    );

  const decide = (s: any, action: 'approve' | 'reject' | 'cancel') => {
    const verb = { approve: 'Approuver', reject: 'Refuser', cancel: 'Retirer' }[action];
    Alert.alert(`${verb} cette dépense ?`, `${s.label || s.kind_label} : ${formatFcfa(s.amount_xof)} FCFA`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: verb,
        style: action === 'approve' ? 'default' : 'destructive',
        onPress: async () => {
          setBusyId(s.id);
          try {
            await decideSpending(s.id, action);
            await refresh();
          } catch (e: any) {
            Alert.alert('Opération refusée', e?.message || 'Réessayez.');
          } finally {
            setBusyId('');
          }
        },
      },
    ]);
  };
  const waiting = spending.filter((s) => s.status === 'PENDING');

  // Un brouillon se soumet d'abord : il ne compte pas dans le total.
  const toApprove = rows.filter((r) => r.status === 'PENDING_APPROVAL');
  const sum = (list: any[], key: string) =>
    list.reduce((s, r) => s + Number(r[key] || 0), 0);

  return (
    <FormPage>
      <ChipRow
        options={[
          { key: 'sp', label: `Dépenses${waiting.length ? ` (${waiting.length})` : ''}` },
          { key: 'pr', label: `Achats${rows.length ? ` (${rows.length})` : ''}` },
          { key: 'ff', label: `Factures${invoices.length ? ` (${invoices.length})` : ''}` },
          { key: 'done', label: 'Traitées' },
        ]}
        value={mode}
        onChange={(k) => setMode(k as Mode)}
      />
      {!online && (
        <Banner
          icon="lock"
          tone="info"
          text="Les accords demandent du réseau."
        />
      )}
      {!!error && <Banner icon="alert" tone="danger" text={error} />}

      {mode === 'sp' && (
        <>
          {waiting.length > 0 && (
            <TotalCard
              label={decides ? 'Total à approuver' : 'En attente du propriétaire'}
              amount={sum(waiting, 'amount_xof')}
              note="Dépenses, avances et salaires"
            />
          )}
          {waiting.length === 0 && <ListCard empty="Aucune dépense en attente." />}
          {waiting.map((s) => (
            <View key={s.id} style={styles.card}>
              <ListRow
                icon="wallet"
                lines={3}
                tone="warn"
                title={s.label || s.kind_label}
                subtitle={`${s.kind_label} · ${s.requested_by_name} le ${frDay(s.created_at)}\n${s.account_name} : solde ${formatFcfa(s.account_balance_xof)} FCFA`}
                value={formatFcfa(s.amount_xof)}
              />
              {decides ? (
                <Pair>
                  <GhostButton label="Refuser" tone="danger" onPress={() => decide(s, 'reject')} disabled={!online || !!busyId} />
                  <PrimaryButton label="Approuver" onPress={() => decide(s, 'approve')} busy={busyId === s.id} disabled={!online} />
                </Pair>
              ) : (
                <GhostButton label="Retirer la demande" onPress={() => decide(s, 'cancel')} disabled={!online || !!busyId} />
              )}
            </View>
          ))}
        </>
      )}

      {mode === 'pr' && (
        <>
          {toApprove.length > 0 && (
            <TotalCard
              label={decides ? 'Total à approuver' : 'En attente du propriétaire'}
              amount={sum(toApprove, 'total_estimated_xof')}
              note={`${toApprove.length} demande${toApprove.length > 1 ? 's' : ''}`}
            />
          )}
          <ListCard empty="Aucune demande en attente.">
            {rows.map((r) => (
              <ListRow
                key={r.id}
                icon="cart"
                tone="warn"
                title={`${r.number} · ${r.summary}`}
                subtitle={`${r.requested_by || 'Demandeur inconnu'} · ${formatFcfa(r.total_estimated_xof)} FCFA`}
                pill={STATUS[r.status]?.label}
                pillTone={STATUS[r.status]?.tone}
                onPress={() =>
                  navigation.navigate('ApprovalDetail', { request: r })
                }
              />
            ))}
          </ListCard>
        </>
      )}

      {mode === 'ff' && (
        <>
          {invoices.length > 0 && (
            <TotalCard
              label={decides ? 'Total à autoriser' : 'En attente du propriétaire'}
              amount={sum(invoices, 'balance_due_xof')}
              note={`${invoices.length} facture${invoices.length > 1 ? 's' : ''} fournisseur`}
            />
          )}
          {online && invoices.length === 0 && (
            <ListCard empty="Aucune facture à autoriser." />
          )}
          {invoices.map((i) => (
            <View key={i.id} style={styles.card}>
              <ListRow
                icon="file"
                tone="warn"
                title={`${i.number} · ${i.partner_name || 'Fournisseur'}`}
                subtitle={
                  i.due_at || i.due_date
                    ? `Échéance ${frDay(i.due_at || i.due_date)}`
                    : undefined
                }
                value={formatFcfa(i.balance_due_xof)}
              />
              {decides && (
                <PrimaryButton
                  label="Autoriser"
                  onPress={() => authorize(i)}
                  busy={busyId === i.id}
                  disabled={!online}
                />
              )}
            </View>
          ))}
          <Banner
            icon="shield"
            tone="info"
            text={
              decides
                ? 'Après votre accord, le gérant enregistre le paiement.'
                : 'Après l’accord du propriétaire, enregistrez le paiement dans Factures.'
            }
          />
        </>
      )}

      {mode === 'done' && (
        <ListCard empty="Aucune demande traitée.">
          {spending
            .filter((s) => s.status !== 'PENDING')
            .map((s) => (
              <ListRow
                key={s.id}
                icon={s.status === 'APPROVED' ? 'check' : 'x'}
                lines={3}
                tone={SPENDING[s.status].tone}
                title={s.label || s.kind_label}
                subtitle={`${frDay(s.decided_at || s.created_at)} · ${formatFcfa(s.amount_xof)} FCFA${s.decision_note ? `\n${s.decision_note}` : ''}`}
                pill={SPENDING[s.status].label}
              />
            ))}
          {done.map((r) => (
            <ListRow
              key={r.id}
              icon={r.status === 'REJECTED' ? 'x' : 'check'}
              tone={STATUS[r.status].tone}
              title={r.number}
              subtitle={`${frDay(r.created_at)} · ${formatFcfa(r.total_estimated_xof)} FCFA`}
              pill={STATUS[r.status].label}
            />
          ))}
        </ListCard>
      )}
    </FormPage>
  );
}

/** Détail d'une demande : articles, motif, puis approbation ou rejet. */
export function ApprovalDetailScreen({ navigation, route }: any) {
  const cached: CachedPurchaseRequest = route.params.request;
  const [full, setFull] = useState<any>(null);
  const [online, setOnline] = useState(true);
  const [reason, setReason] = useState('');
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);
  const isDraft = cached.status === 'DRAFT';
  const { roleCode } = useShell();

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const net = await NetInfo.fetch();
        setOnline(!!net.isConnected);
        if (!net.isConnected) return;
        const all = await fetchPurchaseRequests(cached.status).catch(() => []);
        setFull(all.find((r: any) => r.id === cached.id) || null);
      })();
    }, [cached.id, cached.status])
  );

  const act = async (run: () => Promise<unknown>, failure: string) => {
    setBusy(true);
    try {
      await run();
      await pullAndCache().catch(() => null);
      navigation.goBack();
    } catch (e: any) {
      Alert.alert(failure, e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const approve = () =>
    Alert.alert(
      'Approuver cette demande ?',
      `${cached.number} : ${formatFcfa(cached.total_estimated_xof)} FCFA`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Approuver',
          onPress: () =>
            void act(() => approvePurchaseRequest(cached.id), 'Demande non approuvée'),
        },
      ]
    );

  let footer: React.ReactNode;
  if (isDraft) {
    footer = (
      <PrimaryButton
        label="Envoyer au propriétaire"
        onPress={() =>
          act(() => submitPurchaseRequest(cached.id), 'Demande non soumise')
        }
        busy={busy}
        disabled={!online}
      />
    );
  } else if (roleCode !== 'OWNER') {
    footer = null;
  } else if (rejecting) {
    footer = (
      <Pair>
        <GhostButton label="Annuler" onPress={() => setRejecting(false)} />
        <PrimaryButton
          label="Confirmer le rejet"
          onPress={() =>
            act(
              () => rejectPurchaseRequest(cached.id, reason.trim()),
              'Demande non rejetée'
            )
          }
          busy={busy}
          disabled={!online}
        />
      </Pair>
    );
  } else {
    footer = (
      <Pair>
        <GhostButton
          label="Rejeter"
          tone="danger"
          onPress={() => setRejecting(true)}
          disabled={!online || busy}
        />
        <PrimaryButton
          label="Approuver"
          onPress={approve}
          busy={busy}
          disabled={!online}
        />
      </Pair>
    );
  }

  return (
    <FormPage footer={footer}>
      <TotalCard
        label={`${cached.number} · ${STATUS[cached.status]?.label || ''}`}
        amount={Number(cached.total_estimated_xof || 0)}
        note={`Demandé par ${cached.requested_by || 'inconnu'}`}
      />
      {!online && (
        <Banner
          icon="wifiOff"
          tone="warn"
          text="Connexion nécessaire : les dépenses ne s’approuvent jamais hors ligne."
        />
      )}
      <SectionHead title="Articles" />
      <ListCard empty={cached.summary}>
        {(full?.items || []).map((i: any) => (
          <ListRow
            key={i.id}
            icon="box"
            tone="neutral"
            title={i.description}
            subtitle={`${Number(i.quantity)} × ${formatFcfa(i.unit_price_xof)} FCFA`}
            value={formatFcfa(i.line_total_xof)}
          />
        ))}
      </ListCard>
      <InfoCard
        rows={[
          ['Date', frDay(cached.created_at)],
          ['Motif', cached.notes],
        ]}
      />
      {rejecting && (
        <TextBox
          label="Motif du rejet"
          value={reason}
          onChangeText={setReason}
          multiline
        />
      )}
    </FormPage>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 14,
    paddingTop: 4,
  },
});
