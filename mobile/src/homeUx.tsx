import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { getMeta, setMeta } from './db';
import { colors, spacing } from './theme';
import { Card, GhostButton, PrimaryButton } from './ui';

type FirstUseTips = { title: string; tips: [string, string, string] };

export const HOME_FIRST_TIPS: Record<'manager' | 'owner', FirstUseTips> = {
  manager: {
    title: 'Vue gérant',
    tips: [
      'Chaque soir, collez les messages du groupe WhatsApp dans le journal.',
      'Notez les œufs et le lait chaque jour, même sans réseau : tout part quand il revient.',
      'Vous préparez les dépenses ; l’argent sort après l’accord du propriétaire.',
    ],
  },
  owner: {
    title: 'Pilotage propriétaire',
    tips: [
      'Aucun achat, dépense ou salaire ne part sans votre accord.',
      'Les rapports du gérant centralisent l’activité de la période.',
      'Basculez entre sites depuis l’onglet Sites si vous en gérez plusieurs.',
    ],
  },
};

export function FirstUseCard({
  roleKey,
  title,
  tips,
  accent,
}: {
  roleKey: string;
  title: string;
  tips: string[];
  accent?: string;
}) {
  const [visible, setVisible] = useState<boolean | null>(null);
  const metaKey = `first_use_done_${roleKey}`;

  useEffect(() => {
    let alive = true;
    (async () => {
      const done = await getMeta(metaKey);
      if (alive) setVisible(done !== '1');
    })();
    return () => {
      alive = false;
    };
  }, [metaKey]);

  const dismiss = useCallback(async () => {
    await setMeta(metaKey, '1');
    setVisible(false);
  }, [metaKey]);

  if (visible === null || !visible) return null;

  const tipLines = tips.slice(0, 4);
  const borderColor = accent || colors.greenPrimary;

  return (
    <Card
      style={{
        ...styles.firstUseCard,
        borderLeftColor: borderColor,
      }}
    >
      <Text style={styles.firstUseTitle}>{title}</Text>
      {tipLines.map((line, i) => (
        <Text key={i} style={styles.firstUseTip}>
          • {line}
        </Text>
      ))}
      <View style={styles.firstUseBtn}>
        <PrimaryButton label="Compris" onPress={dismiss} />
      </View>
    </Card>
  );
}

export type HomeAction = {
  key: string;
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
  busy?: boolean;
};

export function HomePrimaryActions({ actions }: { actions: HomeAction[] }) {
  const shown = actions.slice(0, 3);
  return (
    <View style={styles.actionStack}>
      {shown.map((a, i) => {
        const emphasized = i === 0;
        const useGhost = !emphasized && a.primary === false;
        if (useGhost) {
          return (
            <GhostButton
              key={a.key}
              label={a.label}
              onPress={a.onPress}
              disabled={a.disabled || a.busy}
            />
          );
        }
        return (
          <PrimaryButton
            key={a.key}
            label={a.label}
            onPress={a.onPress}
            disabled={a.disabled}
            busy={a.busy}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  firstUseCard: {
    marginBottom: spacing.md,
    borderLeftWidth: 4,
    paddingVertical: spacing.md,
  },
  firstUseTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 6,
  },
  firstUseTip: {
    fontSize: 13,
    color: colors.muted,
    lineHeight: 19,
    marginBottom: 2,
  },
  firstUseBtn: { marginTop: 10 },
  actionStack: { gap: 8, marginBottom: spacing.sm },
});