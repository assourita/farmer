import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getMeta, setMeta } from '../db';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import { Badge } from '../ui';
import { useShell } from '../shell/ShellContext';
import { labelForRole, ROLE_HINTS } from '../nav/roleNav';

function parseCodes(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return [...new Set(parsed.filter(Boolean).map(String))];
    }
  } catch {
    /* ignore */
  }
  return raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function RoleModeScreen({ navigation }: any) {
  const { roleCode, refreshShell } = useShell();
  const activeTheme = themeForRole(roleCode);
  const [codes, setCodes] = useState<string[]>([]);

  useFocusEffect(
    useCallback(() => {
      (async () => {
        const raw = await getMeta('role_codes');
        const list = parseCodes(raw);
        const active = (await getMeta('role_code')) || roleCode;
        if (list.length) {
          setCodes(list);
        } else if (active) {
          setCodes([active]);
        } else {
          setCodes(['EMPLOYEE']);
        }
      })();
    }, [roleCode])
  );

  const select = async (code: string) => {
    if (code === roleCode) {
      navigation.goBack();
      return;
    }
    await setMeta('role_code', code);
    await setMeta('role_label', labelForRole(code));
    await refreshShell();
    Alert.alert('Mode actif', labelForRole(code), [
      {
        text: 'OK',
        onPress: () => {
          navigation.navigate('Main', { screen: 'Home' });
        },
      },
    ]);
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>

<Text style={styles.sub}>
        Si vous cumulez plusieurs rôles sur cette ferme, choisissez l’espace à
        afficher.
      </Text>

      {codes.length <= 1 ? (
        <View
          style={[
            styles.card,
            {
              borderColor: activeTheme.accent,
              backgroundColor: activeTheme.soft,
            },
          ]}
        >
          <Text style={styles.cardTitle}>
            {labelForRole(codes[0] || roleCode)}
          </Text>
          <Text style={styles.cardSub}>
            Un seul rôle sur ce compte — pas de bascule nécessaire.
          </Text>
          <Badge label="Actif" tone="ok" />
        </View>
      ) : (
        codes.map((code) => {
          const active = code === roleCode;
          const t = themeForRole(code);
          return (
            <Pressable
              key={code}
              style={[
                styles.card,
                active && {
                  borderColor: t.accent,
                  backgroundColor: t.soft,
                },
              ]}
              onPress={() => select(code)}
            >
              <View style={styles.row}>
                <View style={[styles.swatch, { backgroundColor: t.accent }]} />
                <View style={styles.meta}>
                  <Text style={styles.cardTitle}>{labelForRole(code)}</Text>
                  <Text style={styles.cardSub}>
                    {ROLE_HINTS[code] || code} · {t.tagline}
                  </Text>
                </View>
                <Badge
                  label={active ? 'Actif' : 'Choisir'}
                  tone={active ? 'ok' : 'off'}
                />
              </View>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  sub: {
    color: colors.muted,
    marginBottom: 14,
    lineHeight: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 10,
    ...shadow.soft,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  swatch: {
    width: 12,
    height: 40,
    borderRadius: 6,
  },
  meta: { flex: 1 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4, fontSize: 13, lineHeight: 18 },
});
