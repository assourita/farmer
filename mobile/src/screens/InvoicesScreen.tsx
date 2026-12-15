import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  Pressable,
  RefreshControl,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchInvoices } from '../api';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import { Badge } from '../ui';
import { useShell } from '../shell/ShellContext';

type InvoiceKind = 'CUSTOMER' | 'SUPPLIER';

function formatXof(raw?: string | number | null) {
  const n = Number(raw || 0);
  if (!Number.isFinite(n)) return '0';
  return `${n.toLocaleString('fr-FR')} F`;
}

export function InvoicesScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'SALES');
  const showSupplier =
    roleCode === 'FARM_MANAGER' ||
    roleCode === 'ACCOUNTANT' ||
    roleCode === 'OWNER' ||
    roleCode === 'ADMIN';

  const [kind, setKind] = useState<InvoiceKind>('CUSTOMER');
  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      setRows(await fetchInvoices(kind));
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Factures indisponibles');
    } finally {
      setBusy(false);
    }
  }, [kind]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const openCount = useMemo(
    () =>
      rows.filter(
        (i) =>
          i.status !== 'PAID' &&
          i.status !== 'CANCELLED' &&
          Number(i.balance_due_xof || 0) > 0
      ).length,
    [rows]
  );

  return (
    <View style={styles.container}>

{showSupplier && (
        <View style={styles.seg}>
          <Pressable
            style={[
              styles.segBtn,
              kind === 'CUSTOMER' && {
                borderColor: theme.accent,
                backgroundColor: theme.soft,
              },
            ]}
            onPress={() => setKind('CUSTOMER')}
          >
            <Text
              style={[
                styles.segText,
                kind === 'CUSTOMER' && { color: theme.accent },
              ]}
            >
              Clients
            </Text>
          </Pressable>
          <Pressable
            style={[
              styles.segBtn,
              kind === 'SUPPLIER' && {
                borderColor: theme.accent,
                backgroundColor: theme.soft,
              },
            ]}
            onPress={() => setKind('SUPPLIER')}
          >
            <Text
              style={[
                styles.segText,
                kind === 'SUPPLIER' && { color: theme.accent },
              ]}
            >
              Fournisseurs
            </Text>
          </Pressable>
        </View>
      )}

      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {online
              ? kind === 'CUSTOMER'
                ? 'Aucune facture client.'
                : 'Aucune facture fournisseur.'
              : 'Connexion requise pour charger les factures.'}
          </Text>
        }
        renderItem={({ item }) => {
          const due = Number(item.balance_due_xof || 0);
          const unpaid =
            item.status !== 'PAID' &&
            item.status !== 'CANCELLED' &&
            due > 0;
          return (
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.title}>{item.number}</Text>
                <Badge
                  label={item.status || '—'}
                  tone={item.status === 'PAID' ? 'ok' : unpaid ? 'warn' : 'off'}
                />
              </View>
              <Text style={styles.sub}>
                Total {formatXof(item.total_xof)}
                {item.balance_due_xof != null
                  ? ` · reste ${formatXof(item.balance_due_xof)}`
                  : ''}
                {item.issued_at ? ` · ${String(item.issued_at).slice(0, 10)}` : ''}
              </Text>
              {kind === 'SUPPLIER' && !item.payment_authorized_at && unpaid && (
                <Text style={styles.warn}>
                  Paiement non autorisé — à valider en Approbations
                </Text>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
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
  segText: { fontWeight: '700', color: colors.muted },
  empty: { textAlign: 'center', marginTop: 24, color: colors.muted },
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
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '700', color: colors.ink, fontSize: 15 },
  sub: { color: colors.muted, marginTop: 4 },
  warn: {
    color: colors.warn,
    marginTop: 6,
    fontSize: 12,
    fontWeight: '600',
  },
});
