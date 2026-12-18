import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchPurchaseOrders, receivePurchaseOrder } from '../api';
import {
  Banner,
  formatFcfa,
  ListCard,
  ListRow,
  Segmented,
} from '../blocks';
import { confirmQueued, FormPage, SelectField, Stepper, TextBox } from '../form';
import {
  CachedInventoryItem,
  enqueueOperation,
  getCachedInventoryItems,
} from '../sync';
import { PrimaryButton } from '../ui';

type Mode = 'orders' | 'manual';

function remainingLines(order: any) {
  return (order.items || []).filter(
    (i: any) => Number(i.quantity_ordered || 0) > Number(i.quantity_received || 0)
  ).length;
}

export function StockReceiveScreen() {
  const [mode, setMode] = useState<Mode>('orders');
  const [items, setItems] = useState<CachedInventoryItem[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState('');
  const [itemId, setItemId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    setItems(await getCachedInventoryItems());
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
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Commandes indisponibles');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const receiveOrder = (order: any) => {
    const lines = remainingLines(order);
    Alert.alert(
      'Tout réceptionner ?',
      `${order.number} : ${lines} article${lines > 1 ? 's' : ''} restant${lines > 1 ? 's' : ''}. Le stock sera mis à jour.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Réceptionner',
          onPress: async () => {
            setBusy(true);
            try {
              const receipt = await receivePurchaseOrder(order.id, {
                auto_validate: true,
              });
              await refresh();
              Alert.alert(
                'Réception validée',
                `${receipt.number || 'Bon de réception'} : stock mis à jour.`
              );
            } catch (e: any) {
              Alert.alert('Réception refusée', e?.message || 'Réessayez.');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const saveManual = async () => {
    const qty = Number(quantity.replace(',', '.'));
    if (!itemId || !qty || qty <= 0) {
      Alert.alert('Champs manquants', 'L’article et la quantité sont obligatoires.');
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
      setQuantity('1');
      setReference('');
      setNotes('');
      await confirmQueued('Réception enregistrée');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        mode === 'manual' ? (
          <PrimaryButton
            label="Enregistrer la réception"
            onPress={saveManual}
            busy={busy}
            disabled={!items.length}
          />
        ) : null
      }
    >
      <Segmented
        options={[
          { key: 'orders', label: 'Commandes' },
          { key: 'manual', label: 'Sans commande' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'orders' ? (
        <>
          {!online && (
            <Banner
              icon="wifiOff"
              tone="warn"
              text="Les commandes demandent du réseau. Utilisez « Sans commande »."
            />
          )}
          {!!error && <Banner icon="alert" tone="danger" text={error} />}
          <ListCard empty="Aucune commande à réceptionner.">
            {orders.map((o) => {
              const partial = o.status === 'PARTIALLY_RECEIVED';
              return (
                <ListRow
                  key={o.id}
                  icon="truck"
                  tone={partial ? 'warn' : 'info'}
                  title={`${o.number}${o.supplier_name ? ` · ${o.supplier_name}` : ''}`}
                  subtitle={`${remainingLines(o)} article(s) à recevoir · ${formatFcfa(o.total_xof)} FCFA`}
                  pill={partial ? 'Partielle' : 'Attendue'}
                  onPress={busy ? undefined : () => receiveOrder(o)}
                />
              );
            })}
          </ListCard>
        </>
      ) : (
        <>
          <SelectField
            label="Article"
            value={itemId}
            onChange={setItemId}
            options={items.map((i) => ({
              key: i.id,
              label: `${i.name} · ${Number(i.quantity_on_hand)} ${i.unit}`,
              hint: i.code,
            }))}
          />
          <Stepper
            label="Quantité reçue"
            value={quantity}
            onChange={setQuantity}
            unit={items.find((i) => i.id === itemId)?.unit}
          />
          <TextBox
            label="Bon de livraison"
            value={reference}
            onChangeText={setReference}
          />
          <TextBox label="Remarque" value={notes} onChangeText={setNotes} />
        </>
      )}
    </FormPage>
  );
}
