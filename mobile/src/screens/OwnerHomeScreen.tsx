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
import { fetchDashboard, fetchOwnerConsolidation } from '../api';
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

function formatXof(raw?: string | number | null) {
  const n = Number(raw || 0);
  if (!Number.isFinite(n)) return '—';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} M`;
  return `${Math.round(n).toLocaleString('fr-FR')} F`;
}

export function OwnerHomeScreen({ navigation }: any) {
  const { refreshShell, username, farmName, roleCode } = useShell();
  const theme = themeForRole(roleCode || 'OWNER');
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [totals, setTotals] = useState<any>(null);
  const [farms, setFarms] = useState<any[]>([]);
  const [siteDash, setSiteDash] = useState<any>(null);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setMessage('Supervision propriétaire nécessite une connexion.');
      return;
    }
    try {
      const [cons, dash] = await Promise.all([
        fetchOwnerConsolidation().catch(() => null),
        fetchDashboard().catch(() => null),
      ]);
      if (cons) {
        setTotals(cons.totals);
        setFarms(cons.farms || []);
      }
      setSiteDash(dash);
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

  const greet = username ? `Bonjour, ${username}` : 'Propriétaire';
  const treasury = Number(totals?.treasury_xof || 0);
  const receivable = Number(totals?.receivable_xof || 0);
  const financePeak = Math.max(1, treasury, receivable);
  const lowStock = Number(totals?.low_stock_count || 0);
  const overdue = Number(totals?.overdue_tasks || 0);

  const alertChart = useMemo(
    () => [
      {
        label: 'Sites',
        value: Number(totals?.farms_count || 0),
        color: theme.accent,
      },
      {
        label: 'Anim.',
        value: Number(totals?.animals_total || 0),
        color: colors.greenPrimary,
      },
      { label: 'Stocks', value: lowStock, color: colors.warn },
      { label: 'Retard', value: overdue, color: colors.danger },
    ],
    [totals, lowStock, overdue, theme.accent]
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
        <Badge label={farmName || 'Site actif'} tone="ok" />
      </View>

      <Text style={styles.greetTitle}>{greet}</Text>

      <FirstUseCard
        roleKey="owner"
        title={HOME_FIRST_TIPS.owner.title}
        tips={HOME_FIRST_TIPS.owner.tips}
        accent={theme.accent}
      />

      {!!message && <Text style={styles.msg}>{message}</Text>}

      <View style={styles.insightRow}>
        <InsightStat
          label="Trésorerie"
          value={totals ? formatXof(treasury) : '—'}
          hint={`${totals?.farms_count ?? '—'} site(s)`}
          tone="ok"
          barPct={Math.round((treasury / financePeak) * 100)}
        />
        <InsightStat
          label="Créances"
          value={totals ? formatXof(receivable) : '—'}
          hint={lowStock > 0 ? `${lowStock} stocks bas` : 'OK stocks'}
          tone={lowStock > 0 || overdue > 0 ? 'warn' : 'ok'}
          barPct={Math.round((receivable / financePeak) * 100)}
        />
      </View>

      <ChartCard
        title="Consolidation"
        subtitle="Sites · animaux · alertes stocks / retards"
      >
        <VBarChart data={alertChart} showValues maxHeight={72} />
      </ChartCard>
      {siteDash && (
        <>
          <SectionLabel label={`Site actif — ${farmName}`} />
          <View style={styles.insightRow}>
            <InsightStat
              label="Animaux"
              value={siteDash.livestock?.total_animals ?? '—'}
              hint="Cheptel local"
              tone="neutral"
            />
            <InsightStat
              label="Stocks bas"
              value={siteDash.inventory?.low_stock_count ?? '—'}
              hint="Seuils site"
              tone={
                Number(siteDash.inventory?.low_stock_count || 0) > 0
                  ? 'warn'
                  : 'ok'
              }
            />
          </View>
        </>
      )}

      <HomePrimaryActions
        actions={[
          {
            key: 'results',
            label: 'Résultats',
            onPress: () => go({ kind: 'tab', name: 'Results' }),
          },
          {
            key: 'reports',
            label: 'Rapports',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'OwnerReports' }),
          },
          {
            key: 'farms',
            label: 'Sites',
            primary: false,
            onPress: () => go({ kind: 'tab', name: 'Farms' }),
          },
        ]}
      />
      <GhostButton
        label={busy ? 'Synchronisation…' : 'Synchroniser'}
        onPress={syncNow}
        disabled={!online || busy}
      />

      <SectionLabel label="Sites" />
      {farms.length === 0 ? (
        <Text style={styles.empty}>Aucun site propriétaire détecté.</Text>
      ) : (
        farms.slice(0, 4).map((f) => (
          <Card
            key={f.farm_id}
            onPress={() => go({ kind: 'tab', name: 'Farms' })}
          >
            <Text style={styles.cardTitle}>
              {f.farm_name}
              {f.is_default ? ' · actif' : ''}
            </Text>
            <Text style={styles.cardSub}>
              {f.animals_total} animaux · {f.treasury_xof} FCFA
              {f.city ? ` · ${f.city}` : ''}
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
