import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  RefreshControl,
  TextInput,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  createFarmBackup,
  fetchFarmBackups,
  fetchFarmBackupDownload,
  restoreFarmBackup,
} from '../api';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

function formatWhen(iso?: string) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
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

const MANAGE_ROLES = new Set(['FARM_MANAGER', 'OWNER']);

export function BackupsScreen() {
  const { roleCode, farmName } = useShell();
  const theme = themeForRole(roleCode);
  const canManage = MANAGE_ROLES.has(roleCode || '');

  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [label, setLabel] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    if (!canManage) {
      setError('Accès réservé au gérant et au propriétaire.');
      return;
    }
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setError('Backups en ligne uniquement.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      setRows(await fetchFarmBackups());
    } catch (e: any) {
      setError(e?.message || 'Chargement backups impossible');
    } finally {
      setBusy(false);
    }
  }, [canManage]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const restoredCount = useMemo(
    () => rows.filter((b) => !!b.restored_at).length,
    [rows]
  );

  const create = async () => {
    if (!online) {
      Alert.alert('En ligne requis', 'Création de backup impossible hors ligne.');
      return;
    }
    setBusy(true);
    try {
      await createFarmBackup(label.trim());
      setLabel('');
      await refresh();
      Alert.alert('Backup créé', 'Instantané enregistré sur le serveur.');
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Création impossible');
    } finally {
      setBusy(false);
    }
  };

  const download = async (item: any) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Téléchargement impossible hors ligne.');
      return;
    }
    setBusy(true);
    try {
      const { filename, json } = await fetchFarmBackupDownload(item.id);
      const path = `${FileSystem.cacheDirectory || ''}${filename}`;
      await FileSystem.writeAsStringAsync(path, json, {
        encoding: FileSystem.EncodingType.UTF8,
      });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(path, {
          mimeType: 'application/json',
          dialogTitle: filename,
          UTI: 'public.json',
        });
      } else {
        Alert.alert('Fichier prêt', path);
      }
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Téléchargement impossible');
    } finally {
      setBusy(false);
    }
  };

  const restore = (item: any) => {
    Alert.alert(
      'Restaurer',
      `Remplacer les données actuelles par le backup du ${formatWhen(
        item.created_at
      )} ? Opération sensible.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Restaurer',
          style: 'destructive',
          onPress: async () => {
            setBusy(true);
            try {
              const res = await restoreFarmBackup(item.id);
              await refresh();
              Alert.alert(
                'Restauration',
                res.report
                  ? JSON.stringify(res.report).slice(0, 280)
                  : 'Backup restauré.'
              );
            } catch (e: any) {
              Alert.alert('Erreur', e?.message || 'Restauration échouée');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        style={styles.body}
        data={canManage ? rows : []}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>

{!!error && <Text style={styles.error}>{error}</Text>}
            
            {canManage && (
              <>
                <TextInput
                  style={styles.input}
                  placeholder="Libellé (optionnel)"
                  placeholderTextColor={colors.muted}
                  value={label}
                  onChangeText={setLabel}
                />
                <View style={{ marginVertical: 12 }}>
                  <PrimaryButton
                    label={busy ? '…' : '+ Créer un backup'}
                    onPress={create}
                    disabled={!online || busy}
                    busy={busy}
                  />
                </View>
                <View style={{ height: 12 }} />
              </>
            )}
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {canManage
              ? 'Aucun backup — créez le premier instantané.'
              : 'Accès refusé.'}
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.title} numberOfLines={1}>
                {item.label || `Backup ${String(item.id).slice(0, 8)}`}
              </Text>
              <Badge
                label={item.restored_at ? 'Restauré' : 'OK'}
                tone={item.restored_at ? 'warn' : 'ok'}
              />
            </View>
            <Text style={styles.sub}>{formatWhen(item.created_at)}</Text>
            <Text style={styles.sub}>
              {item.animals_count ?? 0} anim. · {item.partners_count ?? 0}{' '}
              part. · {item.inventory_count ?? 0} stock
            </Text>
            <View style={styles.actions}>
              <PrimaryButton
                label="JSON"
                onPress={() => download(item)}
                disabled={!online || busy}
              />
              <View style={{ height: 8 }} />
              <PrimaryButton
                label="Restaurer"
                onPress={() => restore(item)}
                disabled={!online || busy}
              />
            </View>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  body: { flex: 1 },
  listContent: { padding: spacing.xl, paddingBottom: 40, flexGrow: 1 },
  error: { color: colors.danger, marginBottom: 8, fontWeight: '600' },
  empty: { color: colors.muted, marginTop: 24, textAlign: 'center' },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    color: colors.ink,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4 },
  actions: { marginTop: 10 },
});
