import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { avatarForRole, colors } from '../theme';
import { Icon } from './Icon';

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
  const avatar = avatarForRole(roleCode);

  return (
    <View style={[styles.wrap, { paddingTop: Math.max(insets.top, 10) }]}>
      <View style={styles.bar}>
        <Pressable
          style={styles.iconBtn}
          onPress={onMenu}
          accessibilityRole="button"
          accessibilityLabel="Menu"
          hitSlop={6}
        >
          <Icon name="menu" size={22} color="#fff" />
        </Pressable>

        <View style={styles.brand}>
          <Text style={styles.brandName} numberOfLines={1}>
            FARM MANAGER
          </Text>
          <Text style={styles.brandSub} numberOfLines={1}>
            {farmName} · {roleLabel}
          </Text>
        </View>

        <Pressable
          style={styles.iconBtn}
          onPress={onNotif}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
          hitSlop={4}
        >
          <Icon name="bell" size={22} color="#fff" />
          {notifCount > 0 && (
            <View style={styles.dot}>
              <Text style={styles.dotText}>
                {notifCount > 9 ? '9+' : notifCount}
              </Text>
            </View>
          )}
        </Pressable>
        <Pressable
          onPress={onProfile}
          accessibilityRole="button"
          accessibilityLabel="Profil"
          hitSlop={6}
        >
          <View style={[styles.avatar, { backgroundColor: avatar.bg }]}>
            <Text style={[styles.avatarText, { color: avatar.fg }]}>
              {initials}
            </Text>
          </View>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.greenHeader },
  bar: {
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: { flex: 1, minWidth: 0 },
  brandName: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  brandSub: { color: colors.onHeaderMuted, fontSize: 12, marginTop: 2 },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '700', fontSize: 12 },
  dot: {
    position: 'absolute',
    top: 2,
    right: 2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#F59E0B',
    borderWidth: 2,
    borderColor: colors.greenHeader,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  dotText: { color: '#111', fontSize: 9, fontWeight: '700' },
});
