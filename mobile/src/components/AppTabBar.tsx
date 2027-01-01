import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { TabDef } from '../nav/roleNav';
import { colors } from '../theme';
import { Icon } from './Icon';

type Props = {
  tabs: TabDef[];
  active: string;
  onSelect: (key: TabDef['key']) => void;
};

function Tab({ tab, on, onPress }: { tab: TabDef; on: boolean; onPress: () => void }) {
  const progress = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    Animated.spring(progress, {
      toValue: on ? 1 : 0,
      speed: 18,
      bounciness: 6,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [on, progress]);

  return (
    <Pressable
      style={styles.tab}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={tab.label}
      accessibilityState={{ selected: on }}
    >
      <View style={styles.icon}>
        <Animated.View
          style={[
            styles.pill,
            {
              opacity: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [0, 1],
                extrapolate: 'clamp',
              }),
              transform: [
                { scaleX: progress.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] }) },
              ],
            },
          ]}
        />
        <View style={styles.glyph}>
          <Icon name={tab.icon} size={21} color={on ? colors.gold : colors.tabIdle} />
        </View>
      </View>
      <Animated.Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
        {tab.label}
      </Animated.Text>
    </Pressable>
  );
}

/** Seule barre du bas : les onglets du rôle. */
export function AppTabBar({ tabs, active, onSelect }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      {tabs.map((tab) => (
        <Tab
          key={tab.key}
          tab={tab}
          on={tab.key === active}
          onPress={() => onSelect(tab.key)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    paddingTop: 8,
    paddingHorizontal: 6,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  tab: {
    flex: 1,
    minHeight: 54,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  icon: { width: 54, height: 32, alignItems: 'center', justifyContent: 'center' },
  pill: {
    ...StyleSheet.absoluteFill,
    borderRadius: 16,
    backgroundColor: colors.primary,
  },
  glyph: { zIndex: 1 },
  label: { color: colors.tabIdle, fontSize: 11, fontWeight: '600' },
  labelOn: { color: colors.ink, fontWeight: '800' },
});
