import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  Pressable,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { downloadOwnerReportPdf, fetchOwnerReports } from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { sharePdfBase64 } from '../sharePdf';
import { useShell } from '../shell/ShellContext';

export function OwnerReportsScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'OWNER');
  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [selected, setSelected] = useState<any | null>(null);
  const [pdfBusy, setPdfBusy] = useState(false);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    try {
      setRows(await fetchOwnerReports());
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Rapports indisponibles');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const sharePdf = async (row: any) => {
    if (!online) {
      Alert.alert('En ligne requis', 'PDF indisponible hors ligne.');
      return;
    }
    if (row.status !== 'SUBMITTED') {
      Alert.alert(
        'Non soumis',
        'Seuls les rapports soumis sont disponibles en PDF pour le propriétaire.'
      );
      return;
    }
    setPdfBusy(true);
    try {
      const { filename, base64 } = await downloadOwnerReportPdf(row.id);
      await sharePdfBase64({
        base64,
        filename,
        dialogTitle: row.title || filename,
      });
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Partage PDF impossible');
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {online
              ? 'Aucun rapport soumis pour ce site.'
              : 'Connexion requise.'}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => setSelected(item)}>
            <View style={styles.row}>
              <Text style={styles.title}>{item.title}</Text>
              <Badge label={item.status} tone="ok" />
            </View>
            <Text style={styles.sub}>
              {item.period_start} → {item.period_end}
              {item.author_label ? ` · ${item.author_label}` : ''}
            </Text>
            {!!item.difficulties && (
              <Text style={styles.diff} numberOfLines={2}>
                Difficultés : {item.difficulties}
              </Text>
            )}
          </Pressable>
        )}
      />

      <KeyboardModalShell
        visible={!!selected}
        onClose={() => setSelected(null)}
      >
              <Text style={styles.sheetTitle}>{selected?.title}</Text>
              <Text style={styles.sub}>
                {selected?.period_start} → {selected?.period_end}
              </Text>
              {!!selected?.difficulties && (
                <>
                  <Text style={styles.label}>Difficultés</Text>
                  <Text style={styles.body}>{selected.difficulties}</Text>
                </>
              )}
              {!!selected?.recommendations && (
                <>
                  <Text style={styles.label}>Recommandations</Text>
                  <Text style={styles.body}>{selected.recommendations}</Text>
                </>
              )}
              <View style={{ height: 12 }} />
              <PrimaryButton
                label={pdfBusy ? 'PDF…' : 'Partager PDF'}
                onPress={() => selected && sharePdf(selected)}
                disabled={!online || pdfBusy || selected?.status !== 'SUBMITTED'}
                busy={pdfBusy}
              />
              <Pressable onPress={() => setSelected(null)}>
                <Text style={styles.cancel}>Fermer</Text>
              </Pressable>
      </KeyboardModalShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  pageTitle: { fontSize: 22, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 12, marginTop: 2 },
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
  sub: { color: colors.muted, marginTop: 4, fontSize: 12 },
  diff: { color: colors.ink, marginTop: 8, fontSize: 13 },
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
    maxHeight: '75%',
  },
  sheetTitle: { fontWeight: '800', fontSize: 18, color: colors.ink },
  label: {
    fontWeight: '800',
    marginTop: 14,
    marginBottom: 6,
    color: colors.ink,
  },
  body: { color: colors.ink, lineHeight: 20 },
  cancel: {
    textAlign: 'center',
    marginTop: 18,
    color: colors.muted,
    fontWeight: '600',
  },
});
