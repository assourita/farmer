import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  StyleSheet,
  Alert,
  FlatList,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { FormScroll } from '../keyboard';
import { fetchPurchaseOrders, receivePurchaseOrder } from '../api';
import {
  CachedInventoryItem,
  enqueueOperation,
  getCachedInventoryItems,
} from '../sync';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type Mode = 'orders' | 'manual';

function remainingLines(order: any) {
  return (order.items || []).filter(
    (i: any) => Number(i.quantity_ordered || 0) > Number(i.quantity_received || 0)
  ).length;
}

export function StockReceiveScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'STOREKEEPER');
  const [mode, setMode] = useState<Mode>('orders');
  const [items, setItems] = useState<CachedInventoryItem[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const list = await getCachedInventoryItems();
    setItems(list);
    setItemId((prev) => prev || (list[0]?.id ?? ''));

    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setOrders([]);
      return;
    }
    try {
      const all = await fetchPurchaseOrders();
      setOrders(
        all.filter((o: any) =>
          ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(o.status)
        )
      );
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Commandes indisponibles');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const receiveOrder = (order: any) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Réception commande impossible hors ligne.');
      return;
    }
    Alert.alert(
      'Réceptionner',
      `${order.number} — réceptionner le reste (${remainingLines(order)} ligne(s)) ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'OK',
          onPress: async () => {
            setBusy(true);
            try {
              const receipt = await receivePurchaseOrder(order.id, {
                auto_validate: true,
              });
              await refresh();
              Alert.alert(
                'Réception OK',
                `${receipt.number || 'BR'} — stock mis à jour`
              );
            } catch (e: any) {
              Alert.alert('Erreur', e?.message || 'Réception échouée');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const saveManual = async () => {
    if (!itemId || !quantity.trim()) {
      Alert.alert('Champs requis', 'Article et quantité sont obligatoires.');
      return;
    }
    const qty = Number(quantity.replace(',', '.'));
    if (!qty || qty <= 0) {
      Alert.alert('Quantité', 'Indiquez une quantité positive.');
      return;
    }
    setBusy(true);
    try {
      await enqueueOperation('CREATE_STOCK_MOVEMENT', {
        item: itemId,
        movement_type: 'IN',
        quantity: String(qty),
        reference: reference.trim(),
        notes: notes.trim(),
        moved_at: new Date().toISOString(),
      });
      Alert.alert('En file', 'Réception en attente de synchronisation.');
      setQuantity('');
      setReference('');
      setNotes('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>

<View style={styles.seg}>
        <Pressable
          style={[styles.segBtn, mode === 'orders' && styles.segOn]}
          onPress={() => setMode('orders')}
        >
          <Text style={[styles.segText, mode === 'orders' && styles.segTextOn]}>
            Commandes
          </Text>
        </Pressable>
        <Pressable
          style={[styles.segBtn, mode === 'manual' && styles.segOn]}
          onPress={() => setMode('manual')}
        >
          <Text style={[styles.segText, mode === 'manual' && styles.segTextOn]}>
            Hors ligne
          </Text>
        </Pressable>
      </View>

      {mode === 'orders' ? (
        <FlatList
          data={orders}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {online
                ? 'Aucune commande à réceptionner (CONFIRMÉE / partielle).'
                : 'Hors ligne — passez en mode manuel ou reconnectez-vous.'}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              style={styles.card}
              onPress={() => receiveOrder(item)}
              disabled={busy}
            >
              <View style={styles.row}>
                <Text style={styles.title}>{item.number}</Text>
                <Badge
                  label={item.status}
                  tone={
                    item.status === 'PARTIALLY_RECEIVED' ? 'warn' : 'ok'
                  }
                />
              </View>
              <Text style={styles.sub}>
                {item.total_xof} FCFA · reste {remainingLines(item)} ligne(s)
              </Text>
              <Text style={styles.cta}>Toucher pour réceptionner →</Text>
            </Pressable>
          )}
        />
      ) : (
        <FormScroll>
          <View style={styles.panel}>
            <Text style={styles.label}>Article *</Text>
            {items.length === 0 ? (
              <Text style={styles.empty}>
                Aucun article en cache — synchronisez.
              </Text>
            ) : (
              items.map((i) => (
                <Pressable
                  key={i.id}
                  style={[styles.chip, itemId === i.id && styles.chipOn]}
                  onPress={() => setItemId(i.id)}
                >
                  <Text style={styles.chipText}>
                    {i.code} — {i.name} ({i.quantity_on_hand} {i.unit})
                  </Text>
                </Pressable>
              ))
            )}

            <Text style={styles.label}>Quantité *</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              value={quantity}
              onChangeText={setQuantity}
              placeholder="ex. 50"
              placeholderTextColor={colors.muted}
            />

            <Text style={styles.label}>Référence</Text>
            <TextInput
              style={styles.input}
              value={reference}
              onChangeText={setReference}
              placeholder="N° BL / commande…"
              placeholderTextColor={colors.muted}
            />

            <Text style={styles.label}>Notes</Text>
            <TextInput
              style={styles.input}
              value={notes}
              onChangeText={setNotes}
              placeholderTextColor={colors.muted}
            />
          </View>

          <PrimaryButton
            label="Enregistrer hors ligne"
            onPress={saveManual}
            busy={busy}
            disabled={!items.length}
          />
        </FormScroll>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  pageTitle: { fontSize: 22, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 12, marginTop: 2 },
  seg: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  segBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: colors.surface,
  },
  segOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
  },
  segText: { fontWeight: '700', color: colors.muted },
  segTextOn: { color: colors.greenDeep },
  empty: { textAlign: 'center', marginTop: 24, color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.lineSoft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4 },
  cta: {
    color: colors.greenDeep,
    fontWeight: '700',
    marginTop: 8,
    fontSize: 12,
  },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 14,
  },
  label: {
    fontWeight: '700',
    color: colors.ink,
    marginTop: 10,
    marginBottom: 6,
    fontSize: 13,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.greenMist,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 6,
  },
  chipOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
  },
  chipText: { color: colors.ink, fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 10,
    backgroundColor: colors.greenMist,
    marginBottom: 4,
    color: colors.ink,
  },
});
