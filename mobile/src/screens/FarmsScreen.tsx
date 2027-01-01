import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchMyFarms, fetchOwnerConsolidation, setActiveFarm } from '../api';
import { Banner, KpiGrid, ListCard, ListRow, shortFcfa } from '../blocks';
import { persistMembership } from '../authSession';
import { getMeta } from '../db';
import { FormPage } from '../form';
import { pullAndCache } from '../sync';
import { colors } from '../theme';
import { PrimaryButton } from '../ui';
import { useShell } from '../shell/ShellContext';

export function FarmsScreen() {
  const { refreshShell, roleCode } = useShell();
  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState('');
  const [loading, setLoading] = useState(false);
  const [totals, setTotals] = useState<any[]>([]);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    setActiveId((await getMeta('farm_id')) || '');
    if (!net.isConnected) return;
    setLoading(true);
    try {
      setRows(await fetchMyFarms());
      if (roleCode === 'OWNER') {
        const all = await fetchOwnerConsolidation().catch(() => null);
        setTotals(all?.farms || []);
      }
    } catch (e: any) {
      Alert.alert('Fermes indisponibles', e?.message || 'Réessayez.');
    } finally {
      setLoading(false);
    }
  }, [roleCode]);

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
      `Ouvrir « ${farm.name} » ? Ses données seront chargées dans le téléphone.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Ouvrir',
          onPress: async () => {
            setBusyId(farm.id);
            try {
              const res = await setActiveFarm(farm.id);
              const m = res.membership || membership;
              await persistMembership({ ...m, farm });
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
              Alert.alert('Changement refusé', e?.message || 'Réessayez.');
            } finally {
              setBusyId(null);
            }
          },
        },
      ]
    );
  };

  return (
    <FormPage busy={loading} onRefresh={refresh}>
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="Changer de site demande du réseau." />
      )}
      {rows.length === 0 && (
        <ListCard empty={loading ? 'Chargement…' : 'Aucune ferme associée.'} />
      )}
      {rows.map((item) => {
        const farm = item.farm || {};
        const isActive = farm.id === activeId;
        const figures = totals.find((t) => t.farm_id === farm.id);
        return (
          <View
            key={item.id || farm.id}
            style={[styles.card, isActive && styles.cardActive]}
          >
            <ListRow
              icon="home"
              tone={isActive ? 'ok' : 'neutral'}
              title={farm.name || 'Ferme'}
              subtitle={[item.role_name || item.role_code, farm.city]
                .filter(Boolean)
                .join(' · ')}
              pill={isActive ? 'Active' : undefined}
            />
            {!!figures && (
              <KpiGrid
                items={[
                  { label: 'Animaux', value: figures.animals_total },
                  { label: 'Poules', value: figures.poultry_total ?? 0 },
                  {
                    label: 'Trésorerie',
                    value: shortFcfa(figures.treasury_xof),
                    hint: 'FCFA',
                  },
                ]}
              />
            )}
            {!isActive && (
              <PrimaryButton
                label="Ouvrir ce site"
                onPress={() => switchFarm(item)}
                busy={busyId === farm.id}
              />
            )}
          </View>
        );
      })}
    </FormPage>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 14,
    paddingTop: 4,
    gap: 10,
  },
  cardActive: { borderColor: colors.primary, borderWidth: 1.5 },
});
