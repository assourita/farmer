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
import { colors, radius, spacing, shadow, themeForRole } from '../theme';

export type DrawerItem = {
  key: string;
  label: string;
  hint?: string;
  section?: string;
  mark?: string;
  onPress: () => void;
};

type Props = {
  open: boolean;
  onClose: () => void;
  farmName?: string;
  roleLabel?: string;
  roleCode?: string;
  items: DrawerItem[];
  onLogout?: () => void;
};

type SectionGroup = { title: string; items: DrawerItem[] };

function groupItems(items: DrawerItem[]): SectionGroup[] {
  const order: string[] = [];
  const map = new Map<string, DrawerItem[]>();
  for (const item of items) {
    const title = item.section || 'Menu';
    if (!map.has(title)) {
      map.set(title, []);
      order.push(title);
    }
    map.get(title)!.push(item);
  }
  return order.map((title) => ({ title, items: map.get(title)! }));
}

export function AppDrawer({
  open,
  onClose,
  farmName = 'Ferme',
  roleLabel = 'Terrain',
  roleCode,
  items,
  onLogout,
}: Props) {
  const insets = useSafeAreaInsets();
  const theme = themeForRole(roleCode);
  const groups = useMemo(() => groupItems(items), [items]);

  return (
    <Modal
      visible={open}
      animationType="fade"
      transparent
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View
          style={[
            styles.panel,
            {
              paddingTop: Math.max(insets.top, 10),
              paddingBottom: insets.bottom + 14,
            },
          ]}
        >
          <View style={[styles.head, { backgroundColor: theme.accent }]}>
            <View style={styles.headGlow} />
            <Text style={styles.headBrand}>FARM MANAGER</Text>
            <Text style={styles.headRole}>{theme.label}</Text>
            <Text style={styles.headTitle} numberOfLines={2}>
              {farmName}
            </Text>
            <Text style={styles.headSub}>
              {roleLabel} · {theme.tagline}
            </Text>
          </View>

          <ScrollView
            contentContainerStyle={styles.nav}
            showsVerticalScrollIndicator={false}
          >
            {groups.map((group) => (
              <View key={group.title} style={styles.section}>
                <Text style={styles.sectionTitle}>{group.title}</Text>
                {group.items.map((item) => (
                  <Pressable
                    key={item.key}
                    style={({ pressed }) => [
                      styles.item,
                      pressed && { backgroundColor: theme.soft },
                    ]}
                    onPress={() => {
                      onClose();
                      item.onPress();
                    }}
                  >
                    <View
                      style={[
                        styles.mark,
                        { backgroundColor: theme.soft },
                      ]}
                    >
                      <Text style={[styles.markText, { color: theme.accent }]}>
                        {item.mark || '·'}
                      </Text>
                    </View>
                    <View style={styles.itemMeta}>
                      <Text style={styles.itemLabel}>{item.label}</Text>
                      {!!item.hint && (
                        <Text style={styles.itemHint}>{item.hint}</Text>
                      )}
                    </View>
                    <Text style={[styles.chevron, { color: theme.accent }]}>
                      ›
                    </Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </ScrollView>

          {!!onLogout && (
            <Pressable
              style={({ pressed }) => [
                styles.logout,
                pressed && { opacity: 0.85 },
              ]}
              onPress={() => {
                onClose();
                onLogout();
              }}
            >
              <Text style={styles.logoutText}>Se déconnecter</Text>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  panel: {
    width: '86%',
    maxWidth: 340,
    backgroundColor: colors.bg,
    zIndex: 2,
    ...shadow.card,
  },
  head: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    paddingBottom: spacing.xl,
    overflow: 'hidden',
  },
  headGlow: {
    position: 'absolute',
    right: -40,
    top: -50,
    width: 160,
    height: 160,
    borderRadius: 80,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  headBrand: {
    color: 'rgba(255,255,255,0.7)',
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 1.6,
    marginBottom: 10,
  },
  headRole: {
    alignSelf: 'flex-start',
    color: '#fff',
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    overflow: 'hidden',
    marginBottom: 10,
  },
  headTitle: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 20,
    letterSpacing: -0.3,
  },
  headSub: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 13,
    marginTop: 6,
    fontWeight: '500',
    lineHeight: 18,
  },
  nav: {
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.md,
    paddingBottom: spacing.xl,
  },
  section: {
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: colors.muted,
    marginBottom: 6,
    marginLeft: 10,
  },
  item: {
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 2,
    backgroundColor: colors.surface,
  },
  mark: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  markText: {
    fontWeight: '800',
    fontSize: 12,
  },
  itemMeta: { flex: 1 },
  itemLabel: {
    fontWeight: '700',
    fontSize: 15,
    color: colors.ink,
  },
  itemHint: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  chevron: {
    fontSize: 22,
    fontWeight: '300',
  },
  logout: {
    marginHorizontal: spacing.sm,
    marginTop: 4,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(185, 28, 28, 0.18)',
  },
  logoutText: {
    color: colors.danger,
    fontWeight: '800',
    fontSize: 15,
    textAlign: 'center',
  },
});
