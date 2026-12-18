import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  Banner,
  blockStyles,
  BottomBar,
  ListCard,
  ListRow,
  Pill,
  SectionHead,
} from '../blocks';
import { Icon, IconName } from '../components/Icon';
import { getMeta, setMeta } from '../db';
import { labelForRole } from '../nav/roleNav';
import { useShell } from '../shell/ShellContext';
import { colors, themeForRole } from '../theme';
import { PrimaryButton } from '../ui';

const ROLE_ICONS: Record<string, IconName> = {
  OWNER: 'chart',
  ADMIN: 'users',
  FARM_MANAGER: 'shield',
  LIVESTOCK_MANAGER: 'leaf',
  VET: 'heart',
  STOREKEEPER: 'box',
  ACCOUNTANT: 'wallet',
  SALES: 'cart',
  EMPLOYEE: 'egg',
};

function parseCodes(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return [...new Set(parsed.filter(Boolean).map(String))];
    }
  } catch {
    /* ancien format : codes séparés par des virgules */
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function RoleModeScreen({ navigation }: any) {
  const { roleCode, farmName, refreshShell } = useShell();
  const [codes, setCodes] = useState<string[]>([]);
  const [chosen, setChosen] = useState<string>(roleCode);

  useFocusEffect(
    useCallback(() => {
      setChosen(roleCode);
      void getMeta('role_codes').then((raw) => {
        const list = parseCodes(raw);
        setCodes(list.length ? list : [roleCode || 'EMPLOYEE']);
      });
    }, [roleCode])
  );

  const confirm = async () => {
    if (chosen !== roleCode) {
      await setMeta('role_code', chosen);
      await setMeta('role_label', labelForRole(chosen));
      await refreshShell();
    }
    navigation.navigate('Main', { screen: 'Home' });
  };

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={blockStyles.content}>
        <SectionHead title="Ferme active" />
        <ListCard>
          <ListRow icon="home" title={farmName} pill="Active" />
        </ListCard>

        <SectionHead title="Entrer en tant que" />
        <View style={styles.card}>
          {codes.map((code, i) => {
            const on = code === chosen;
            return (
              <Pressable
                key={code}
                style={[styles.row, i > 0 && styles.line, on && styles.rowOn]}
                onPress={() => setChosen(code)}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
              >
                <View style={styles.icon}>
                  <Icon
                    name={ROLE_ICONS[code] || 'users'}
                    color={colors.greenPrimary}
                  />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.title}>{labelForRole(code)}</Text>
                  <Text style={styles.sub}>{themeForRole(code).tagline}</Text>
                </View>
                {code === roleCode && <Pill label="Actuel" tone="ok" />}
                {on && <Icon name="check" color={colors.greenPrimary} />}
              </Pressable>
            );
          })}
        </View>
        {codes.length === 1 && (
          <Banner icon="users" text="Votre compte a un seul rôle sur cette ferme." />
        )}
      </ScrollView>
      <BottomBar>
        <PrimaryButton
          label={`Continuer comme ${labelForRole(chosen)}`}
          onPress={confirm}
        />
      </BottomBar>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1, minWidth: 0 },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    overflow: 'hidden',
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  rowOn: { backgroundColor: colors.greenMist },
  line: { borderTopWidth: 1, borderTopColor: colors.line },
  icon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: colors.greenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  sub: { color: colors.muted, fontSize: 12, marginTop: 2 },
});
