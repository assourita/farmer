import React, { useCallback, useState } from 'react';
import {
  Text,
  StyleSheet,
  ScrollView,
  View,
  RefreshControl,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { getMeta } from '../db';
import { pendingCount, runFullSync } from '../sync';
import { colors, spacing } from '../theme';
import {
  Badge,
  Card,
  GhostButton,
  PrimaryButton,
  QuickLink,
  SectionLabel,
} from '../ui';
import { FeatureTile } from '../viz';
import { useShell } from '../shell/ShellContext';
import { navigateRoleTarget } from '../nav/roleNav';
import { logoutSession } from '../authSession';

export function MoreScreen({ navigation }: any) {
  const {
    refreshShell,
    roleNav,
    roleCode,
    roleLabel,
    farmName,
    onLoggedOut,
  } = useShell();
  const [pending, setPending] = useState(0);
  const [user, setUser] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    setUser((await getMeta('username')) || '');
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    await refreshShell();
  }, [refreshShell]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const rootNav = () => navigation.getParent() || navigation;

  const syncNow = async () => {
    setBusy(true);
    setMessage('');
    try {
      const result = await runFullSync();
      setMessage(`Sync OK — ${result.pushed} opération(s).`);
      await refresh();
    } catch (e: any) {
      setMessage(e?.message || 'Sync échouée');
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await logoutSession(onLoggedOut);
    } finally {
      setBusy(false);
    }
  };

  const syncLabel = !online
    ? 'Hors ligne'
    : pending > 0
      ? `${pending} en attente`
      : 'Synchronisé';

  return (
    <ScrollView
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl refreshing={busy} onRefresh={refresh} />
      }
    >
      <Text style={styles.greet}>
        {user ? `${farmName} · ${roleLabel}` : 'Plus'}
      </Text>

      <View style={styles.row}>
        <Badge
          label={syncLabel}
          tone={!online || pending > 0 ? 'warn' : 'ok'}
        />
      </View>
      {!!message && <Text style={styles.msg}>{message}</Text>}

      {roleCode === 'FARM_MANAGER' && (
        <>
          <SectionLabel label="Raccourcis gérant" />
          <View style={styles.featureWrap}>
            <FeatureTile
              scene="approvals"
              title="Demandes"
              subtitle="Accord attendu"
              onPress={() =>
                navigateRoleTarget(rootNav(), {
                  kind: 'tab',
                  name: 'Approve',
                })
              }
            />
            <FeatureTile
              scene="personnel"
              title="Personnel"
              subtitle="RH ferme"
              onPress={() =>
                navigateRoleTarget(rootNav(), {
                  kind: 'tab',
                  name: 'Employees',
                })
              }
            />
            <FeatureTile
              scene="reports"
              title="Rapports"
              subtitle="CSV & synthèse"
              onPress={() =>
                navigateRoleTarget(rootNav(), {
                  kind: 'stack',
                  name: 'Reports',
                })
              }
            />
            <FeatureTile
              scene="trace"
              title="Audit"
              subtitle="Journal"
              onPress={() =>
                navigateRoleTarget(rootNav(), {
                  kind: 'stack',
                  name: 'Audit',
                })
              }
            />
          </View>
        </>
      )}

      <SectionLabel label="Fonctions" />
      {roleNav.more.map((link) =>
        link.key === 'outbox' ? (
          <Card
            key={link.key}
            onPress={() => navigateRoleTarget(rootNav(), link.target)}
          >
            <View style={styles.outboxRow}>
              <View style={styles.meta}>
                <Text style={styles.cardTitle}>{link.title}</Text>
                <Text style={styles.cardSub}>{link.sub}</Text>
              </View>
              <Badge
                label={`${pending}`}
                tone={pending > 0 ? 'warn' : 'ok'}
              />
            </View>
          </Card>
        ) : (
          <QuickLink
            key={link.key}
            title={link.title}
            subtitle={link.sub}
            onPress={() => navigateRoleTarget(rootNav(), link.target)}
          />
        )
      )}

      {roleNav.homeMode !== 'courier' && (
        <>
      <QuickLink
        title="Mode / rôle"
        subtitle={`Changer le menu si plusieurs rôles · ${roleLabel}`}
        onPress={() => rootNav()?.navigate('RoleMode')}
      />
      <QuickLink
        title="Support"
        subtitle="Ouvrir un ticket"
        onPress={() => rootNav()?.navigate('Support')}
      />
        </>
      )}

      <PrimaryButton
        label={busy ? 'Synchronisation…' : 'Synchroniser maintenant'}
        onPress={syncNow}
        disabled={!online}
        busy={busy}
      />

      <View style={{ height: 12 }} />
      <SectionLabel label="Session" />
      <GhostButton
        label={busy ? 'Déconnexion…' : 'Se déconnecter'}
        onPress={logout}
        disabled={busy}
        tone="danger"
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  greet: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 12,
  },
  row: { flexDirection: 'row', gap: 8, marginBottom: 12, flexWrap: 'wrap' },
  msg: {
    color: colors.greenDeep,
    fontWeight: '600',
    marginBottom: 10,
  },
  featureWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 8,
  },
  outboxRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  meta: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
});
