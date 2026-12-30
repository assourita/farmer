import { litersText } from '../labels';
import React, { useCallback, useState } from 'react';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchOwnerPeriod } from '../api';
import {
  Banner,
  BarList,
  formatFcfa,
  KpiGrid,
  SectionHead,
  Segmented,
  shortFcfa,
  TotalCard,
} from '../blocks';
import { FormPage, frDay, isoDay } from '../form';
import { colors } from '../theme';

type Period = 'week' | 'month' | 'year';

function periodStart(p: Period) {
  if (p === 'week') return isoDay(-6);
  return p === 'month' ? `${isoDay().slice(0, 8)}01` : `${isoDay().slice(0, 5)}01-01`;
}

/** Recettes, dépenses et production sur la période choisie. */
export function OwnerResultsScreen() {
  const [period, setPeriod] = useState<Period>('month');
  const [snap, setSnap] = useState<any>(null);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      setSnap(await fetchOwnerPeriod(periodStart(period), isoDay()));
      setError('');
    } catch (e: any) {
      setSnap(null);
      setError(e?.message || 'Résultats indisponibles');
    } finally {
      setBusy(false);
    }
  }, [period]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const live = snap?.livestock || {};
  const eggs = snap?.aviculture || {};
  const milk = snap?.lait || {};
  const fin = snap?.finance || {};
  const com = snap?.commercial || {};
  const income = Number(fin.recettes_xof || 0);
  const spent = Number(fin.depenses_xof || 0);

  return (
    <FormPage busy={busy} onRefresh={refresh}>
      <Segmented
        options={[
          { key: 'week', label: 'Semaine' },
          { key: 'month', label: 'Mois' },
          { key: 'year', label: 'Année' },
        ]}
        value={period}
        onChange={(p) => {
          // Les chiffres de l'ancienne période ne doivent pas rester affichés.
          setSnap(null);
          setPeriod(p);
        }}
      />
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="Les résultats demandent du réseau." />
      )}
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      {online && !snap && !error && (
        <Banner icon="sync" tone="info" text="Chargement…" />
      )}
      {!!snap && (
        <>
          <TotalCard
            label="Recettes moins dépenses"
            amount={income - spent}
            note={`Du ${frDay(periodStart(period))} au ${frDay(isoDay())}`}
          />
          <BarList
            items={[
              { label: 'Recettes', value: income, text: `${formatFcfa(income)} FCFA` },
              {
                label: 'Dépenses',
                value: spent,
                text: `${formatFcfa(spent)} FCFA`,
                color: colors.ochreFill,
              },
            ]}
          />
          <KpiGrid
            items={[
              {
                label: 'Trésorerie',
                value: shortFcfa(fin.tresorerie_xof),
                hint: 'FCFA',
              },
              { label: 'Créances', value: shortFcfa(fin.creances_xof), hint: 'FCFA' },
            ]}
          />
          <SectionHead title="Ventes et achats" />
          <KpiGrid
            items={[
              {
                label: 'Ventes',
                value: shortFcfa(com.ventes_total_xof),
                hint: `FCFA · ${com.ventes_commandes ?? 0} commande(s)`,
              },
              {
                label: 'Achats',
                value: com.achats_commandes ?? 0,
                hint: 'commande(s)',
              },
            ]}
          />
          <SectionHead title="Élevage" />
          <KpiGrid
            items={[
              { label: 'Effectif', value: live.effectif_actuel ?? '—', hint: 'têtes' },
              { label: 'Naissances', value: live.naissances ?? '—' },
              { label: 'Décès', value: live.deces_periode ?? '—' },
              {
                label: 'Œufs',
                value: eggs.oeufs_nets ?? '—',
                hint: `${eggs.oeufs_casses ?? 0} cassés`,
              },
              {
                label: 'Lait trait',
                value: milk.litres_traits != null ? `${litersText(milk.litres_traits)} L` : '—',
                hint: `${litersText(milk.litres_vente)} L à vendre`,
              },
            ]}
          />
        </>
      )}
    </FormPage>
  );
}
