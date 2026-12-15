import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Alert,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchOwnerPeriod } from '../api';
import { colors, spacing, themeForRole } from '../theme';
import {
  StatTile,
  SectionLabel,
} from '../ui';
import { useShell } from '../shell/ShellContext';

function isoDaysAgo(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function OwnerResultsScreen() {
  const { farmName, roleCode } = useShell();
  const theme = themeForRole(roleCode || 'OWNER');
  const [snap, setSnap] = useState<any>(null);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      const to = new Date().toISOString().slice(0, 10);
      const from = isoDaysAgo(6);
      setSnap(await fetchOwnerPeriod(from, to));
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Résultats indisponibles');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const live = snap?.livestock;
  const eggs = snap?.aviculture;
  const fin = snap?.finance;
  const com = snap?.commercial;

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} />}
    >

{!snap ? (
        <Text style={styles.empty}>
          {online
            ? 'Chargement…'
            : 'Connexion requise pour les résultats période.'}
        </Text>
      ) : (
        <>

<SectionLabel label="Élevage" />
          <View style={styles.stats}>
            <StatTile label="Effectif" value={live?.effectif_actuel ?? '—'} />
            <StatTile label="Naissances" value={live?.naissances ?? '—'} />
            <StatTile label="Décès" value={live?.deces_periode ?? '—'} />
          </View>

          <SectionLabel label="Aviculture" />
          <View style={styles.stats}>
            <StatTile label="Œufs nets" value={eggs?.oeufs_nets ?? '—'} />
            <StatTile label="Cassés" value={eggs?.oeufs_casses ?? '—'} />
          </View>

          <SectionLabel label="Finance" />
          <View style={styles.stats}>
            <StatTile
              label="Recettes"
              value={fin ? `${fin.recettes_xof} FCFA` : '—'}
            />
            <StatTile
              label="Dépenses"
              value={fin ? `${fin.depenses_xof} FCFA` : '—'}
            />
            <StatTile
              label="Créances"
              value={fin ? `${fin.creances_xof} FCFA` : '—'}
            />
            <StatTile
              label="Trésorerie"
              value={fin ? `${fin.tresorerie_xof} FCFA` : '—'}
            />
          </View>

          <SectionLabel label="Commercial" />
          <View style={styles.stats}>
            <StatTile label="Ventes" value={com?.ventes_commandes ?? '—'} />
            <StatTile
              label="CA ventes"
              value={com ? `${com.ventes_total_xof} FCFA` : '—'}
            />
            <StatTile label="Achats" value={com?.achats_commandes ?? '—'} />
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  pageTitle: { fontSize: 22, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 12, marginTop: 2 },
  section: {
    marginTop: 14,
    marginBottom: 8,
    fontWeight: '800',
    color: colors.ink,
    fontSize: 15,
  },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  empty: { color: colors.muted, marginTop: 20, textAlign: 'center' },
});
