import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  TextInput,
  Pressable,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  approvePurchaseRequest,
  authorizeInvoicePayment,
  fetchInvoices,
  rejectPurchaseRequest,
  submitPurchaseRequest,
} from '../api';
import {
  CachedPurchaseRequest,
  getCachedPurchaseRequests,
  pullAndCache,
} from '../sync';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type Mode = 'pr' | 'ff';

/**
 * Approbation financière : DA + autorisation factures fournisseur (online).
 */
export function ApprovalsScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'FARM_MANAGER');
  const [mode, setMode] = useState<Mode>('pr');
  const [rows, setRows] = useState<CachedPurchaseRequest[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    const all = await getCachedPurchaseRequests();
    setRows(
      all.filter(
        (r) => r.status === 'PENDING_APPROVAL' || r.status === 'DRAFT'
      )
    );
    if (net.isConnected) {
      try {
        const list = await fetchInvoices('SUPPLIER');
        setInvoices(
          list.filter(
            (i: any) =>
              i.status !== 'PAID' &&
              i.status !== 'CANCELLED' &&
              Number(i.balance_due_xof || 0) > 0 &&
              !i.payment_authorized_at
          )
        );
      } catch {
        setInvoices([]);
      }
    } else {
      setInvoices([]);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const afterAction = async (okMsg: string) => {
    setMessage(okMsg);
    setRejectId(null);
    setReason('');
    try {
      if ((await NetInfo.fetch()).isConnected) {
        await pullAndCache();
      }
    } catch {
      // ignore
    }
    await refresh();
  };

  const onApprove = (item: CachedPurchaseRequest) => {
    if (!online) {
      Alert.alert(
        'En ligne requis',
        'L’approbation financière est interdite hors ligne.'
      );
      return;
    }
    Alert.alert(
      'Approuver',
      `${item.number} — ${item.summary}\n${item.total_estimated_xof} FCFA`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Approuver',
          onPress: async () => {
            setBusyId(item.id);
            try {
              await approvePurchaseRequest(item.id);
              await afterAction(`${item.number} approuvée.`);
            } catch (e: any) {
              Alert.alert('Erreur', e?.message || 'Approbation échouée');
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  const onSubmit = async (item: CachedPurchaseRequest) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Soumission impossible hors ligne.');
      return;
    }
    setBusyId(item.id);
    try {
      await submitPurchaseRequest(item.id);
      await afterAction(`${item.number} soumise pour approbation.`);
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Soumission échouée');
    } finally {
      setBusyId(null);
    }
  };

  const onRejectConfirm = async (item: CachedPurchaseRequest) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Rejet impossible hors ligne.');
      return;
    }
    setBusyId(item.id);
    try {
      await rejectPurchaseRequest(item.id, reason.trim());
      await afterAction(`${item.number} rejetée.`);
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Rejet échoué');
    } finally {
      setBusyId(null);
    }
  };

  const onAuthorizeFf = (inv: any) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Autorisation impossible hors ligne.');
      return;
    }
    Alert.alert(
      'Autoriser le paiement',
      `${inv.number} — reste ${inv.balance_due_xof} FCFA\nLe comptable pourra ensuite décaisser.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Autoriser',
          onPress: async () => {
            setBusyId(inv.id);
            try {
              await authorizeInvoicePayment(inv.id);
              await afterAction(`${inv.number} autorisée pour paiement.`);
            } catch (e: any) {
              Alert.alert('Erreur', e?.message || 'Autorisation échouée');
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>

{!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.seg}>
        <Pressable
          style={[
            styles.segBtn,
            mode === 'pr' && { borderColor: theme.accent, backgroundColor: theme.soft },
          ]}
          onPress={() => setMode('pr')}
        >
          <Text
            style={[
              styles.segText,
              mode === 'pr' && { color: theme.accent },
            ]}
          >
            Achats ({rows.length})
          </Text>
        </Pressable>
        <Pressable
          style={[
            styles.segBtn,
            mode === 'ff' && { borderColor: theme.accent, backgroundColor: theme.soft },
          ]}
          onPress={() => setMode('ff')}
        >
          <Text
            style={[
              styles.segText,
              mode === 'ff' && { color: theme.accent },
            ]}
          >
            FF à autoriser ({invoices.length})
          </Text>
        </Pressable>
      </View>

      {!online && (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            Connectez-vous pour approuver. Aucune validation financière hors
            ligne.
          </Text>
        </View>
      )}

      {mode === 'ff' ? (
        <FlatList
          data={invoices}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 32 }}
          ListEmptyComponent={
            <Text style={styles.empty}>
              Aucune facture fournisseur en attente d’autorisation.
            </Text>
          }
          renderItem={({ item }) => {
            const busy = busyId === item.id;
            return (
              <View style={styles.card}>
                <View style={styles.row}>
                  <Text style={styles.title}>{item.number}</Text>
                  <Badge label={item.status} tone="warn" />
                </View>
                <Text style={styles.summary}>
                  Reste {item.balance_due_xof} / {item.total_xof} FCFA
                </Text>
                <View style={styles.actions}>
                  <Pressable
                    style={[styles.btn, styles.btnOk, !online && styles.disabled]}
                    onPress={() => onAuthorizeFf(item)}
                    disabled={!online || busy}
                  >
                    <Text style={styles.btnOkText}>
                      {busy ? '…' : 'Autoriser paiement'}
                    </Text>
                  </Pressable>
                </View>
              </View>
            );
          }}
        />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 32 }}
          ListEmptyComponent={
            <Text style={styles.empty}>
              File vide — synchronisez pour rafraîchir les demandes.
            </Text>
          }
          renderItem={({ item }) => {
            const busy = busyId === item.id;
            const isDraft = item.status === 'DRAFT';
            return (
              <View style={styles.card}>
                <View style={styles.row}>
                  <Text style={styles.title}>{item.number}</Text>
                  <Badge
                    label={isDraft ? 'Brouillon' : 'En attente'}
                    tone={isDraft ? 'off' : 'warn'}
                  />
                </View>
                <Text style={styles.summary}>{item.summary}</Text>
                <Text style={styles.meta}>
                  {item.requested_by || '—'} · {item.total_estimated_xof} FCFA
                </Text>
                {!!item.notes && (
                  <Text style={styles.notes} numberOfLines={2}>
                    {item.notes}
                  </Text>
                )}

                {rejectId === item.id ? (
                  <View style={styles.rejectBox}>
                    <TextInput
                      style={styles.input}
                      placeholder="Motif du rejet"
                      placeholderTextColor={colors.muted}
                      value={reason}
                      onChangeText={setReason}
                    />
                    <PrimaryButton
                      label={busy ? '…' : 'Confirmer le rejet'}
                      onPress={() => onRejectConfirm(item)}
                      busy={busy}
                      disabled={!online}
                    />
                    <Pressable onPress={() => setRejectId(null)}>
                      <Text style={styles.cancel}>Annuler</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={styles.actions}>
                    {isDraft ? (
                      <Pressable
                        style={[
                          styles.btn,
                          styles.btnGhost,
                          !online && styles.disabled,
                        ]}
                        onPress={() => onSubmit(item)}
                        disabled={!online || busy}
                      >
                        <Text style={styles.btnGhostText}>Soumettre</Text>
                      </Pressable>
                    ) : (
                      <>
                        <Pressable
                          style={[
                            styles.btn,
                            styles.btnOk,
                            !online && styles.disabled,
                          ]}
                          onPress={() => onApprove(item)}
                          disabled={!online || busy}
                        >
                          <Text style={styles.btnOkText}>
                            {busy ? '…' : 'Approuver'}
                          </Text>
                        </Pressable>
                        <Pressable
                          style={[
                            styles.btn,
                            styles.btnDanger,
                            !online && styles.disabled,
                          ]}
                          onPress={() => {
                            setRejectId(item.id);
                            setReason('');
                          }}
                          disabled={!online || busy}
                        >
                          <Text style={styles.btnDangerText}>Rejeter</Text>
                        </Pressable>
                      </>
                    )}
                  </View>
                )}
              </View>
            );
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  msg: { color: colors.greenDeep, fontWeight: '600', marginBottom: 8 },
  seg: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  segBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  segText: { fontWeight: '700', color: colors.muted, fontSize: 12 },
  warn: {
    backgroundColor: colors.warnSoft,
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 12,
  },
  warnText: { color: '#92400e', fontWeight: '600', fontSize: 13 },
  empty: { textAlign: 'center', marginTop: 28, color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadow.soft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '800', color: colors.ink, fontSize: 15 },
  summary: { marginTop: 6, color: colors.ink, fontWeight: '600' },
  meta: { marginTop: 4, color: colors.muted, fontSize: 12 },
  notes: { marginTop: 6, color: colors.muted, fontSize: 12 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  btn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    alignItems: 'center',
  },
  btnOk: { backgroundColor: colors.greenPrimary },
  btnOkText: { color: '#fff', fontWeight: '700' },
  btnDanger: {
    backgroundColor: colors.greenMist,
    borderWidth: 1,
    borderColor: colors.danger,
  },
  btnDangerText: { color: colors.danger, fontWeight: '700' },
  btnGhost: {
    backgroundColor: colors.greenSoft,
    borderWidth: 1,
    borderColor: colors.greenPrimary,
  },
  btnGhostText: { color: colors.greenDeep, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  rejectBox: { marginTop: 10, gap: 8 },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 10,
    backgroundColor: colors.greenMist,
    color: colors.ink,
  },
  cancel: {
    textAlign: 'center',
    color: colors.muted,
    fontWeight: '600',
    marginTop: 4,
  },
});
