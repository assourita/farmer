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
  SyncBanner,
} from '../blocks';
import { FirstUseCard, HOME_FIRST_TIPS } from '../homeUx';
import { useShell } from '../shell/ShellContext';
import { pendingCount, runFullSync } from '../sync';
import { colors } from '../theme';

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
  const { refreshShell, username } = useShell();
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
  );
}
