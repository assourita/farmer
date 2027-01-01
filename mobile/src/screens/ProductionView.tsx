import React, { useCallback, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchEggKpi, fetchMilkKpi } from '../api';
import { Banner, KpiGrid, ListCard, ListRow, SectionHead, Segmented, formatFcfa, shortFcfa } from '../blocks';
import { FormPage, isoDay } from '../form';
import { FlocksView } from './FlocksView';
import { litersText } from '../labels';

type Milk = Awaited<ReturnType<typeof fetchMilkKpi>>;
type Eggs = Awaited<ReturnType<typeof fetchEggKpi>>;

/** Œufs et lait en lecture : le propriétaire suit la production, le gérant la saisit. */
export function ProductionView({ first }: { first: 'eggs' | 'milk' }) {
  const [view, setView] = useState<string>(first);
  const [days, setDays] = useState('7');
  const [milk, setMilk] = useState<Milk>(null);
  const [eggs, setEggs] = useState<Eggs>(null);
  const [problem, setProblem] = useState('');

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      (async () => {
        if (!(await NetInfo.fetch()).isConnected) {
          if (alive) setProblem('Les chiffres de production demandent du réseau.');
          return;
        }
        const from = isoDay(1 - Number(days));
        const [m, e] = await Promise.all([
          fetchMilkKpi(from, isoDay()).catch(() => null),
          fetchEggKpi(from, isoDay()).catch(() => null),
        ]);
        if (!alive) return;
        setMilk(m);
        setEggs(e);
        setProblem(m && e ? '' : 'Certains chiffres n’ont pas pu être chargés.');
      })();
      return () => {
        alive = false;
      };
    }, [days])
  );

  const perTray = eggs?.eggs_per_tray || 30;
  const trays = (n: number) => Math.round(n / perTray).toLocaleString('fr-FR');

  return (
    <FormPage>
      <Segmented
        options={[
          { key: 'eggs', label: 'Poules et œufs' },
          { key: 'milk', label: 'Lait' },
        ]}
        value={view}
        onChange={setView}
      />
      <Segmented
        options={[
          { key: '7', label: '7 jours' },
          { key: '30', label: '30 jours' },
        ]}
        value={days}
        onChange={setDays}
      />
      {!!problem && <Banner icon="alert" tone="warn" text={problem} />}
      {view === 'eggs' ? (
        <>
        <KpiGrid
          items={[
            {
              label: 'Œufs bons',
              value: eggs ? trays(eggs.eggs_net) : '—',
              hint: 'plateaux',
            },
            {
              label: 'Taux de ponte',
              value: eggs?.lay_rate_percent_avg != null
                ? `${String(eggs.lay_rate_percent_avg).replace('.', ',')} %`
                : '—',
            },
            { label: 'Cassés', value: eggs?.eggs_broken ?? '—', hint: 'œufs' },
            {
              label: 'En stock',
              value: eggs ? trays(Number(eggs.stock_on_hand)) : '—',
              hint: 'plateaux',
            },
          ]}
        />
        <FlocksView kpis days={days} />
        </>
      ) : (
        <>
          <KpiGrid
            items={[
              {
                label: 'Lait trait',
                value: milk ? `${litersText(milk.liters)} L` : '—',
                hint: milk ? `${litersText(milk.liters_per_day)} L par jour` : undefined,
              },
              {
                label: 'Gardé à la ferme',
                value: milk ? `${litersText(milk.home_l)} L` : '—',
                hint: 'famille, berger, petits',
              },
              {
                label: 'Lait à vendre',
                value: milk ? `${litersText(milk.net_l)} L` : '—',
                hint: !milk ? undefined : Number(milk.price_xof) ? `${shortFcfa(milk.value_xof)} FCFA` : 'prix à fixer',
              },
              {
                label: 'En stock',
                value: milk ? `${litersText(milk.stock_on_hand)} L` : '—',
                hint: milk && Number(milk.price_xof) ? `${formatFcfa(milk.price_xof)} FCFA le litre` : undefined,
              },
            ]}
          />
          <SectionHead title="Meilleures laitières" />
          <ListCard empty="Aucune traite notée par animal sur la période.">
            {(milk?.top_animals || []).map((a) => (
              <ListRow
                key={a.animal_id}
                icon="milk"
                title={[a.internal_id, a.name].filter(Boolean).join(' · ')}
                subtitle={`${litersText(a.liters)} L sur la période`}
                value={`${litersText(a.liters_per_day)} L/j`}
              />
            ))}
          </ListCard>
        </>
      )}
    </FormPage>
  );
}
