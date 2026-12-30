import React, { useCallback, useState } from 'react';
import {
  fetchBreedingKpis,
  fetchMilkKpi,
  fetchOwnerConsolidation,
  fetchOwnerReports,
  fetchPlanSummary,
} from '../api';
import { BarList, ListCard, ListRow, SectionHead, shortFcfa, Tone } from '../blocks';
import { isoDay } from '../form';
import { litersText } from '../labels';
import { RoleHome } from '../components/RoleHome';
import { navigateRoleTarget, TabKey } from '../nav/roleNav';
import { colors } from '../theme';

type Consolidation = Awaited<ReturnType<typeof fetchOwnerConsolidation>>;
type Kpis = Awaited<ReturnType<typeof fetchBreedingKpis>>;
type Plan = Awaited<ReturnType<typeof fetchPlanSummary>>;

/** « 2026-12-17 » devient « 17/12 ». */
function dayMonth(iso?: string) {
  const [, month, day] = (iso || '').slice(0, 10).split('-');
  return day ? `${day}/${month}` : '—';
}

const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '—' : `${String(v).replace('.', ',')} %`;

/**
 * Tableau de bord du propriétaire en une page : l'argent, la production,
 * les alertes, puis les rapports du gérant et les sites.
 */
export function OwnerHomeScreen({ navigation }: any) {
  const [data, setData] = useState<Consolidation | null>(null);
  const [kpis, setKpis] = useState<Kpis>(null);
  const [plan, setPlan] = useState<Plan>(null);
  const [milk, setMilk] = useState<Awaited<ReturnType<typeof fetchMilkKpi>>>(null);
  const [reports, setReports] = useState<any[]>([]);

  const load = useCallback(async (online: boolean) => {
    if (!online) return;
    const [consolidation, list, k, p, m] = await Promise.all([
      fetchOwnerConsolidation(),
      fetchOwnerReports().catch(() => []),
      fetchBreedingKpis().catch(() => null),
      fetchPlanSummary().catch(() => null),
      fetchMilkKpi(isoDay(-29), isoDay()).catch(() => null),
    ]);
    setData(consolidation);
    setReports(list.filter((r: any) => r.status !== 'DRAFT'));
    setKpis(k);
    setPlan(p);
    setMilk(m);
  }, []);

  const tab = (name: TabKey) => () => navigateRoleTarget(navigation, { kind: 'tab', name });
  const totals = data?.totals;
  const sick = totals?.animals_sick ?? 0;
  const farms = data?.farms || [];
  const sum = (key: 'month_in_xof' | 'month_out_xof' | 'month_result_xof') =>
    farms.reduce((s, f) => s + Number(f[key] || 0), 0);
  const monthIn = sum('month_in_xof');
  const monthOut = sum('month_out_xof');
  const result = sum('month_result_xof');

  const alerts: { title: string; subtitle?: string; tone: Tone }[] = [];
  if (plan?.overdue) alerts.push({ title: `${plan.overdue} action(s) du plan d’élevage en retard`, subtitle: 'Vaccins, pesées ou réformes', tone: 'danger' });
  if (sick) alerts.push({ title: `${sick} animal(aux) malade(s)`, subtitle: 'Voir la santé avec le gérant', tone: 'danger' });
  for (const a of kpis?.alerts?.slice(0, 3) || []) {
    alerts.push({ title: a.message, tone: a.level === 'critical' ? 'danger' : 'warn' });
  }
  if (totals?.low_stock_count) alerts.push({ title: `${totals.low_stock_count} article(s) en stock bas`, tone: 'warn' });
  if (totals?.overdue_tasks) alerts.push({ title: `${totals.overdue_tasks} tâche(s) en retard`, tone: 'warn' });
  if (plan?.today) alerts.push({ title: `${plan.today} action(s) prévue(s) aujourd’hui`, tone: 'info' });

  const s = kpis?.summary;

  return (
    <RoleHome
      roleKey="owner"
      subtitle="Votre ferme en un coup d’œil"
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
          label: 'Résultat du mois',
          value: data ? shortFcfa(result) : '—',
          hint: result < 0 ? 'perte' : 'FCFA',
          hintTone: result < 0 ? 'danger' : 'neutral',
          onPress: tab('Results'),
        },
        {
          label: 'Animaux',
          value: totals?.animals_total ?? '—',
          hint: sick > 0 ? `${sick} malade${sick > 1 ? 's' : ''}` : 'aucun malade',
          hintTone: sick > 0 ? 'danger' : 'neutral',
        },
        {
          label: 'Alertes',
          value: alerts.filter((a) => a.tone !== 'info').length,
          hint: alerts.length ? 'à regarder' : 'tout va bien',
          hintTone: alerts.some((a) => a.tone === 'danger') ? 'danger' : 'neutral',
        },
      ]}
      actions={[
        { label: 'Résultats', icon: 'chart', onPress: tab('Results') },
        { label: 'Rapports', icon: 'file', onPress: tab('OwnerReports') },
        { label: 'Trésorerie', icon: 'wallet', onPress: tab('Treasury') },
        { label: 'Changer de site', icon: 'home', onPress: tab('Farms') },
      ]}
    >
      <SectionHead title="Alertes" />
      <ListCard empty="Rien à signaler : bonne journée.">
        {alerts.slice(0, 6).map((a, i) => (
          <ListRow
            key={`${a.title}-${i}`}
            icon={a.tone === 'info' ? 'bell' : 'alert'}
            tone={a.tone}
            title={a.title}
            subtitle={a.subtitle}
          />
        ))}
      </ListCard>

      <SectionHead title="Argent du mois" action="Détail" onAction={tab('Results')} />
      <BarList
        items={[
          { label: 'Encaissé', value: monthIn, text: `${shortFcfa(monthIn)} FCFA`, color: colors.greenPrimary },
          { label: 'Dépensé', value: monthOut, text: `${shortFcfa(monthOut)} FCFA`, color: colors.warn },
          { label: 'Créances clients', value: Number(totals?.receivable_xof || 0), text: `${shortFcfa(totals?.receivable_xof)} FCFA`, color: colors.info },
          { label: 'Dettes fournisseurs', value: Number(totals?.payable_xof || 0), text: `${shortFcfa(totals?.payable_xof)} FCFA`, color: colors.danger },
        ]}
      />

      <SectionHead title="Production (30 jours)" />
      <ListCard empty="Pas encore de données de production.">
        {!!s && (
          <>
            <ListRow icon="egg" title="Taux de ponte" value={pct(s.laying_rate_pct)} subtitle={`${s.eggs_net.toLocaleString('fr-FR')} œufs vendables`} />
            <ListRow icon="milk" title="Lait trait" value={milk ? `${litersText(milk.liters)} L` : '—'} subtitle={milk ? `${litersText(milk.net_l)} L à vendre · ${litersText(milk.home_l)} L gardés` : undefined} onPress={tab('Milk')} />
            <ListRow icon="alert" tone={s.mortality_pct_month && s.mortality_pct_month > 2 ? 'danger' : 'ok'} title="Mortalité (rapportée au mois)" value={pct(s.mortality_pct_month)} subtitle={`${s.deaths} décès sur ${s.headcount} sujets`} />
            <ListRow icon="wallet" title="Coût d’un plateau" value={s.cost_per_tray_xof ? `${shortFcfa(s.cost_per_tray_xof)} FCFA` : '—'} subtitle="Aliment et soins des pondeuses" />
          </>
        )}
      </ListCard>

      <SectionHead title="Rapports du gérant" action="Tout voir" onAction={tab('OwnerReports')} />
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

      {farms.length > 1 && (
        <>
          <SectionHead title="Sites" action="Tout voir" onAction={tab('Farms')} />
          <BarList
            items={farms.map((f) => ({
              label: f.farm_name,
              value: Math.max(0, Number(f.month_result_xof || 0)),
              text: `${shortFcfa(f.month_result_xof)} FCFA ce mois`,
            }))}
          />
        </>
      )}
      {farms.length <= 1 && (
        <>
          <SectionHead title="Site" action="Changer" onAction={tab('Farms')} />
          <ListCard empty="Aucun site rattaché à votre compte.">
            {farms.map((f) => (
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
        </>
      )}
    </RoleHome>
  );
}
