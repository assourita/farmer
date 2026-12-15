import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  RefreshControl,
  ScrollView,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  fetchCashAccounts,
  fetchDashboard,
  fetchInvoices,
} from '../api';
import { pendingCount, runFullSync } from '../sync';
import { colors, spacing } from '../theme';
import {
  FirstUseCard,
  HomePrimaryActions,
  HOME_FIRST_TIPS,
} from '../homeUx';
import {
  Badge,
  Card,
  GhostButton,
  SectionLabel,
} from '../ui';
import {
  ChartCard,
  HBarChart,
  InsightStat,
} from '../viz';
import { useShell } from '../shell/ShellContext';
import { navigateRoleTarget } from '../nav/roleNav';

function formatXof(raw?: string | number | null) {
  const n = Number(raw || 0);
  if (!Number.isFinite(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} M`;
  return `${Math.round(n).toLocaleString('fr-FR')} F`;
}

export function AccountantHomeScreen({ navigation }: any) {
  const { refreshShell, username, farmName } = useShell();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [treasury, setTreasury] = useState('—');
  const [receivable, setReceivable] = useState('—');
  const [treasuryRaw, setTreasuryRaw] = useState(0);
  const [receivableRaw, setReceivableRaw] = useState(0);
  const [customerDue, setCustomerDue] = useState(0);
  const [supplierDue, setSupplierDue] = useState(0);
  const [openInvoices, setOpenInvoices] = useState<any[]>([]);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setMessage('Compta nécessite une connexion.');
      return;
    }
    try {
      const [dash, customerInv, supplierInv, accounts] = await Promise.all([
        fetchDashboard().catch(() => null),
        fetchInvoices('CUSTOMER'),
        fetchInvoices('SUPPLIER').catch(() => []),
        fetchCashAccounts(),
      ]);
      if (dash?.finance?.treasury_total_xof != null) {
        const t = Number(dash.finance.treasury_total_xof || 0);
        setTreasuryRaw(t);
        setTreasury(formatXof(t));
      } else {
        const sum = accounts.reduce(
          (s: number, a: any) => s + Number(a.balance_xof || 0),
          0
        );
        setTreasuryRaw(sum);
        setTreasury(formatXof(sum));
      }
      if (dash?.commercial?.customer_receivable_xof != null) {
        const r = Number(dash.commercial.customer_receivable_xof || 0);
        setReceivableRaw(r);
        setReceivable(formatXof(r));
      }
      const open = (list: any[]) =>
        list.filter(
          (i: any) =>
            i.status !== 'PAID' &&
            i.status !== 'CANCELLED' &&
            Number(i.balance_due_xof || 0) > 0
        );
      const dueCustomer = open(customerInv);
      const dueSupplier = open(supplierInv);
      setCustomerDue(dueCustomer.length);
      setSupplierDue(dueSupplier.length);
      setOpenInvoices(dueCustomer.slice(0, 5));
      setMessage('');
    } catch (e: any) {
      setMessage(e?.message || 'Chargement impossible');
    }
  }, [refreshShell]);

  useFocusEffect(
    useCallback(() => {
      refresh();
      const unsub = NetInfo.addEventListener((state) => {
        setOnline(!!state.isConnected);
      });
      return () => unsub();
    }, [refresh])
  );

  const syncNow = async () => {
    setBusy(true);
    try {
      const result = await runFullSync();
      setMessage(`Sync OK — ${result.pushed} opération(s).`);
      await refresh();
    } catch (e: any) {
      setMessage(e?.message || 'Sync échouée');
    } finally {
      setBusy(false);
    }
  };

  const greet = username ? `Bonjour, ${username}` : 'Comptabilité';
  const unpaid = customerDue + supplierDue;
  const financePeak = Math.max(1, treasuryRaw, receivableRaw);

  const go = (target: Parameters<typeof navigateRoleTarget>[1]) =>
    navigateRoleTarget(navigation, target);

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} />}
    >
      <View style={styles.row}>
        <Badge
          label={online ? 'En ligne' : 'Hors ligne'}
          tone={online ? 'ok' : 'off'}
        />
        <Badge
          label={pending > 0 ? `${pending} sync` : 'Finance'}
          tone={pending > 0 ? 'warn' : 'ok'}
        />
      </View>

      <Text style={styles.greetTitle}>{greet}</Text>

      <FirstUseCard
        roleKey="accountant"
        title={HOME_FIRST_TIPS.accountant.title}
        tips={HOME_FIRST_TIPS.accountant.tips}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.insightRow}>
        <InsightStat
          label="Trésorerie"
          value={treasury}
          hint="Soldes consolidés"
          tone="ok"
          barPct={Math.round((treasuryRaw / financePeak) * 100)}
        />
        <InsightStat
          label="Créances"
          value={receivable}
          hint={`${unpaid} à régler`}
          tone={unpaid > 0 ? 'warn' : 'ok'}
          barPct={Math.round((receivableRaw / financePeak) * 100)}
        />
      </View>

      <ChartCard
        title="Exposition financière"
        subtitle="Trésorerie vs créances (échelle relative)"
      >
        <HBarChart
          data={[
            {
              label: 'Tréso.',
              value: treasuryRaw,
              color: colors.greenPrimary,
            },
            {
              label: 'Créances',
              value: receivableRaw,
              color: colors.warn,
            },
          ]}
          maxValue={financePeak}
        />
      </ChartCard>
      <HomePrimaryActions
        actions={[
          {
            key: 'collect',
            label: 'Encaisser',
            onPress: () => go({ kind: 'tab', name: 'Collect' }),
          },
          {
            key: 'treasury',
            label: 'Trésorerie',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Treasury' }),
          },
          {
            key: 'invoices',
            label: 'Factures',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Invoices' }),
          },
        ]}
      />
      <GhostButton
        label={busy ? 'Synchronisation…' : 'Synchroniser'}
        onPress={syncNow}
        disabled={!online || busy}
      />

      <SectionLabel label="Factures client ouvertes" />
      {openInvoices.length === 0 ? (
        <Text style={styles.empty}>Rien à encaisser pour le moment.</Text>
      ) : (
        openInvoices.map((inv) => (
          <Card
            key={inv.id}
            onPress={() => go({ kind: 'tab', name: 'Collect' })}
          >
            <Text style={styles.cardTitle}>
              {inv.number} · reste {inv.balance_due_xof} FCFA
            </Text>
            <Text style={styles.cardSub}>
              {inv.status} · total {inv.total_xof} FCFA
            </Text>
          </Card>
        ))
      )}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  greetTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 8,
  },
  msg: { color: colors.greenDeep, fontWeight: '600', marginBottom: 8 },
  insightRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  empty: { color: colors.muted, marginBottom: 8 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
});
