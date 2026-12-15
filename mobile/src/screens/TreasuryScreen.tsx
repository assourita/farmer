import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  RefreshControl,
  Pressable,
  TextInput,
  Share,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  fetchAccountingCsv,
  fetchCashAccounts,
  fetchPayments,
  transferTreasury,
} from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
  StatTile,
} from '../ui';
import { useShell } from '../shell/ShellContext';

function today() {
  return new Date().toISOString().slice(0, 10);
}

function monthStart() {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}

export function TreasuryScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'ACCOUNTANT');
  const [accounts, setAccounts] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [fromId, setFromId] = useState('');
  const [toId, setToId] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      const [acc, pays] = await Promise.all([
        fetchCashAccounts(),
        fetchPayments().catch(() => []),
      ]);
      setAccounts(acc);
      setPayments(pays.slice(0, 15));
      setFromId((prev) => prev || (acc[0]?.id ?? ''));
      setToId((prev) => prev || (acc[1]?.id ?? acc[0]?.id ?? ''));
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Trésorerie indisponible');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const total = accounts.reduce((s, a) => s + Number(a.balance_xof || 0), 0);

  const doTransfer = async () => {
    if (!fromId || !toId || fromId === toId) {
      Alert.alert('Comptes', 'Choisissez deux comptes différents.');
      return;
    }
    if (!amount.trim() || Number(amount) <= 0) {
      Alert.alert('Montant', 'Indiquez un montant positif.');
      return;
    }
    setBusy(true);
    try {
      await transferTreasury({
        from_account_id: fromId,
        to_account_id: toId,
        amount_xof: amount.trim(),
        notes: notes.trim(),
      });
      setOpen(false);
      setAmount('');
      setNotes('');
      await refresh();
      Alert.alert('Virement OK', `${amount} FCFA transférés.`);
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Virement échoué');
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    if (!online) {
      Alert.alert('En ligne requis', 'Export CSV impossible hors ligne.');
      return;
    }
    setBusy(true);
    try {
      const { filename, csv } = await fetchAccountingCsv(monthStart(), today());
      await Share.share({
        title: filename,
        message: csv,
      });
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Export échoué');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>

<View style={styles.stats}>
        <StatTile label="Total caisse" value={`${total} FCFA`} />
        <StatTile label="Comptes" value={accounts.length} />
      </View>

<View style={styles.actions}>
        <Pressable
          style={[styles.actionBtn, !online && styles.disabled]}
          onPress={() => setOpen(true)}
          disabled={!online || accounts.length < 2}
        >
          <Text style={styles.actionText}>Virement</Text>
        </Pressable>
        <Pressable
          style={[styles.actionBtn, !online && styles.disabled]}
          onPress={exportCsv}
          disabled={!online || busy}
        >
          <Text style={styles.actionText}>Export CSV</Text>
        </Pressable>
      </View>

      <Text style={styles.section}>Comptes</Text>
      <FlatList
        data={accounts}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            Aucun compte — créez-les sur le web / paramètres.
          </Text>
        }
        ListFooterComponent={
          <>
            <Text style={styles.section}>Derniers paiements</Text>
            {payments.length === 0 ? (
              <Text style={styles.empty}>Aucun paiement récent.</Text>
            ) : (
              payments.map((p) => (
                <View key={p.id} style={styles.card}>
                  <View style={styles.row}>
                    <Text style={styles.title}>{p.reference}</Text>
                    <Badge
                      label={p.direction === 'INBOUND' ? 'IN' : 'OUT'}
                      tone={p.direction === 'INBOUND' ? 'ok' : 'warn'}
                    />
                  </View>
                  <Text style={styles.sub}>
                    {p.amount_xof} FCFA · {p.method} · {p.status}
                  </Text>
                </View>
              ))
            )}
          </>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.title}>
              {item.code} — {item.name}
            </Text>
            <Text style={styles.balance}>{item.balance_xof} FCFA</Text>
            <Text style={styles.sub}>{item.account_type}</Text>
          </View>
        )}
      />

      <KeyboardModalShell visible={open} onClose={() => setOpen(false)}>
              <Text style={styles.sheetTitle}>Virement interne</Text>
              <Text style={styles.label}>Depuis *</Text>
              {accounts.map((a) => (
                <Pressable
                  key={`from-${a.id}`}
                  style={[styles.chip, fromId === a.id && styles.chipOn]}
                  onPress={() => setFromId(a.id)}
                >
                  <Text style={styles.chipText}>
                    {a.code} — {a.balance_xof} FCFA
                  </Text>
                </Pressable>
              ))}
              <Text style={styles.label}>Vers *</Text>
              {accounts.map((a) => (
                <Pressable
                  key={`to-${a.id}`}
                  style={[styles.chip, toId === a.id && styles.chipOn]}
                  onPress={() => setToId(a.id)}
                >
                  <Text style={styles.chipText}>
                    {a.code} — {a.balance_xof} FCFA
                  </Text>
                </Pressable>
              ))}
              <Text style={styles.label}>Montant (FCFA) *</Text>
              <TextInput
                style={styles.input}
                value={amount}
                onChangeText={setAmount}
                keyboardType="number-pad"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Notes</Text>
              <TextInput
                style={styles.input}
                value={notes}
                onChangeText={setNotes}
                placeholderTextColor={colors.muted}
              />
              <PrimaryButton
                label={busy ? '…' : 'Confirmer le virement'}
                onPress={doTransfer}
                busy={busy}
              />
              <Pressable onPress={() => setOpen(false)}>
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
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  actions: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  actionBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
    borderRadius: 14,
    paddingVertical: 11,
    alignItems: 'center',
  },
  actionText: { color: colors.greenDeep, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  section: {
    marginTop: 14,
    marginBottom: 8,
    fontWeight: '800',
    color: colors.ink,
    fontSize: 15,
  },
  empty: { color: colors.muted, marginBottom: 8 },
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
  balance: {
    marginTop: 4,
    fontWeight: '800',
    color: colors.greenDeep,
    fontSize: 16,
  },
  sub: { color: colors.muted, marginTop: 4 },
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
  label: {
    fontWeight: '700',
    fontSize: 13,
    color: colors.ink,
    marginBottom: 6,
    marginTop: 10,
  },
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
    color: colors.ink,
  },
  cancel: {
    textAlign: 'center',
    marginTop: 12,
    color: colors.muted,
    fontWeight: '600',
  },
});
