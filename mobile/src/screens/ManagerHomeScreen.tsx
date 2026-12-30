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
import { fetchMissions, fetchReports, fetchSpending } from '../operations';
import {
  CachedPurchaseRequest,
  getCachedInventoryItems,
  getCachedPurchaseRequests,
  isLowStock,
} from '../sync';
import { loadOpenTasks } from '../taskRows';

/** Factures fournisseur à payer, pas encore autorisées par le propriétaire. */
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
  const [spending, setSpending] = useState<any[]>([]);
  const [toCheck, setToCheck] = useState({ reports: 0, missions: 0 });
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
    const [supplier, dash, milkDay, eggDay, sp, reports, missions] = await Promise.all([
      fetchInvoices('SUPPLIER').catch(() => []),
      fetchDashboard().catch(() => null),
      fetchMilkKpi(today, today).catch(() => null),
      fetchEggKpi(today, today).catch(() => null),
      fetchSpending().catch(() => []),
      fetchReports('?status=TO_CHECK').catch(() => []),
      fetchMissions().catch(() => []),
    ]);
    setSpending(sp.filter((s) => s.status === 'PENDING'));
    setToCheck({
      reports: reports.length,
      missions: missions.filter((m) => m.status === 'DELIVERED').length,
    });
    setToAuthorize(supplier.filter(awaitsAuthorization));
    setMilk(milkDay ? litersText(milkDay.liters) : null);
    setTrays(eggDay ? Math.round(eggDay.eggs_net / (eggDay.eggs_per_tray || 30)) : null);
    if (dash?.finance) setTreasury(shortFcfa(dash.finance.treasury_total_xof));
  }, []);

  const go = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });
  // Ce que le propriétaire n’a pas encore accordé.
  const waiting = requests.length + spending.length + toAuthorize.length;
  const total =
    requests.reduce((s, r) => s + Number(r.total_estimated_xof || 0), 0) +
    spending.reduce((s, r) => s + Number(r.amount_xof || 0), 0) +
    toAuthorize.reduce((s, i) => s + Number(i.balance_due_xof || 0), 0);

  return (
    <RoleHome
      roleKey="manager"
      subtitle="Ce qui demande votre attention"
      load={load}
      offlineNote="Œufs, lait et rapports se saisissent aussi sans réseau."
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
          label: 'Attente du propriétaire',
          value: waiting,
          hint: total > 0 ? `${formatFcfa(total)} FCFA` : 'rien en attente',
          hintTone: 'neutral',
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
        {
          label: 'Journal',
          hint: toCheck.reports ? `${toCheck.reports} à vérifier` : undefined,
          icon: 'file',
          onPress: go('Journal'),
        },
        {
          label: 'Livraisons',
          hint: toCheck.missions ? `${toCheck.missions} à vérifier` : undefined,
          icon: 'truck',
          onPress: go('Deliveries'),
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
        title="Demandes d’achat"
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
