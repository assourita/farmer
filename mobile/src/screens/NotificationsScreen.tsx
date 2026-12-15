import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  Pressable,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  fetchInAppNotifications,
  markNotificationsRead,
  syncInAppNotifications,
} from '../api';
import { presentLocalNotification, setupPushNotifications } from '../push';
import { pendingCount } from '../sync';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  Card,
  PrimaryButton,
  SectionLabel,
} from '../ui';
import { useShell } from '../shell/ShellContext';

export function NotificationsScreen() {
  const { refreshShell, roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setPending(await pendingCount());
    await refreshShell();
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setRows([]);
      return;
    }
    try {
      await syncInAppNotifications().catch(() => null);
      const data = await fetchInAppNotifications();
      setRows(data.results);
      setUnread(data.unread_count);
    } catch {
      setRows([]);
    }
  }, [refreshShell]);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const markAll = async () => {
    if (!online) return;
    setBusy(true);
    try {
      await markNotificationsRead();
      await refresh();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Impossible de marquer lu');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>

{pending > 0 && (
        <Card>
          <View style={styles.row}>
            <View style={styles.meta}>
              <Text style={styles.cardTitle}>File hors ligne</Text>
              <Text style={styles.cardSub}>
                {pending} opération(s) à synchroniser
              </Text>
            </View>
            <Badge label={`${pending}`} tone="warn" />
          </View>
        </Card>
      )}

      <PrimaryButton
        label="Activer les push"
        onPress={async () => {
          setBusy(true);
          try {
            const token = await setupPushNotifications();
            Alert.alert(
              token ? 'Push activé' : 'Push indisponible',
              token
                ? 'Jeton enregistré. Les alertes Expo arriveront si le projet EAS est configuré.'
                : 'Permission refusée, simulateur, ou projectId EAS manquant.'
            );
          } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Activation push échouée');
          } finally {
            setBusy(false);
          }
        }}
        disabled={busy}
        busy={busy}
      />

      {online && unread > 0 && (
        <>
          <View style={{ height: 10 }} />
          <PrimaryButton
            label={busy ? '…' : 'Tout marquer lu'}
            onPress={async () => {
              await markAll();
              await presentLocalNotification(
                'Notifications',
                'Toutes les alertes ont été marquées lues.'
              ).catch(() => null);
            }}
            busy={busy}
          />
        </>
      )}

      <SectionLabel label="Alertes" />
      {rows.length === 0 ? (
        <Card>
          <Text style={styles.cardTitle}>Rien de nouveau</Text>
          <Text style={styles.cardSub}>
            Les rappels santé, tâches et support apparaîtront ici.
          </Text>
        </Card>
      ) : (
        rows.map((n) => (
          <Pressable
            key={n.id}
            onPress={async () => {
              if (!n.read_at && online) {
                try {
                  await markNotificationsRead(n.id);
                  await refresh();
                } catch {
                  /* ignore */
                }
              }
            }}
          >
            <Card>
              <View style={styles.row}>
                <View style={styles.meta}>
                  <Text style={styles.cardTitle}>{n.title}</Text>
                  <Text style={styles.cardSub}>{n.body}</Text>
                  <Text style={styles.kind}>
                    {n.kind || 'INFO'} ·{' '}
                    {n.created_at
                      ? String(n.created_at).slice(0, 16).replace('T', ' ')
                      : ''}
                  </Text>
                </View>
                {!n.read_at && <Badge label="Nouveau" tone="warn" />}
              </View>
            </Card>
          </Pressable>
        ))
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meta: { flex: 1 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardSub: { color: colors.muted, marginTop: 4 },
  kind: { color: colors.muted, marginTop: 6, fontSize: 11 },
});
