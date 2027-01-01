import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { avatarForRole, colors, shadow } from '../theme';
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
          <Icon name="menu" size={21} color={colors.ink} />
        </Pressable>

        <View style={styles.brand}>
          <Text style={styles.brandName} numberOfLines={1}>
            {farmName}
          </Text>
          <Text style={styles.brandSub} numberOfLines={1}>
            Espace {roleLabel.toLowerCase()}
          </Text>
        </View>

        <Pressable
          style={styles.iconBtn}
          onPress={onNotif}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
          hitSlop={4}
        >
          <Icon name="bell" size={21} color={colors.ink} />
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
  wrap: { backgroundColor: colors.bg },
  bar: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 15,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow.soft,
  },
  brand: { flex: 1, minWidth: 0, paddingHorizontal: 2 },
  brandName: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  brandSub: { color: colors.muted, fontSize: 12, marginTop: 1 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '800', fontSize: 13 },
  dot: {
    position: 'absolute',
    top: 4,
    right: 4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.danger,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 2,
  },
  dotText: { color: '#fff', fontSize: 9, fontWeight: '800' },
});
