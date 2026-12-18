import React, { useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { avatarForRole, colors } from '../theme';
import { Icon, IconName } from './Icon';

export type DrawerItem = {
  key: string;
  label: string;
  section?: string;
  icon: IconName;
  badge?: number;
  active?: boolean;
  onPress: () => void;
};

type Props = {
  open: boolean;
  onClose: () => void;
  farmName?: string;
  userName?: string;
  initials?: string;
  roleLabel?: string;
  roleCode?: string;
  /** Rappel de droits affiché sous le menu (ex. « Lecture seule »). */
  note?: string;
  items: DrawerItem[];
  footer: DrawerItem[];
  onChangeRole: () => void;
  onLogout?: () => void;
};

type SectionGroup = { title: string; items: DrawerItem[] };

function groupItems(items: DrawerItem[]): SectionGroup[] {
  const map = new Map<string, DrawerItem[]>();
  for (const item of items) {
    const title = item.section || 'Menu';
    map.set(title, [...(map.get(title) || []), item]);
  }
  return [...map].map(([title, group]) => ({ title, items: group }));
}

function Row({ item, onClose }: { item: DrawerItem; onClose: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [
        styles.item,
        pressed && styles.itemPressed,
        item.active && styles.itemOn,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: !!item.active }}
      onPress={() => {
        onClose();
        item.onPress();
      }}
    >
      <Icon
        name={item.icon}
        color={item.active ? colors.greenPrimary : colors.iconMuted}
      />
      <Text
        style={[styles.itemLabel, item.active && styles.itemLabelOn]}
        numberOfLines={1}
      >
        {item.label}
      </Text>
      {!!item.badge && (
        <View style={styles.badge}>
          <Text style={styles.badgeText}>
            {item.badge > 99 ? '99+' : item.badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function AppDrawer({
  open,
  onClose,
  farmName = 'Ferme',
  userName,
  initials = '??',
  roleLabel = 'Terrain',
  roleCode,
  note,
  items,
  footer,
  onChangeRole,
  onLogout,
}: Props) {
  const insets = useSafeAreaInsets();
  const avatar = avatarForRole(roleCode);
  const groups = useMemo(() => groupItems(items), [items]);

  return (
    <Modal
      visible={open}
      animationType="fade"
      transparent
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable
          style={styles.backdrop}
          onPress={onClose}
          accessibilityLabel="Fermer le menu"
        />
        <View style={styles.panel}>
          <View
            style={[styles.head, { paddingTop: Math.max(insets.top, 12) + 12 }]}
          >
            <View style={styles.who}>
              <View style={[styles.avatar, { backgroundColor: avatar.bg }]}>
                <Text style={[styles.avatarText, { color: avatar.fg }]}>
                  {initials}
                </Text>
              </View>
              <View style={styles.flex}>
                <Text style={styles.userName} numberOfLines={1}>
                  {userName || 'Mon compte'}
                </Text>
                <Text style={styles.farm} numberOfLines={1}>
                  {farmName}
                </Text>
              </View>
            </View>
            <Pressable
              style={styles.role}
              accessibilityRole="button"
              accessibilityLabel={`Espace ${roleLabel}, changer`}
              onPress={() => {
                onClose();
                onChangeRole();
              }}
            >
              <View style={styles.flex}>
                <Text style={styles.roleEyebrow}>Espace</Text>
                <Text style={styles.roleName}>{roleLabel}</Text>
              </View>
              <Icon name="sync" size={14} color="#FCD34D" />
              <Text style={styles.roleChange}>Changer</Text>
            </Pressable>
          </View>

          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.nav}
            showsVerticalScrollIndicator={false}
          >
            {groups.map((group) => (
              <View key={group.title}>
                <Text style={styles.sectionTitle}>{group.title}</Text>
                {group.items.map((item) => (
                  <Row key={item.key} item={item} onClose={onClose} />
                ))}
              </View>
            ))}
            {!!note && (
              <View style={styles.note}>
                <Icon name="lock" size={15} color={colors.muted} />
                <Text style={styles.noteText}>{note}</Text>
              </View>
            )}
          </ScrollView>

          <View
            style={[styles.foot, { paddingBottom: Math.max(insets.bottom, 12) }]}
          >
            {footer.map((item) => (
              <Row key={item.key} item={item} onClose={onClose} />
            ))}
            {!!onLogout && (
              <Pressable
                style={({ pressed }) => [
                  styles.item,
                  pressed && styles.itemPressed,
                ]}
                accessibilityRole="button"
                onPress={() => {
                  onClose();
                  onLogout();
                }}
              >
                <Icon name="back" color={colors.danger} />
                <Text style={[styles.itemLabel, { color: colors.danger }]}>
                  Déconnexion
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  root: { flex: 1, flexDirection: 'row' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  panel: {
    width: '82%',
    maxWidth: 320,
    backgroundColor: colors.surface,
    elevation: 12,
  },
  head: {
    backgroundColor: colors.greenHeader,
    paddingHorizontal: 18,
    paddingBottom: 16,
  },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '700', fontSize: 15 },
  userName: { color: '#fff', fontWeight: '700', fontSize: 16 },
  farm: { color: colors.onHeaderMuted, fontSize: 12, marginTop: 2 },
  role: {
    marginTop: 14,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  roleEyebrow: { color: '#fff', fontSize: 12 },
  roleName: { color: '#fff', fontSize: 15, fontWeight: '700' },
  roleChange: { color: '#FCD34D', fontSize: 13, fontWeight: '700' },
  nav: { paddingHorizontal: 10, paddingBottom: 12 },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    color: colors.muted,
    paddingHorizontal: 10,
    paddingTop: 14,
    paddingBottom: 6,
  },
  item: {
    minHeight: 44,
    paddingHorizontal: 10,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  itemPressed: { backgroundColor: colors.bg },
  itemOn: { backgroundColor: colors.greenSoft },
  itemLabel: {
    flex: 1,
    fontSize: 14,
    fontWeight: '500',
    color: colors.inkSoft,
  },
  itemLabelOn: { color: colors.greenHeader, fontWeight: '700' },
  badge: {
    backgroundColor: colors.warn,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  note: {
    marginTop: 8,
    marginHorizontal: 10,
    padding: 10,
    borderRadius: 10,
    backgroundColor: colors.bg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noteText: { flex: 1, color: colors.muted, fontSize: 12 },
  foot: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingHorizontal: 10,
    paddingTop: 8,
  },
});
