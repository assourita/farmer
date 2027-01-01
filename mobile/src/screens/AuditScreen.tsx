import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  StyleSheet,
  RefreshControl,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchAuditLogs } from '../api';
import { ACTION_LABELS, ENTITY_LABELS } from '../auditLabels';
import { colors, spacing, themeForRole } from '../theme';
import { Badge } from '../ui';
import { useShell } from '../shell/ShellContext';

type AuditRow = {
  id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  username?: string | null;
  created_at: string;
};

const AUDIT_ROLES = new Set(['FARM_MANAGER', 'OWNER']);

function formatWhen(iso?: string) {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    return d.toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function AuditScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const allowed = AUDIT_ROLES.has(roleCode || '');

  const [rows, setRows] = useState<AuditRow[]>([]);
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!allowed) {
      setError('Accès réservé à la consultation des journaux d’audit.');
      return;
    }
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setError('Journal d’audit en ligne uniquement.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const list = await fetchAuditLogs();
      setRows(
        list.map((l: any) => ({
          id: l.id,
          action: l.action,
          entity_type: l.entity_type,
          entity_id: String(l.entity_id || ''),
          username: l.username,
          created_at: l.created_at,
        }))
      );
    } catch (e: any) {
      setError(e?.message || 'Chargement du journal impossible.');
    } finally {
      setBusy(false);
    }
  }, [allowed]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const unsub = NetInfo.addEventListener((state) => {
        setOnline(!!state.isConnected);
      });
      return () => unsub();
    }, [refresh])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((l) =>
      `${l.action} ${ACTION_LABELS[l.action] || ''} ${ENTITY_LABELS[l.entity_type] || ''} ${l.entity_type} ${l.entity_id} ${l.username || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, query]);

  return (
    <View style={styles.container}>

{!!error && <Text style={styles.error}>{error}</Text>}

      {allowed && (
        <TextInput
          style={styles.search}
          placeholder="Filtrer (action, entité, utilisateur)…"
          placeholderTextColor={colors.muted}
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
        />
      )}

      <FlatList
        data={allowed ? filtered : []}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {allowed ? 'Aucune entrée d’audit.' : 'Accès refusé.'}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle}>{ACTION_LABELS[item.action] || item.action}</Text>
              <Badge label={ENTITY_LABELS[item.entity_type] || item.entity_type || '—'} tone="off" />
            </View>
            <Text style={styles.cardSub}>{formatWhen(item.created_at)}</Text>
            <Text style={styles.cardSub}>
              {item.username || '—'} · {item.entity_id.slice(0, 8)}
              {item.entity_id.length > 8 ? '…' : ''}
            </Text>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    padding: spacing.xl,
    backgroundColor: colors.bg,
  },
  search: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    color: colors.ink,
  },
  error: { color: colors.danger, marginBottom: 8, fontWeight: '600' },
  empty: { color: colors.muted, marginTop: 24, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 10,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, flex: 1 },
  cardSub: { color: colors.muted, marginTop: 4 },
});
