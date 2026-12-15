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
import { createSupportTicket, fetchSupportTickets } from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

const CATEGORIES = [
  { value: 'METIER', label: 'Métier' },
  { value: 'TECHNIQUE', label: 'Technique' },
  { value: 'FACTURATION', label: 'Facturation' },
  { value: 'AUTRE', label: 'Autre' },
];

function toneFor(status: string) {
  if (status === 'ANSWERED') return 'ok' as const;
  if (status === 'CLOSED') return 'off' as const;
  return 'warn' as const;
}

export function SupportTicketsScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<any | null>(null);
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('METIER');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    try {
      setRows(await fetchSupportTickets());
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Chargement tickets impossible');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const save = async () => {
    if (!subject.trim() || !body.trim()) {
      Alert.alert('Champs requis', 'Sujet et message sont obligatoires.');
      return;
    }
    if (!online) {
      Alert.alert('En ligne requis', 'Création ticket impossible hors ligne.');
      return;
    }
    setBusy(true);
    try {
      await createSupportTicket({
        subject: subject.trim(),
        body: body.trim(),
        category,
      });
      setOpen(false);
      setSubject('');
      setBody('');
      setCategory('METIER');
      await refresh();
      Alert.alert('Ticket créé', 'L’équipe support a été notifiée.');
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Création échouée');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>

<PrimaryButton
        label="+ Nouveau ticket"
        onPress={() => setOpen(true)}
        disabled={!online}
      />

      <FlatList
        style={{ marginTop: 12 }}
        data={rows}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <Text style={styles.empty}>
            Aucun ticket. Décrivez un problème métier ou technique.
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => setDetail(item)}>
            <View style={styles.row}>
              <Text style={styles.title}>{item.subject}</Text>
              <Badge label={item.status} tone={toneFor(item.status)} />
            </View>
            <Text style={styles.sub}>
              {item.category} ·{' '}
              {item.created_at
                ? String(item.created_at).slice(0, 10)
                : '—'}
            </Text>
          </Pressable>
        )}
      />

      <KeyboardModalShell visible={!!detail} onClose={() => setDetail(null)}>
              <Text style={styles.sheetTitle}>{detail?.subject}</Text>
              <Badge
                label={detail?.status || '—'}
                tone={toneFor(detail?.status || '')}
              />
              <Text style={styles.label}>Message</Text>
              <Text style={styles.bodyText}>{detail?.body}</Text>
              {!!detail?.reply && (
                <>
                  <Text style={styles.label}>Réponse</Text>
                  <Text style={styles.bodyText}>{detail.reply}</Text>
                </>
              )}
              <Pressable onPress={() => setDetail(null)}>
                <Text style={styles.cancel}>Fermer</Text>
              </Pressable>
      </KeyboardModalShell>

      <KeyboardModalShell visible={open} onClose={() => setOpen(false)}>
              <Text style={styles.sheetTitle}>Nouveau ticket</Text>
              <Text style={styles.label}>Catégorie</Text>
              <View style={styles.chipRow}>
                {CATEGORIES.map((c) => (
                  <Pressable
                    key={c.value}
                    style={[
                      styles.chip,
                      category === c.value && styles.chipOn,
                    ]}
                    onPress={() => setCategory(c.value)}
                  >
                    <Text style={styles.chipText}>{c.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.label}>Sujet *</Text>
              <TextInput
                style={styles.input}
                value={subject}
                onChangeText={setSubject}
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Message *</Text>
              <TextInput
                style={[styles.input, styles.multiline]}
                value={body}
                onChangeText={setBody}
                multiline
                placeholderTextColor={colors.muted}
              />
              <PrimaryButton
                label={busy ? 'Envoi…' : 'Envoyer'}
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
  sheetTitle: { fontWeight: '800', fontSize: 18, color: colors.ink, marginBottom: 8 },
  label: {
    fontWeight: '700',
    fontSize: 13,
    color: colors.ink,
    marginBottom: 6,
    marginTop: 10,
  },
  bodyText: { color: colors.ink, lineHeight: 20 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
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
  multiline: { minHeight: 100, textAlignVertical: 'top' },
  cancel: {
    textAlign: 'center',
    marginTop: 12,
    color: colors.muted,
    fontWeight: '600',
  },
});
