import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { spacing, typography, themeForRole } from '../theme';

type Props = {
  farmName?: string;
  roleLabel?: string;
  roleCode?: string;
  initials?: string;
  notifCount?: number;
  onMenu: () => void;
  onNotif: () => void;
  onProfile: () => void;
};

function BellIcon({ color = '#fff' }: { color?: string }) {
  return (
    <View style={bell.wrap} accessibilityElementsHidden>
      <View style={[bell.dome, { borderColor: color }]} />
      <View style={[bell.body, { borderColor: color }]} />
      <View style={[bell.clapper, { backgroundColor: color }]} />
    </View>
  );
}

export function AppHeader({
  farmName = 'Ferme',
  roleLabel = 'Terrain',
  roleCode,
  initials = '??',
  notifCount = 0,
  onMenu,
  onNotif,
  onProfile,
}: Props) {
  const insets = useSafeAreaInsets();
  const theme = themeForRole(roleCode);

  return (
    <View
      style={[
        styles.wrap,
        {
          paddingTop: Math.max(insets.top, 10),
          backgroundColor: theme.accent,
        },
      ]}
    >
      <View style={styles.bar}>
        <Pressable
          style={styles.iconBtn}
          onPress={onMenu}
          accessibilityLabel="Menu"
          hitSlop={10}
        >
          <Text style={styles.menuGlyph}>☰</Text>
        </Pressable>

        <View style={styles.brand}>
          <Text style={styles.brandName} numberOfLines={1}>
            FARM MANAGER
          </Text>
          <Text style={styles.brandSub} numberOfLines={1}>
            {farmName} · {roleLabel}
          </Text>
        </View>

        <View style={styles.actions}>
          <Pressable
            style={styles.iconBtn}
            onPress={onNotif}
            accessibilityLabel="Notifications"
            hitSlop={10}
          >
            <BellIcon />
            {notifCount > 0 && (
              <View style={styles.dot}>
                <Text style={styles.dotText}>
                  {notifCount > 9 ? '9+' : notifCount}
                </Text>
              </View>
            )}
          </Pressable>
          <Pressable
            style={styles.iconBtn}
            onPress={onProfile}
            accessibilityLabel="Profil"
            hitSlop={10}
          >
            <View style={[styles.avatar, { backgroundColor: theme.soft }]}>
              <Text style={[styles.avatarText, { color: theme.accent }]}>
                {initials}
              </Text>
            </View>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const bell = StyleSheet.create({
  wrap: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  dome: {
    width: 10,
    height: 5,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
    marginBottom: -1,
  },
  body: {
    width: 16,
    height: 11,
    borderWidth: 2,
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    borderTopLeftRadius: 2,
    borderTopRightRadius: 2,
  },
  clapper: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 1,
  },
});

const styles = StyleSheet.create({
  wrap: {
    borderBottomWidth: 0,
  },
  bar: {
    minHeight: 64,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuGlyph: { color: '#fff', fontSize: 20, fontWeight: '700', marginTop: -2 },
  brand: { flex: 1, minWidth: 0, paddingVertical: 2 },
  brandName: {
    ...typography.brand,
    color: '#fff',
    fontSize: 12,
    letterSpacing: 0.8,
  },
  brandSub: {
    color: 'rgba(255,255,255,0.88)',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 3,
  },
  actions: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontWeight: '800',
    fontSize: 12,
  },
  dot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#F59E0B',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  dotText: { color: '#fff', fontSize: 9, fontWeight: '800' },
});
