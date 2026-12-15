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
  fetchDashboard,
  fetchPartners,
  fetchSalesOrders,
  fetchSalesQuotes,
} from '../api';
import { pendingCount, runFullSync } from '../sync';
import { colors, spacing, themeForRole } from '../theme';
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
  InsightStat,
  VBarChart,
} from '../viz';
import { useShell } from '../shell/ShellContext';
import { navigateRoleTarget } from '../nav/roleNav';

export function SalesHomeScreen({ navigation }: any) {
  const { refreshShell, username, roleCode, farmName } = useShell();
  const theme = themeForRole(roleCode || 'SALES');
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [clients, setClients] = useState(0);
  const [orders, setOrders] = useState(0);
  const [openQuotes, setOpenQuotes] = useState(0);
  const [salesTotal, setSalesTotal] = useState('—');
  const [salesRaw, setSalesRaw] = useState(0);
  const [recent, setRecent] = useState<any[]>([]);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setMessage('Commercial nécessite une connexion.');
      return;
    }
    try {
      const [partners, orderList, quotes, dash] = await Promise.all([
        fetchPartners('CLIENT'),
        fetchSalesOrders(),
        fetchSalesQuotes().catch(() => []),
        fetchDashboard().catch(() => null),
      ]);
      const alsoBoth = await fetchPartners('CLIENT_SUPPLIER').catch(() => []);
      setClients(partners.length + alsoBoth.length);
      setOrders(orderList.length);
      setOpenQuotes(
        quotes.filter(
          (q: any) =>
            !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status)
        ).length
      );
      setRecent(orderList.slice(0, 5));
      if (dash?.commercial?.sales_total_xof != null) {
        const n = Number(dash.commercial.sales_total_xof || 0);
        setSalesRaw(n);
        setSalesTotal(
          n >= 1_000_000
            ? `${(n / 1_000_000).toFixed(1)} M F`
            : `${Math.round(n).toLocaleString('fr-FR')} F`
        );
      }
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

  const greet = username ? `Bonjour, ${username}` : 'Commercial';

  const pipeline = useMemo(
    () => [
      { label: 'Clients', value: clients, color: theme.accent },
      { label: 'Devis', value: openQuotes, color: colors.warn },
      { label: 'Cmd', value: orders, color: colors.greenPrimary },
    ],
    [clients, openQuotes, orders, theme.accent]
  );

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
          label={pending > 0 ? `${pending} sync` : 'Terrain'}
          tone={pending > 0 ? 'warn' : 'ok'}
        />
      </View>

      <Text style={styles.greetTitle}>{greet}</Text>

      <FirstUseCard
        roleKey="sales"
        title={HOME_FIRST_TIPS.sales.title}
        tips={HOME_FIRST_TIPS.sales.tips}
        accent={theme.accent}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.insightRow}>
        <InsightStat
          label="CA dash"
          value={salesTotal}
          hint="Ventes consolidées"
          tone="ok"
          barPct={Math.min(100, salesRaw / 50000)}
        />
        <InsightStat
          label="Devis ouverts"
          value={openQuotes}
          hint={`${orders} commandes`}
          tone={openQuotes > 0 ? 'warn' : 'ok'}
          barPct={Math.min(100, openQuotes * 12)}
        />
      </View>

      <ChartCard title="Pipeline commercial" subtitle="Clients · devis · commandes">
        <VBarChart data={pipeline} showValues maxHeight={72} />
      </ChartCard>

      <HomePrimaryActions
        actions={[
          {
            key: 'sales',
            label: 'Nouvelle vente',
            onPress: () => go({ kind: 'tab', name: 'Sales' }),
          },
          {
            key: 'customers',
            label: 'Clients',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Customers' }),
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

      <SectionLabel label="Dernières commandes" />
      {recent.length === 0 ? (
        <Text style={styles.empty}>Aucune commande — créez un devis.</Text>
      ) : (
        recent.map((o) => (
          <Card
            key={o.id}
            onPress={() => go({ kind: 'tab', name: 'Sales' })}
          >
            <Text style={styles.cardTitle}>
              {o.number} · {o.total_xof} FCFA
            </Text>
            <Text style={styles.cardSub}>
              {o.status} · {o.ordered_at}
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
