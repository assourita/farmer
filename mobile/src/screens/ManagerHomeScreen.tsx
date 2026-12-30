import React, { useCallback, useState } from 'react';
import { fetchDashboard, fetchEggKpi, fetchInvoices, fetchMilkKpi } from '../api';
import { isoDay } from '../form';
import { litersText } from '../labels';
import {
  formatFcfa,
  ListCard,
  ListRow,
  SectionHead,
  shortFcfa,
} from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { navigateRoleTarget, TabKey } from '../nav/roleNav';
import {
  CachedPurchaseRequest,
  getCachedInventoryItems,
  getCachedPurchaseRequests,
  isLowStock,
} from '../sync';
import { loadOpenTasks } from '../taskRows';

/** Factures fournisseur à payer, pas encore autorisées par le gérant. */
function awaitsAuthorization(i: any) {
  return (
    i.status !== 'PAID' &&
    i.status !== 'CANCELLED' &&
    Number(i.balance_due_xof || 0) > 0 &&
    !i.payment_authorized_at
  );
}

export function ManagerHomeScreen({ navigation }: any) {
  const [requests, setRequests] = useState<CachedPurchaseRequest[]>([]);
  const [lowStock, setLowStock] = useState(0);
  const [openTasks, setOpenTasks] = useState(0);
  const [lateTasks, setLateTasks] = useState(0);
  const [toAuthorize, setToAuthorize] = useState<any[]>([]);
  const [treasury, setTreasury] = useState('—');
  const [milk, setMilk] = useState<string | null>(null);
  const [trays, setTrays] = useState<number | null>(null);

  const load = useCallback(async (online: boolean) => {
    // Les besoins saisis hors ligne arrivent en brouillon : le gérant les voit aussi.
    setRequests(
      (await getCachedPurchaseRequests()).filter((r) =>
        ['PENDING_APPROVAL', 'DRAFT'].includes(r.status)
      )
    );
    setLowStock((await getCachedInventoryItems()).filter(isLowStock).length);
    const tasks = await loadOpenTasks();
    setOpenTasks(tasks.length);
    setLateTasks(tasks.filter((t) => t.status === 'OVERDUE').length);
    if (!online) return;
    const today = isoDay();
    const [supplier, dash, milkDay, eggDay] = await Promise.all([
      fetchInvoices('SUPPLIER').catch(() => []),
      fetchDashboard().catch(() => null),
      fetchMilkKpi(today, today).catch(() => null),
      fetchEggKpi(today, today).catch(() => null),
    ]);
    setToAuthorize(supplier.filter(awaitsAuthorization));
    setMilk(milkDay ? litersText(milkDay.liters) : null);
    setTrays(eggDay ? Math.round(eggDay.eggs_net / (eggDay.eggs_per_tray || 30)) : null);
    if (dash?.finance) setTreasury(shortFcfa(dash.finance.treasury_total_xof));
  }, []);

  const go = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });
  const total = requests.reduce(
    (sum, r) => sum + Number(r.total_estimated_xof || 0),
    0
  );

  return (
    <RoleHome
      roleKey="manager"
      subtitle="Alertes, approbations et terrain"
      load={load}
      offlineNote="Les approbations se font uniquement en ligne."
      kpis={[
        {
          label: 'Œufs aujourd’hui',
          value: trays ?? '—',
          hint: 'plateaux',
          onPress: go('Eggs'),
        },
        {
          label: 'Lait aujourd’hui',
          value: milk != null ? `${milk} L` : '—',
          hint: 'trait',
          onPress: go('Milk'),
        },
        {
          label: 'À approuver',
          value: requests.length,
          hint: total > 0 ? `${formatFcfa(total)} FCFA` : 'rien en attente',
          hintTone: total > 0 ? 'danger' : 'neutral',
          onPress: go('Approve'),
        },
        {
          label: 'Stocks bas',
          value: lowStock,
          hint: lowStock > 0 ? 'à réapprovisionner' : 'rien à signaler',
          hintTone: lowStock > 0 ? 'danger' : 'neutral',
          onPress: go('Stocks'),
        },
        {
          label: 'Tâches',
          value: openTasks,
          hint: lateTasks > 0 ? `${lateTasks} en retard` : 'ouvertes',
          hintTone: lateTasks > 0 ? 'danger' : 'neutral',
          onPress: go('Tasks'),
        },
        {
          label: 'Trésorerie',
          value: treasury,
          hint: 'FCFA',
          onPress: go('Treasury'),
        },
      ]}
      actions={[
        { label: 'Approbations', icon: 'check', onPress: go('Approve') },
        {
          label: 'Autoriser paiement',
          hint: toAuthorize.length > 0 ? `${toAuthorize.length} en attente` : undefined,
          icon: 'shield',
          onPress: () => navigation.navigate('Main', { screen: 'Approve', params: { mode: 'ff' } }),
        },
        {
          label: 'Assigner tâche',
          icon: 'list',
          onPress: () => navigation.navigate('TaskForm'),
        },
        {
          label: 'Rapport',
          icon: 'chart',
          onPress: () =>
            navigateRoleTarget(navigation, {
              kind: 'stack',
              name: 'ManagerOwnerReport',
            }),
        },
      ]}
    >
      <ListCard>
        <ListRow
          icon="alert"
          tone="danger"
          title="Voir les alertes"
          subtitle="Santé, stocks, tâches et factures"
          onPress={() => navigation.navigate('Alerts')}
        />
      </ListCard>
      <SectionHead
        title="File d’approbation"
        action="Tout voir"
        onAction={go('Approve')}
      />
      <ListCard empty="Aucune demande en attente.">
        {requests.slice(0, 4).map((r) => (
          <ListRow
            key={r.id}
            icon="cart"
            tone="warn"
            title={`${r.number} · ${r.summary}`}
            subtitle={`${r.requested_by || 'Demandeur inconnu'} · ${formatFcfa(r.total_estimated_xof)} FCFA`}
            pill={r.status === 'DRAFT' ? 'Brouillon' : 'Attente'}
            pillTone={r.status === 'DRAFT' ? 'neutral' : 'warn'}
            onPress={() => navigation.navigate('ApprovalDetail', { request: r })}
          />
        ))}
      </ListCard>
    </RoleHome>
  );
}
