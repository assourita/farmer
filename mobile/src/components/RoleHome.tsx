import React, { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import {
  ActionGrid,
  Banner,
  blockStyles,
  Greeting,
  Kpi,
  KpiGrid,
  QuickAction,
  SyncBanner,
} from '../blocks';
import { FirstUseCard, HOME_FIRST_TIPS } from '../homeUx';
import { useShell } from '../shell/ShellContext';
import { pendingCount, runFullSync } from '../sync';
import { colors } from '../theme';
import { fs, useLargeText } from '../textScale';
import { navigateRoleTarget, RoleNav, TabKey } from '../nav/roleNav';
import { Icon, IconName } from './Icon';

/** Saisies rapides du gérant : œufs, traite, vente. */
const QUICK: { tab: TabKey; label: string; icon: IconName }[] = [
  { tab: 'Eggs', label: 'Œufs', icon: 'egg' },
  { tab: 'Milk', label: 'Traite', icon: 'milk' },
  { tab: 'Sales', label: 'Vente', icon: 'cart' },
];

function quickActionsFor(nav: RoleNav) {
  // Le propriétaire consulte : aucune saisie rapide.
  if (nav.homeMode !== 'manager') return [];
  const reachable = new Set<string>([
    ...nav.tabs.map((t) => String(t.key)),
    ...nav.drawer.filter((d) => d.target.kind === 'tab').map((d) => String(d.target.name)),
  ]);
  return QUICK.filter((q) => reachable.has(q.tab));
}

type Props = {
  roleKey: keyof typeof HOME_FIRST_TIPS;
  subtitle: string;
  kpis: Kpi[];
  actions: QuickAction[];
  /** Charge les données de l'écran ; appelé au focus et après une synchro. */
  load: (online: boolean) => Promise<void>;
  /** Message affiché hors ligne quand l'espace lit le serveur en direct. */
  offlineNote?: string;
  children?: React.ReactNode;
};

/** Accueil commun aux rôles : état réseau, chiffres clés, raccourcis, listes. */
export function RoleHome({
  roleKey,
  subtitle,
  kpis,
  actions,
  load,
  offlineNote,
  children,
}: Props) {
  const navigation = useNavigation<any>();
  const { refreshShell, username, roleNav } = useShell();
  const big = useLargeText();
  const quick = quickActionsFor(roleNav);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    try {
      await load(!!net.isConnected);
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Chargement impossible');
    }
  }, [load, refreshShell]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      return NetInfo.addEventListener((state) => {
        setOnline(!!state.isConnected);
      });
    }, [refresh])
  );

  /** Tirer vers le bas : envoie les saisies en attente, puis recharge. */
  const sync = async () => {
    setBusy(true);
    let failure = '';
    try {
      if (online) await runFullSync();
    } catch (e: any) {
      failure = e?.message || 'Synchronisation échouée';
    }
    await refresh();
    if (failure) setError(failure);
    setBusy(false);
  };

  const tips = HOME_FIRST_TIPS[roleKey];

  return (
    <View style={styles.flex}>
    <ScrollView
      contentContainerStyle={[blockStyles.content, quick.length > 0 && { paddingBottom: 110 }]}
      refreshControl={
        <RefreshControl
          refreshing={busy}
          onRefresh={sync}
          colors={[colors.greenPrimary]}
          tintColor={colors.greenPrimary}
        />
      }
    >
      <SyncBanner
        online={online}
        pending={pending}
        busy={busy}
        onPress={() => navigation.navigate('Outbox')}
      />
      {!online && !!offlineNote && (
        <Banner icon="lock" tone="info" text={offlineNote} />
      )}
      {!!error && <Banner icon="alert" tone="danger" text={error} />}

      <Greeting name={username} subtitle={subtitle} />
      <FirstUseCard roleKey={roleKey} title={tips.title} tips={tips.tips} />
      <KpiGrid items={kpis} />
      <ActionGrid actions={actions} />
      {children}
    </ScrollView>
    {quick.length > 0 && (
      <View style={styles.quickBar} accessibilityRole="toolbar">
        {quick.map((q) => (
          <Pressable
            key={q.tab}
            style={({ pressed }) => [styles.quickBtn, pressed && { opacity: 0.85 }]}
            onPress={() => navigateRoleTarget(navigation, { kind: 'tab', name: q.tab })}
            accessibilityRole="button"
            accessibilityLabel={`Ajouter : ${q.label}`}
          >
            <Icon name={q.icon} size={big ? 26 : 18} color="#fff" />
            <Text style={[styles.quickText, { fontSize: fs(14, big) }]}>{q.label}</Text>
          </Pressable>
        ))}
      </View>
    )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  quickBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    gap: 8,
    padding: 6,
    borderRadius: 20,
    backgroundColor: colors.greenDeep,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  quickBtn: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: colors.greenPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  quickText: { color: '#fff', fontWeight: '800' },
});
