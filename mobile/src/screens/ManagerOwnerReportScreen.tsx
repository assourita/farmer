import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  Pressable,
  TextInput,
  RefreshControl,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  createOwnerReport,
  downloadOwnerReportPdf,
  fetchOwnerReports,
  submitOwnerReport,
} from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { sharePdfBase64 } from '../sharePdf';
import { useShell } from '../shell/ShellContext';

function today() {
  return new Date().toISOString().slice(0, 10);
}

function monthStart() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

export function ManagerOwnerReportScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'FARM_MANAGER');
  const canWrite = roleCode === 'FARM_MANAGER';

  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pdfBusy, setPdfBusy] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [periodStart, setPeriodStart] = useState(monthStart());
  const [periodEnd, setPeriodEnd] = useState(today());
  const [difficulties, setDifficulties] = useState('');
  const [recommendations, setRecommendations] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      setRows(await fetchOwnerReports());
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Rapports indisponibles');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const save = async () => {
    if (!title.trim()) {
      Alert.alert('Titre requis', 'Donnez un titre au rapport.');
      return;
    }
    setBusy(true);
    try {
      await createOwnerReport({
        title: title.trim(),
        period_start: periodStart,
        period_end: periodEnd,
        difficulties: difficulties.trim(),
        recommendations: recommendations.trim(),
      });
      setOpen(false);
      setTitle('');
      setDifficulties('');
      setRecommendations('');
      await refresh();
      Alert.alert('Brouillon', 'Rapport créé — soumettez-le au propriétaire.');
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Création impossible');
    } finally {
      setBusy(false);
    }
  };

  const sharePdf = async (row: any) => {
    if (!online) {
      Alert.alert('En ligne requis', 'PDF indisponible hors ligne.');
      return;
    }
    setPdfBusy(row.id);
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
      setPdfBusy(null);
    }
  };

  const submit = (row: any) => {
    if (!canWrite || row.status === 'SUBMITTED') return;
    Alert.alert('Soumettre', `Envoyer « ${row.title} » au propriétaire ?`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'OK',
        onPress: async () => {
          setBusy(true);
          try {
            await submitOwnerReport(row.id);
            await refresh();
            Alert.alert('Envoyé', 'Rapport soumis.');
          } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Soumission impossible');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>

{canWrite && (
        <PrimaryButton
          label="+ Nouveau rapport"
          onPress={() => setOpen(true)}
          disabled={!online}
        />
      )}

      <FlatList
        style={{ marginTop: 12, flex: 1 }}
        data={rows}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            Aucun rapport. Rédigez le compte rendu périodique.
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.title}>{item.title}</Text>
              <Badge
                label={item.status}
                tone={item.status === 'SUBMITTED' ? 'ok' : 'warn'}
              />
            </View>
            <Text style={styles.sub}>
              {item.period_start} → {item.period_end}
            </Text>
            <View style={styles.actions}>
              <Pressable
                style={styles.pdfBtn}
                onPress={() => sharePdf(item)}
                disabled={!!pdfBusy || !online}
              >
                <Text style={styles.pdfBtnText}>
                  {pdfBusy === item.id ? 'PDF…' : 'Partager PDF'}
                </Text>
              </Pressable>
              {canWrite && item.status !== 'SUBMITTED' && (
                <Pressable
                  style={[styles.pdfBtn, styles.submitBtn]}
                  onPress={() => submit(item)}
                  disabled={busy || !online}
                >
                  <Text style={[styles.pdfBtnText, styles.submitBtnText]}>
                    Soumettre
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      />

      <KeyboardModalShell visible={open} onClose={() => setOpen(false)}>
              <Text style={styles.sheetTitle}>Nouveau rapport</Text>
              <TextInput
                style={styles.input}
                placeholder="Titre *"
                placeholderTextColor={colors.muted}
                value={title}
                onChangeText={setTitle}
              />
              <TextInput
                style={styles.input}
                placeholder="Début période AAAA-MM-JJ"
                placeholderTextColor={colors.muted}
                value={periodStart}
                onChangeText={setPeriodStart}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="Fin période AAAA-MM-JJ"
                placeholderTextColor={colors.muted}
                value={periodEnd}
                onChangeText={setPeriodEnd}
                autoCapitalize="none"
              />
              <TextInput
                style={[styles.input, styles.multi]}
                placeholder="Difficultés"
                placeholderTextColor={colors.muted}
                value={difficulties}
                onChangeText={setDifficulties}
                multiline
              />
              <TextInput
                style={[styles.input, styles.multi]}
                placeholder="Recommandations"
                placeholderTextColor={colors.muted}
                value={recommendations}
                onChangeText={setRecommendations}
                multiline
              />
              <PrimaryButton
                label={busy ? 'Enregistrement…' : 'Enregistrer brouillon'}
                onPress={save}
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
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4 },
  hint: { color: colors.muted, fontSize: 11, marginTop: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  pdfBtn: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.greenMist,
  },
  pdfBtnText: { fontWeight: '800', fontSize: 13, color: colors.greenDeep },
  submitBtn: {
    backgroundColor: colors.greenPrimary,
    borderColor: colors.greenPrimary,
  },
  submitBtnText: { color: '#fff' },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(23,37,28,0.35)',
  },
  sheet: {
    backgroundColor: colors.surface,
    padding: 16,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '90%',
  },
  sheetTitle: { fontWeight: '800', fontSize: 18, color: colors.ink },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 12,
    marginTop: 10,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  multi: { minHeight: 72, textAlignVertical: 'top' },
  cancel: {
    textAlign: 'center',
    marginTop: 14,
    color: colors.muted,
    fontWeight: '600',
  },
});
