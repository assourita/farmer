import React, { useCallback, useState } from 'react';
import { RefreshControl, ScrollView } from 'react-native';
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
  QuickRow,
  SyncBanner,
} from '../blocks';
import { FirstUseCard, HOME_FIRST_TIPS } from '../homeUx';
import { useShell } from '../shell/ShellContext';
import { pendingCount, runFullSync } from '../sync';
import { colors } from '../theme';
import { navigateRoleTarget, RoleNav, TabKey } from '../nav/roleNav';
import { Reveal } from '../motion';
import type { IconName } from './Icon';

/** Saisies rapides du gérant : œufs, traite, vente. */
const QUICK: { tab: TabKey; label: string; icon: IconName; params?: object }[] = [
  { tab: 'Eggs', label: 'Œufs', icon: 'egg', params: { collect: true } },
  { tab: 'Milk', label: 'Traite', icon: 'milk' },
  { tab: 'Sales', label: 'Vente', icon: 'cart' },
];

const blockGap = { gap: 14 };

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
    <ScrollView
      contentContainerStyle={blockStyles.content}
      refreshControl={
        <RefreshControl
          refreshing={busy}
          onRefresh={sync}
          colors={[colors.accent]}
          tintColor={colors.accent}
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

      <Reveal>
        <Greeting name={username} subtitle={subtitle}>
          {quick.length > 0 && (
            <QuickRow
              actions={quick.map((q) => ({
                label: q.label,
                icon: q.icon,
                onPress: () => navigateRoleTarget(navigation, { kind: 'tab', name: q.tab, params: q.params }),
              }))}
            />
          )}
        </Greeting>
      </Reveal>
      <FirstUseCard roleKey={roleKey} title={tips.title} tips={tips.tips} />
      <Reveal order={1}>
        <KpiGrid items={kpis} />
      </Reveal>
      <Reveal order={2}>
        <ActionGrid actions={actions} />
      </Reveal>
      <Reveal order={3} style={blockGap}>
        {children}
      </Reveal>
    </ScrollView>
  );
}
