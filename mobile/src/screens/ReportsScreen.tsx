import React, { useCallback, useState } from 'react';
import {
  Text,
  StyleSheet,
  RefreshControl,
  View,
  Alert,
  TextInput,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { fetchAccountingCsv, fetchDashboard } from '../api';
import { FormScroll } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Card,
  PrimaryButton,
  SectionLabel,
  StatTile,
} from '../ui';
import { useShell } from '../shell/ShellContext';

function daysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

const EXPORT_ROLES = new Set(['FARM_MANAGER', 'OWNER']);

export function ReportsScreen() {
  const { roleCode, farmName } = useShell();
  const theme = themeForRole(roleCode);
  const canExport = EXPORT_ROLES.has(roleCode || '');
  const [busy, setBusy] = useState(false);
  const [exportBusy, setExportBusy] = useState(false);
  const [error, setError] = useState('');
  const [from, setFrom] = useState(daysAgo(30));
  const [to, setTo] = useState(today());
  const [dash, setDash] = useState<Awaited<
    ReturnType<typeof fetchDashboard>
  > | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    const net = await NetInfo.fetch();
    if (!net.isConnected) {
      setError('Rapports en lecture seule — connexion requise.');
      setBusy(false);
      return;
    }
    try {
      setDash(await fetchDashboard());
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Chargement impossible');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const exportCsv = async () => {
    if (!canExport) return;
    const net = await NetInfo.fetch();
    if (!net.isConnected) {
      Alert.alert('En ligne requis', 'Export CSV impossible hors ligne.');
      return;
    }
    if (!from || !to) {
      Alert.alert('Période', 'Indiquez les dates from / to (AAAA-MM-JJ).');
      return;
    }
    setExportBusy(true);
    try {
      const { filename, csv } = await fetchAccountingCsv(from, to);
      const path = `${FileSystem.cacheDirectory || ''}${filename}`;
      await FileSystem.writeAsStringAsync(path, csv, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path, {
          mimeType: 'text/csv',
          dialogTitle: filename,
          UTI: 'public.comma-separated-values-text',
        });
      } else {
        Alert.alert('Export prêt', `Fichier : ${filename}`);
      }
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Export CSV impossible');
    } finally {
      setExportBusy(false);
    }
  };

  return (
    <FormScroll
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={load} />}
    >

      {!!error && <Text style={styles.error}>{error}</Text>}

      {canExport && (
        <>
          <SectionLabel label="Export comptable CSV" />
          <Text style={styles.muted}>Période (AAAA-MM-JJ)</Text>
          <View style={styles.periodRow}>
            <TextInput
              style={styles.input}
              value={from}
              onChangeText={setFrom}
              placeholder="Du"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
            />
            <TextInput
              style={styles.input}
              value={to}
              onChangeText={setTo}
              placeholder="Au"
              placeholderTextColor={colors.muted}
              autoCapitalize="none"
            />
          </View>
          <View style={{ marginVertical: 12 }}>
            <PrimaryButton
              label={exportBusy ? 'Export…' : 'Partager CSV compta'}
              onPress={exportCsv}
              busy={exportBusy}
              disabled={exportBusy}
            />
          </View>
        </>
      )}

      {!dash && !error && !busy && (
        <Card>
          <Text style={styles.muted}>
            Aucune donnée — tirez pour charger le tableau de bord.
          </Text>
        </Card>
      )}

      {dash && (
        <>
          <View style={styles.stats}>
            <StatTile label="Animaux" value={dash.livestock.total_animals} />
            <StatTile label="Poules" value={dash.livestock.poultry_count ?? 0} />
            <StatTile
              label="Stocks bas"
              value={dash.inventory.low_stock_count}
              warn={Number(dash.inventory.low_stock_count || 0) > 0}
            />
            <StatTile
              label="Trésorerie"
              value={`${Number(
                dash.finance.treasury_total_xof || 0
              ).toLocaleString('fr-FR')} F`}
            />
            <StatTile
              label="Créances"
              value={`${Number(
                dash.commercial.customer_receivable_xof || 0
              ).toLocaleString('fr-FR')} F`}
            />
            <StatTile
              label="Ventes"
              value={`${Number(
                dash.commercial.sales_total_xof || 0
              ).toLocaleString('fr-FR')} F`}
            />
          </View>

          {dash.livestock.by_species.length === 0 && (
            <Card>
              <Text style={styles.muted}>Aucun animal</Text>
            </Card>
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
  },
  error: { color: colors.danger, marginBottom: 8, fontWeight: '600' },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  line: { color: colors.ink, marginBottom: 6, fontWeight: '600' },
  muted: { color: colors.muted, marginBottom: 6 },
  periodRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
});
