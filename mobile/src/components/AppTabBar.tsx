import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TabDef } from '../nav/roleNav';
import { colors } from '../theme';
import { Icon } from './Icon';

type Props = {
  tabs: TabDef[];
  active: string;
  onSelect: (key: TabDef['key']) => void;
};

/** Barre d'onglets du rôle. `fab` = bouton central surélevé (saisie rapide). */
export function AppTabBar({ tabs, active, onSelect }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {tabs.map((tab) => {
        const on = tab.key === active;
        const color = on ? colors.greenPrimary : colors.tabIdle;
        return (
          <Pressable
            key={tab.key}
            style={styles.tab}
            onPress={() => onSelect(tab.key)}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: on }}
          >
            {tab.fab ? (
              <View style={styles.fab}>
                <Icon name={tab.icon} size={24} color="#fff" />
              </View>
            ) : (
              <Icon name={tab.icon} size={22} color={color} />
            )}
            <Text
              style={[styles.label, { color }, on && styles.labelOn]}
              numberOfLines={1}
            >
              {tab.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  tab: {
    flex: 1,
    minHeight: 58,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  fab: {
    width: 50,
    height: 50,
    marginTop: -26,
    borderRadius: 16,
    backgroundColor: colors.greenPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: colors.greenPrimary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 9,
  },
  label: { fontSize: 11, fontWeight: '500' },
  labelOn: { fontWeight: '700' },
});
