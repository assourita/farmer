import React, { useCallback, useState } from 'react';
import { fetchDashboard, fetchSalesOrders, fetchSalesQuotes } from '../api';
import {
  formatFcfa,
  ListCard,
  ListRow,
  SectionHead,
  shortFcfa,
  Tone,
} from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { navigateRoleTarget, TabKey } from '../nav/roleNav';

const ORDER_STATUS: Record<string, { label: string; tone: Tone }> = {
  DRAFT: { label: 'Brouillon', tone: 'neutral' },
  CONFIRMED: { label: 'À livrer', tone: 'warn' },
  PARTIALLY_DELIVERED: { label: 'Partielle', tone: 'info' },
  DELIVERED: { label: 'Livrée', tone: 'ok' },
  CANCELLED: { label: 'Annulée', tone: 'danger' },
};

export function SalesHomeScreen({ navigation }: any) {
  const [orders, setOrders] = useState<any[]>([]);
  const [quotes, setQuotes] = useState(0);
  const [sales, setSales] = useState('—');
  const [receivable, setReceivable] = useState('—');

  const load = useCallback(async (online: boolean) => {
    if (!online) return;
    const [orderList, quoteList, dash] = await Promise.all([
      fetchSalesOrders(),
      fetchSalesQuotes().catch(() => []),
      fetchDashboard().catch(() => null),
    ]);
    setOrders(orderList);
    setQuotes(
      quoteList.filter(
        (q: any) => !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status)
      ).length
    );
    if (dash?.commercial) {
      setSales(shortFcfa(dash.commercial.sales_total_xof));
      setReceivable(shortFcfa(dash.commercial.customer_receivable_xof));
    }
  }, []);

  const tab = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });
  const toDeliver = orders.filter((o) =>
    ['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(o.status)
  ).length;

  return (
    <RoleHome
      roleKey="sales"
      subtitle="Clients, commandes et factures"
      load={load}
      offlineNote="Il faut du réseau pour valider une vente."
      kpis={[
        { label: 'Ventes', value: sales, hint: 'FCFA au total' },
        {
          label: 'Devis ouverts',
          value: quotes,
          hint: 'à convertir',
          onPress: tab('Sales'),
        },
        {
          label: 'À livrer',
          value: toDeliver,
          hint: 'commandes',
          onPress: tab('Sales'),
        },
        {
          label: 'Créances',
          value: receivable,
          hint: 'FCFA',
          onPress: tab('Invoices'),
        },
      ]}
      actions={[
        {
          label: 'Nouvelle vente',
          icon: 'plus',
          onPress: () => navigation.navigate('QuoteForm'),
        },
        { label: 'Factures', icon: 'file', onPress: tab('Invoices') },
        { label: 'Clients', icon: 'users', onPress: tab('Customers') },
        { label: 'Stock disponible', icon: 'box', onPress: tab('Stocks') },
      ]}
    >
      <SectionHead
        title="Dernières commandes"
        action="Tout voir"
        onAction={tab('Sales')}
      />
      <ListCard empty="Aucune commande. Commencez par un devis.">
        {orders.slice(0, 5).map((o) => {
          const s = ORDER_STATUS[o.status] || ORDER_STATUS.DRAFT;
          return (
            <ListRow
              key={o.id}
              icon="cart"
              tone={s.tone}
              title={`${o.number} · ${o.customer_name || 'Client'}`}
              subtitle={`${formatFcfa(o.total_xof)} FCFA`}
              pill={s.label}
              onPress={tab('Sales')}
            />
          );
        })}
      </ListCard>
    </RoleHome>
  );
}
