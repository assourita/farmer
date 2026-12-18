import React, { useCallback, useState } from 'react';
import { fetchDashboard, fetchPurchaseOrders } from '../api';
import { ListCard, ListRow, SectionHead, shortFcfa } from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { navigateRoleTarget, TabKey } from '../nav/roleNav';
import {
  CachedInventoryItem,
  getCachedInventoryItems,
  isLowStock,
} from '../sync';

const CLOSED_ORDERS = ['RECEIVED', 'CANCELLED', 'DRAFT'];

export function StoreHomeScreen({ navigation }: any) {
  const [items, setItems] = useState<CachedInventoryItem[]>([]);
  const [expected, setExpected] = useState<number | string>('—');
  const [value, setValue] = useState('—');

  const load = useCallback(async (online: boolean) => {
    setItems(await getCachedInventoryItems());
    if (!online) return;
    const [orders, dash] = await Promise.all([
      fetchPurchaseOrders().catch(() => null),
      fetchDashboard().catch(() => null),
    ]);
    if (orders) {
      setExpected(
        orders.filter((o: any) => !CLOSED_ORDERS.includes(o.status)).length
      );
    }
    if (dash?.inventory) {
      setValue(shortFcfa(dash.inventory.estimated_stock_value_xof));
    }
  }, []);

  const tab = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });
  const stack = (name: string) => () =>
    navigateRoleTarget(navigation, { kind: 'stack', name });
  const low = items.filter(isLowStock);

  return (
    <RoleHome
      roleKey="store"
      subtitle="Stocks bas, réceptions et sorties"
      load={load}
      kpis={[
        { label: 'Articles', value: items.length, onPress: tab('Stocks') },
        {
          label: 'Sous le seuil',
          value: low.length,
          hint: low.length > 0 ? 'à réapprovisionner' : 'rien à signaler',
          hintTone: low.length > 0 ? 'danger' : 'neutral',
          onPress: tab('Stocks'),
        },
        {
          label: 'Réceptions',
          value: expected,
          hint: 'attendues',
          onPress: stack('Purchasing'),
        },
        { label: 'Valeur du stock', value, hint: 'FCFA' },
      ]}
      actions={[
        { label: 'Réception', icon: 'plus', onPress: tab('Receive') },
        { label: 'Sortie', icon: 'box', onPress: tab('Issue') },
        { label: 'Inventaire', icon: 'list', onPress: stack('InventoryCount') },
        { label: 'Réappro', icon: 'cart', onPress: stack('PurchaseDraft') },
      ]}
    >
      <SectionHead title="Stocks bas" action="Tout voir" onAction={tab('Stocks')} />
      <ListCard empty="Aucun article sous le seuil.">
        {low.slice(0, 5).map((i) => {
          const out = Number(i.quantity_on_hand) <= 0;
          return (
            <ListRow
              key={i.id}
              icon="box"
              tone={out ? 'danger' : 'warn'}
              title={i.name}
              subtitle={`${Number(i.quantity_on_hand)} ${i.unit} · seuil ${Number(i.alert_threshold)}`}
              pill={out ? 'Rupture' : 'Bas'}
              onPress={() => navigation.navigate('StockItem', { item: i })}
            />
          );
        })}
      </ListCard>
    </RoleHome>
  );
}
