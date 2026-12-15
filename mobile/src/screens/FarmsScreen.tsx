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
import { fetchMyFarms, setActiveFarm } from '../api';
import { getMeta, setMeta } from '../db';
import { pullAndCache } from '../sync';
import { colors, spacing, themeForRole } from '../theme';
import { Badge } from '../ui';
import { useShell } from '../shell/ShellContext';

export function FarmsScreen() {
  const { refreshShell, roleCode } = useShell();
  const theme = themeForRole(roleCode || 'OWNER');
  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    setActiveId((await getMeta('farm_id')) || '');
    if (!net.isConnected) return;
    try {
      setRows(await fetchMyFarms());
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Fermes indisponibles');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const switchFarm = (membership: any) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Changez de site une fois connecté.');
      return;
    }
    const farm = membership.farm;
    if (!farm?.id) return;
    if (farm.id === activeId) return;

    Alert.alert(
      'Changer de site',
      `Activer « ${farm.name} » et recharger le cache ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Activer',
          onPress: async () => {
            setBusyId(farm.id);
            try {
              const res = await setActiveFarm(farm.id);
              const m = res.membership || membership;
              const roleCodes: string[] =
                Array.isArray(m.role_codes) && m.role_codes.length
                  ? m.role_codes
                  : Array.isArray(m.roles)
                    ? m.roles.map((r: any) => r.code).filter(Boolean)
                    : [m.role_code || 'OWNER'];
              const roleCode = m.role_code || roleCodes[0] || 'OWNER';
              await setMeta('farm_id', farm.id);
              await setMeta('farm_name', farm.name || '');
              await setMeta('role_codes', JSON.stringify(roleCodes));
              await setMeta('role_code', roleCode);
              await setMeta(
                'role_label',
                m.role_name || roleCode || 'Propriétaire'
              );
              try {
                await pullAndCache();
              } catch {
                // cache optionnel
              }
              await refreshShell();
              setActiveId(farm.id);
              await refresh();
              Alert.alert(
                'Site actif',
                `${farm.name} est maintenant le site actif.`
              );
            } catch (e: any) {
              Alert.alert('Erreur', e?.message || 'Changement échoué');
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.id || item.farm?.id}
        ListEmptyComponent={
          <Text style={styles.empty}>Aucune ferme associée.</Text>
        }
        renderItem={({ item }) => {
          const farm = item.farm || {};
          const isActive = farm.id === activeId;
          const busy = busyId === farm.id;
          return (
            <Pressable
              style={[styles.card, isActive && styles.cardActive]}
              onPress={() => switchFarm(item)}
              disabled={busy}
            >
              <View style={styles.row}>
                <Text style={styles.title}>{farm.name || 'Ferme'}</Text>
                {isActive && <Badge label="Actif" tone="ok" />}
              </View>
              <Text style={styles.sub}>
                {item.role_name || item.role_code || '—'}
                {farm.city ? ` · ${farm.city}` : ''}
              </Text>
              <Text style={styles.cta}>
                {busy
                  ? 'Activation…'
                  : isActive
                    ? 'Site courant'
                    : 'Toucher pour activer'}
              </Text>
            </Pressable>
          );
        }}
      />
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
  cardActive: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '700', color: colors.ink, fontSize: 16 },
  sub: { color: colors.muted, marginTop: 4 },
  cta: {
    color: colors.greenDeep,
    fontWeight: '700',
    marginTop: 8,
    fontSize: 12,
  },
});
