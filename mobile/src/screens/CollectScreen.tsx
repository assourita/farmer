import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  Pressable,
  TextInput,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchCashAccounts, fetchInvoices, payInvoice } from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

const METHODS = [
  { value: 'CASH', label: 'Espèces' },
  { value: 'MOBILE_MONEY', label: 'Mobile Money' },
  { value: 'BANK_TRANSFER', label: 'Virement' },
  { value: 'CHECK', label: 'Chèque' },
];

type Mode = 'in' | 'out';

function openBalance(list: any[]) {
  return list.filter(
    (i: any) =>
      i.status !== 'PAID' &&
      i.status !== 'CANCELLED' &&
      Number(i.balance_due_xof || 0) > 0
  );
}

/**
 * Encaissement client + décaissement fournisseur (online).
 * FF non autorisée → le backend renvoie l’erreur (gérant / DA approuvée).
 */
export function CollectScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'ACCOUNTANT');
  const [mode, setMode] = useState<Mode>('in');
  const [rows, setRows] = useState<any[]>([]);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<any | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('CASH');
  const [accountId, setAccountId] = useState('');
  const [notes, setNotes] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    try {
      const type = mode === 'in' ? 'CUSTOMER' : 'SUPPLIER';
      const [invoices, cash] = await Promise.all([
        fetchInvoices(type),
        fetchCashAccounts(),
      ]);
      setRows(openBalance(invoices));
      setAccounts(cash);
      setAccountId((prev) => prev || (cash[0]?.id ?? ''));
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Chargement impossible');
    }
  }, [mode]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const openPay = (inv: any) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Les paiements se font en ligne.');
      return;
    }
    setSelected(inv);
    setAmount(String(inv.balance_due_xof || ''));
    setNotes('');
  };

  const confirmPay = async () => {
    if (!selected) return;
    const amt = amount.trim();
    if (!amt || Number(amt) <= 0) {
      Alert.alert('Montant', 'Indiquez un montant positif.');
      return;
    }
    setBusy(true);
    try {
      const payment = await payInvoice(selected.id, {
        amount_xof: amt,
        method,
        cash_account_id: accountId || undefined,
        notes: notes.trim(),
      });
      setSelected(null);
      await refresh();
      Alert.alert(
        mode === 'in' ? 'Encaissement OK' : 'Décaissement OK',
        `${payment.reference || 'Paiement'} — ${payment.amount_xof} FCFA`
      );
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Paiement échoué');
    } finally {
      setBusy(false);
    }
  };

  const isIn = mode === 'in';

  return (
    <View style={styles.container}>

<View style={styles.seg}>
        <Pressable
          style={[styles.segBtn, isIn && styles.segOn]}
          onPress={() => setMode('in')}
        >
          <Text style={[styles.segText, isIn && styles.segTextOn]}>
            Encaisser
          </Text>
        </Pressable>
        <Pressable
          style={[styles.segBtn, !isIn && styles.segOn]}
          onPress={() => setMode('out')}
        >
          <Text style={[styles.segText, !isIn && styles.segTextOn]}>
            Décaisser
          </Text>
        </Pressable>
      </View>

      {!online && (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            Connexion requise pour les paiements.
          </Text>
        </View>
      )}

      {!isIn && (
        <View style={styles.warn}>
          <Text style={styles.warnText}>
            Décaissement : FF autorisée par le gérant ou liée à une DA
            approuvée.
          </Text>
        </View>
      )}

      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {isIn
              ? 'Aucune créance ouverte — facturez côté vente.'
              : 'Aucune dette fournisseur ouverte / autorisée.'}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => openPay(item)}>
            <View style={styles.row}>
              <Text style={styles.title}>{item.number}</Text>
              <Badge label={item.status} tone="warn" />
            </View>
            <Text style={styles.sub}>
              Reste {item.balance_due_xof} / {item.total_xof} FCFA
            </Text>
            {!isIn && !!item.payment_authorized_at && (
              <Text style={styles.auth}>Autorisée</Text>
            )}
            <Text style={styles.cta}>
              Toucher pour {isIn ? 'encaisser' : 'décaisser'} →
            </Text>
          </Pressable>
        )}
      />

      <KeyboardModalShell
        visible={!!selected}
        onClose={() => setSelected(null)}
      >
              <Text style={styles.sheetTitle}>
                {isIn ? 'Encaisser' : 'Décaisser'} {selected?.number}
              </Text>
              <Text style={styles.hint}>
                Solde dû : {selected?.balance_due_xof} FCFA
              </Text>

              <Text style={styles.label}>Montant (FCFA) *</Text>
              <TextInput
                style={styles.input}
                value={amount}
                onChangeText={setAmount}
                keyboardType="number-pad"
                placeholderTextColor={colors.muted}
              />

              <Text style={styles.label}>Méthode</Text>
              <View style={styles.chipRow}>
                {METHODS.map((m) => (
                  <Pressable
                    key={m.value}
                    style={[styles.chip, method === m.value && styles.chipOn]}
                    onPress={() => setMethod(m.value)}
                  >
                    <Text style={styles.chipText}>{m.label}</Text>
                  </Pressable>
                ))}
              </View>

              <Text style={styles.label}>Compte de caisse</Text>
              {accounts.length === 0 ? (
                <Text style={styles.hint}>
                  Aucun compte — paiement sans lien caisse.
                </Text>
              ) : (
                accounts.map((a) => (
                  <Pressable
                    key={a.id}
                    style={[styles.chip, accountId === a.id && styles.chipOn]}
                    onPress={() => setAccountId(a.id)}
                  >
                    <Text style={styles.chipText}>
                      {a.code} — {a.name} ({a.balance_xof} FCFA)
                    </Text>
                  </Pressable>
                ))
              )}

              <Text style={styles.label}>Notes</Text>
              <TextInput
                style={styles.input}
                value={notes}
                onChangeText={setNotes}
                placeholderTextColor={colors.muted}
              />

              <PrimaryButton
                label={
                  busy
                    ? 'Enregistrement…'
                    : isIn
                      ? 'Confirmer l’encaissement'
                      : 'Confirmer le décaissement'
                }
                onPress={confirmPay}
                busy={busy}
              />
              <Pressable onPress={() => setSelected(null)}>
                <Text style={styles.cancel}>Annuler</Text>
              </Pressable>
      </KeyboardModalShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  pageTitle: { fontSize: 22, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 12, marginTop: 2 },
  seg: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  segBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  segOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
  },
  segText: { fontWeight: '700', color: colors.muted },
  segTextOn: { color: colors.greenDeep },
  warn: {
    backgroundColor: colors.warnSoft,
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
  },
  warnText: { color: '#92400e', fontWeight: '600', fontSize: 13 },
  empty: { textAlign: 'center', marginTop: 24, color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.lineSoft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4 },
  auth: {
    color: colors.greenDeep,
    fontWeight: '700',
    marginTop: 4,
    fontSize: 12,
  },
  cta: {
    color: colors.greenDeep,
    fontWeight: '700',
    marginTop: 8,
    fontSize: 12,
  },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(23,37,28,0.35)',
  },
  sheet: {
    backgroundColor: colors.greenMist,
    padding: 16,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '85%',
  },
  sheetTitle: { fontWeight: '800', fontSize: 18, color: colors.ink },
  hint: { color: colors.muted, marginBottom: 10, marginTop: 4, fontSize: 13 },
  label: {
    fontWeight: '700',
    fontSize: 13,
    color: colors.ink,
    marginBottom: 6,
    marginTop: 6,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 6,
    backgroundColor: colors.greenMist,
  },
  chipOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
  },
  chipText: { fontWeight: '600', color: colors.ink },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 10,
    marginBottom: 4,
    color: colors.ink,
  },
  cancel: {
    textAlign: 'center',
    marginTop: 12,
    color: colors.muted,
    fontWeight: '600',
  },
});
