import React, { useCallback, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Switch } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import {
  Card,
  GhostButton,
  SectionLabel,
} from '../ui';
import { FeatureTile } from '../viz';
import { useShell } from '../shell/ShellContext';
import { logoutSession } from '../authSession';
import { setLargeText, useLargeText } from '../textScale';

export function ProfileScreen({ navigation }: any) {
  const large = useLargeText();
  const {
    farmName,
    roleLabel,
    username,
    initials,
    roleCode,
    refreshShell,
    onLoggedOut,
  } = useShell();
  const theme = themeForRole(roleCode);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      refreshShell();
    }, [refreshShell])
  );

  const logout = async () => {
    setBusy(true);
    try {
      await logoutSession(onLoggedOut);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>

<View style={styles.identity}>
        <View style={[styles.avatar, { backgroundColor: theme.soft }]}>
          <Text style={[styles.avatarText, { color: theme.accent }]}>
            {initials}
          </Text>
        </View>
        <Text style={styles.name}>{username || 'Utilisateur'}</Text>
        <Text style={styles.meta}>
          {username ? `${username} · ${roleLabel}` : roleLabel}
        </Text>
      </View>

      <SectionLabel label="Compte" />
      <Card>
        <Text style={styles.cardTitle}>Ferme active</Text>
        <Text style={styles.cardSub}>{farmName}</Text>
      </Card>

      <SectionLabel label="Affichage" />
      <Card>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, large && { fontSize: 20 }]}>Grande écriture</Text>
            <Text style={styles.cardSub}>Textes, boutons et pictogrammes plus grands.</Text>
          </View>
          <Switch
            value={large}
            onValueChange={(v) => void setLargeText(v)}
            trackColor={{ true: colors.greenSecondary, false: colors.line }}
            accessibilityLabel="Grande écriture"
          />
        </View>
      </Card>

      <FeatureTile
        wide
        scene="pilotage"
        title="Mode / rôle"
        subtitle={`Basculer le menu · ${roleLabel}`}
        onPress={() => navigation.navigate('RoleMode')}
      />
      <View style={{ height: 8 }} />
      <FeatureTile
        wide
        scene="approvals"
        title="Support"
        subtitle="Tickets technique / métier"
        onPress={() => navigation.navigate('Support')}
      />

      <View style={{ height: 8 }} />
      <GhostButton
        label={busy ? 'Déconnexion…' : 'Se déconnecter'}
        onPress={logout}
        disabled={busy}
        tone="danger"
      />
      <Text style={styles.hint}>Retour à l’écran de connexion</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  identity: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    paddingVertical: 22,
    paddingHorizontal: 16,
    marginBottom: 16,
    ...shadow.soft,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  avatarText: {
    fontWeight: '800',
    fontSize: 22,
  },
  name: { fontSize: 18, fontWeight: '800', color: colors.ink },
  meta: {
    color: colors.muted,
    marginTop: 4,
    fontWeight: '500',
    fontSize: 13,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
  hint: {
    textAlign: 'center',
    color: colors.muted,
    marginTop: 10,
    fontSize: 12,
  },
});
