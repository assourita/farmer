import React, { useCallback, useMemo, useState } from 'react';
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
  fetchEmployees,
  fetchInvoices,
} from '../api';
import { getDb, getMeta } from '../db';
import {
  getCachedInventoryItems,
  getCachedPurchaseRequests,
  isLowStock,
  pendingCount,
  runFullSync,
} from '../sync';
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
  ChartLegend,
  InsightStat,
  VBarChart,
} from '../viz';
import { useShell } from '../shell/ShellContext';
import { navigateRoleTarget } from '../nav/roleNav';

function formatXof(raw?: string | number | null) {
  const n = Number(raw || 0);
  if (!Number.isFinite(n)) return '—';
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(1)} M`;
  }
  return `${Math.round(n).toLocaleString('fr-FR')} F`;
}

function rawNum(raw?: string | number | null) {
  const n = Number(raw || 0);
  return Number.isFinite(n) ? n : 0;
}

export function ManagerHomeScreen({ navigation }: any) {
  const { refreshShell, username, farmName } = useShell();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [approvals, setApprovals] = useState(0);
  const [ffPending, setFfPending] = useState(0);
  const [lowStock, setLowStock] = useState(0);
  const [openTasks, setOpenTasks] = useState(0);
  const [topRequests, setTopRequests] = useState<any[]>([]);
  const [treasury, setTreasury] = useState<string | number>('—');
  const [receivable, setReceivable] = useState<string | number>('—');
  const [treasuryRaw, setTreasuryRaw] = useState(0);
  const [receivableRaw, setReceivableRaw] = useState(0);
  const [openCustomerInvoices, setOpenCustomerInvoices] = useState(0);
  const [staffActive, setStaffActive] = useState(0);
  const [staffTotal, setStaffTotal] = useState(0);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);

    const reqs = await getCachedPurchaseRequests();
    const pendingReqs = reqs.filter(
      (r) => r.status === 'PENDING_APPROVAL' || r.status === 'DRAFT'
    );
    setApprovals(pendingReqs.length);
    setTopRequests(pendingReqs.slice(0, 4));

    const items = await getCachedInventoryItems();
    setLowStock(items.filter(isLowStock).length);

    const db = await getDb();
    const farmId = await getMeta('farm_id');
    if (farmId) {
      const row = await db.getFirstAsync<{ c: number }>(
        `SELECT COUNT(*) as c FROM tasks_cache
         WHERE farm_id = ? AND status != 'COMPLETED'`,
        [farmId]
      );
      setOpenTasks(row?.c ?? 0);
    }

    if (net.isConnected) {
      try {
        const [supplier, customer, dash, accounts, staff] = await Promise.all([
          fetchInvoices('SUPPLIER').catch(() => []),
          fetchInvoices('CUSTOMER').catch(() => []),
          fetchDashboard().catch(() => null),
          fetchCashAccounts().catch(() => []),
          fetchEmployees().catch(() => []),
        ]);
        setStaffTotal(staff.length);
        setStaffActive(
          staff.filter((e: any) => e.status === 'ACTIVE').length
        );
        setFfPending(
          supplier.filter(
            (i: any) =>
              i.status !== 'PAID' &&
              i.status !== 'CANCELLED' &&
              Number(i.balance_due_xof || 0) > 0 &&
              !i.payment_authorized_at
          ).length
        );
        setOpenCustomerInvoices(
          customer.filter(
            (i: any) =>
              i.status !== 'PAID' &&
              i.status !== 'CANCELLED' &&
              Number(i.balance_due_xof || 0) > 0
          ).length
        );
        if (dash) {
          const t = rawNum(dash.finance?.treasury_total_xof);
          const r = rawNum(dash.commercial?.customer_receivable_xof);
          setTreasuryRaw(t);
          setReceivableRaw(r);
          setReceivable(formatXof(r));
          setTreasury(formatXof(t));
        } else if (accounts.length) {
          const sum = accounts.reduce(
            (s: number, a: any) => s + Number(a.balance_xof || 0),
            0
          );
          setTreasuryRaw(sum);
          setTreasury(formatXof(sum));
        }
      } catch {
        setFfPending(0);
      }
    } else {
      setFfPending(0);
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
    setMessage('');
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

  const syncLabel =
    pending > 0 ? `${pending} en attente` : online ? 'Synchronisé' : 'Hors ligne';
  const greet = username ? `Bonjour, ${username}` : 'Vue gérant';
  const alerts = approvals + ffPending + lowStock;

  const alertSeries = useMemo(
    () => [
      { label: 'Demandes', value: approvals, color: colors.warn },
      {
        label: 'Fact. fourn.',
        value: ffPending,
        color: colors.danger,
      },
      { label: 'Stocks', value: lowStock, color: colors.info },
      { label: 'Tâches', value: openTasks, color: colors.greenPrimary },
    ],
    [approvals, ffPending, lowStock, openTasks]
  );

  const financePeak = Math.max(1, treasuryRaw, receivableRaw);
  const staffPct =
    staffTotal > 0 ? Math.round((staffActive / staffTotal) * 100) : 0;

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
          label={syncLabel}
          tone={pending > 0 ? 'warn' : online ? 'ok' : 'off'}
        />
      </View>

      <Text style={styles.greetTitle}>{greet}</Text>

      <FirstUseCard
        roleKey="manager"
        title={HOME_FIRST_TIPS.manager.title}
        tips={HOME_FIRST_TIPS.manager.tips}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <SectionLabel label="Pulse du jour" />
      <View style={styles.insightRow}>
        <InsightStat
          label="À traiter"
          value={alerts}
          hint={alerts > 0 ? 'Approbations & stocks' : 'Rien de bloquant'}
          tone={alerts > 0 ? 'warn' : 'ok'}
          barPct={Math.min(100, alerts * 12)}
        />
        <InsightStat
          label="Personnel"
          value={staffActive}
          hint={`${staffPct}% actifs · ${staffTotal} fiches`}
          tone="ok"
          barPct={staffPct || 8}
        />
      </View>
      <View style={[styles.insightRow, { marginTop: 8 }]}>
        <InsightStat
          label="Trésorerie"
          value={treasury}
          hint="Soldes consolidés"
          tone="neutral"
          barPct={
            financePeak > 0
              ? Math.round((treasuryRaw / financePeak) * 100)
              : 0
          }
        />
        <InsightStat
          label="Créances"
          value={receivable}
          hint={`${openCustomerInvoices} FC ouvertes`}
          tone={openCustomerInvoices > 0 ? 'warn' : 'ok'}
          barPct={
            financePeak > 0
              ? Math.round((receivableRaw / financePeak) * 100)
              : 0
          }
        />
      </View>

      <SectionLabel label="Charge & alertes" />
      <ChartCard
        title="Répartition des signaux"
        subtitle="Demandes d’achat · factures fournisseur · stocks · tâches"
      >
        <VBarChart data={alertSeries} showValues />
        <ChartLegend items={alertSeries} />
      </ChartCard>

      <HomePrimaryActions
        actions={[
          {
            key: 'approve',
            label: 'Approbations',
            onPress: () => go({ kind: 'tab', name: 'Approve' }),
          },
          {
            key: 'employees',
            label: 'Personnel',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Employees' }),
          },
          {
            key: 'treasury',
            label: 'Trésorerie',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Treasury' }),
          },
        ]}
      />
      <GhostButton
        label={busy ? 'Synchronisation…' : 'Synchroniser'}
        onPress={syncNow}
        disabled={!online || busy}
      />

      <SectionLabel label="File d’approbation" />
      {topRequests.length === 0 ? (
        <Card>
          <Text style={styles.cardTitle}>File claire</Text>
          <Text style={styles.cardSub}>
            Aucune demande en attente — les demandes d’achat apparaîtront ici
            avec montant et demandeur.
          </Text>
        </Card>
      ) : (
        topRequests.map((r) => (
          <Card
            key={r.id}
            onPress={() => go({ kind: 'tab', name: 'Approve' })}
          >
            <View style={styles.taskRow}>
              <View style={styles.taskMeta}>
                <Text style={styles.cardTitle}>
                  {r.number} · {r.summary}
                </Text>
                <Text style={styles.cardSub}>
                  {r.status === 'DRAFT' ? 'Brouillon' : 'En attente'} ·{' '}
                  {r.requested_by || '—'} · {r.total_estimated_xof} FCFA
                </Text>
                <View style={styles.miniTrack}>
                  <View
                    style={[
                      styles.miniFill,
                      {
                        width: `${Math.min(
                          100,
                          Math.max(
                            8,
                            (Number(r.total_estimated_xof || 0) /
                              Math.max(
                                1,
                                ...topRequests.map((x) =>
                                  Number(x.total_estimated_xof || 0)
                                )
                              )) *
                              100
                          )
                        )}%`,
                      },
                    ]}
                  />
                </View>
              </View>
              <Badge
                label={r.status === 'DRAFT' ? 'Brouillon' : 'Attente'}
                tone="warn"
              />
            </View>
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
  insightRow: { flexDirection: 'row', gap: 8, marginBottom: 4 },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  taskMeta: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
  miniTrack: {
    marginTop: 8,
    height: 4,
    borderRadius: 99,
    backgroundColor: colors.lineSoft,
    overflow: 'hidden',
  },
  miniFill: {
    height: 4,
    borderRadius: 99,
    backgroundColor: colors.warn,
  },
});
