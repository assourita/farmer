import React, { useCallback, useState } from 'react';
import { fetchOwnerConsolidation, fetchOwnerReports } from '../api';
import { ListCard, ListRow, SectionHead, shortFcfa } from '../blocks';
import { RoleHome } from '../components/RoleHome';
import { navigateRoleTarget, TabKey } from '../nav/roleNav';

type Consolidation = Awaited<ReturnType<typeof fetchOwnerConsolidation>>;

/** « 2026-12-17 » devient « 17/12 ». */
function dayMonth(iso?: string) {
  const [, month, day] = (iso || '').slice(0, 10).split('-');
  return day ? `${day}/${month}` : '—';
}

export function OwnerHomeScreen({ navigation }: any) {
  const [data, setData] = useState<Consolidation | null>(null);
  const [reports, setReports] = useState<any[]>([]);

  const load = useCallback(async (online: boolean) => {
    if (!online) return;
    const [consolidation, list] = await Promise.all([
      fetchOwnerConsolidation(),
      fetchOwnerReports().catch(() => []),
    ]);
    setData(consolidation);
    setReports(list.filter((r: any) => r.status !== 'DRAFT'));
  }, []);

  const tab = (name: TabKey) => () =>
    navigateRoleTarget(navigation, { kind: 'tab', name });
  const totals = data?.totals;
  const sick = totals?.animals_sick ?? 0;

  return (
    <RoleHome
      roleKey="owner"
      subtitle="Supervision de vos fermes"
      load={load}
      offlineNote="Les chiffres se mettent à jour avec le réseau."
      kpis={[
        {
          label: 'Trésorerie',
          value: totals ? shortFcfa(totals.treasury_xof) : '—',
          hint: 'FCFA',
          onPress: tab('Treasury'),
        },
        {
          label: 'Animaux',
          value: totals?.animals_total ?? '—',
          hint: sick > 0 ? `${sick} malade${sick > 1 ? 's' : ''}` : 'aucun malade',
          hintTone: sick > 0 ? 'danger' : 'neutral',
        },
        {
          label: 'Créances',
          value: totals ? shortFcfa(totals.receivable_xof) : '—',
          hint: 'FCFA',
        },
        {
          label: 'Dettes',
          value: totals ? shortFcfa(totals.payable_xof) : '—',
          hint: 'FCFA',
        },
      ]}
      actions={[
        { label: 'Résultats', icon: 'chart', onPress: tab('Results') },
        { label: 'Rapports', icon: 'file', onPress: tab('OwnerReports') },
        { label: 'Trésorerie', icon: 'wallet', onPress: tab('Treasury') },
        { label: 'Changer de site', icon: 'home', onPress: tab('Farms') },
      ]}
    >
      <SectionHead
        title="Rapports du gérant"
        action="Tout voir"
        onAction={tab('OwnerReports')}
      />
      <ListCard empty="Aucun rapport reçu pour le moment.">
        {reports.slice(0, 3).map((r) => (
          <ListRow
            key={r.id}
            icon="file"
            tone="info"
            title={r.title}
            subtitle={`Du ${dayMonth(r.period_start)} au ${dayMonth(r.period_end)}`}
            onPress={tab('OwnerReports')}
          />
        ))}
      </ListCard>
      <SectionHead title="Sites" action="Tout voir" onAction={tab('Farms')} />
      <ListCard empty="Aucun site rattaché à votre compte.">
        {(data?.farms || []).slice(0, 4).map((f) => (
          <ListRow
            key={f.farm_id}
            icon="home"
            title={f.farm_name}
            subtitle={`${f.animals_total} animaux · ${shortFcfa(f.treasury_xof)} FCFA`}
            pill={f.is_default ? 'Actif' : undefined}
            onPress={tab('Farms')}
          />
        ))}
      </ListCard>
    </RoleHome>
  );
}
