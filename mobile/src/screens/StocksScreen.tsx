import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  StyleSheet,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  CachedInventoryItem,
  getCachedInventoryItems,
  isLowStock,
} from '../sync';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import { Badge } from '../ui';
import { useShell } from '../shell/ShellContext';

const CAT_LABELS: Record<string, string> = {
  FEED: 'Aliment',
  MEDICINE: 'Médicament',
  VACCINE: 'Vaccin',
  VET_MATERIAL: 'Mat. véto',
  EQUIPMENT: 'Équipement',
  LIVESTOCK_MATERIAL: 'Mat. élevage',
  CLEANING: 'Nettoyage',
  AGRICULTURAL: 'Agricole',
  OTHER: 'Autre',
};

export function StocksScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const [items, setItems] = useState<CachedInventoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const lowCount = items.filter(isLowStock).length;

  useFocusEffect(
    useCallback(() => {
      getCachedInventoryItems().then(setItems);
    }, [])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((i) => {
      if (lowOnly && !isLowStock(i)) return false;
      if (!q) return true;
      return `${i.code} ${i.name} ${i.category} ${i.location}`
        .toLowerCase()
        .includes(q);
    });
  }, [items, query, lowOnly]);

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.search}
        placeholder="Rechercher code, nom…"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />

      <View style={styles.filters}>
        <Text
          style={[
            styles.filter,
            !lowOnly && {
              borderColor: theme.accent,
              backgroundColor: theme.soft,
              color: theme.accent,
            },
          ]}
          onPress={() => setLowOnly(false)}
        >
          Tous
        </Text>
        <Text
          style={[
            styles.filter,
            lowOnly && {
              borderColor: theme.accent,
              backgroundColor: theme.soft,
              color: theme.accent,
            },
          ]}
          onPress={() => setLowOnly(true)}
        >
          Stocks bas
        </Text>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={
          <Text style={styles.empty}>
            Aucun article — synchronisez pour remplir le cache.
          </Text>
        }
        renderItem={({ item }) => {
          const low = isLowStock(item);
          return (
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.title}>
                  {item.code} — {item.name}
                </Text>
                {low && <Badge label="Bas" tone="warn" />}
              </View>
              <Text style={styles.sub}>
                {item.quantity_on_hand} {item.unit}
                {item.location ? ` · ${item.location}` : ''}
              </Text>
              <Text style={styles.cat}>
                {CAT_LABELS[item.category] || item.category}
                {low ? ` · seuil ${item.alert_threshold}` : ''}
              </Text>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  search: {
    backgroundColor: colors.greenMist,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 12,
    color: colors.ink,
  },
  filters: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  filter: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    overflow: 'hidden',
    fontWeight: '700',
    fontSize: 13,
    color: colors.muted,
    backgroundColor: colors.surface,
  },
  filterOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
    color: colors.greenDeep,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 14,
    marginBottom: 10,
    borderColor: colors.lineSoft,
    borderWidth: 1,
    ...shadow.soft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '700', color: colors.ink },
  sub: { color: colors.ink, marginTop: 4, fontWeight: '600' },
  cat: { color: colors.muted, marginTop: 2, fontSize: 12 },
  empty: { textAlign: 'center', marginTop: 32, color: colors.muted },
});
