import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Banner, formatFcfa, ListCard, ListRow, SectionHead, Tone } from '../blocks';
import { ChipRow, FormPage, frDay, InfoCard, SelectField, Stepper, TextBox } from '../form';
import { declarePayment, fetchSubscription } from '../operations';
import { PrimaryButton } from '../ui';

const METHODS = [
  { key: 'MOBILE_MONEY', label: 'Orange ou Moov Money' },
  { key: 'BANK_TRANSFER', label: 'Banque' },
  { key: 'CASH', label: 'Espèces' },
];
const PAYMENT: Record<string, Tone> = { PENDING: 'warn', CONFIRMED: 'ok', PAID: 'ok', REJECTED: 'danger', FAILED: 'danger' };

/** Abonnement de la ferme, géré par le propriétaire. */
export function SubscriptionScreen() {
  const [data, setData] = useState<any>(null);
  const [planId, setPlanId] = useState('');
  const [periods, setPeriods] = useState('1');
  const [method, setMethod] = useState('MOBILE_MONEY');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      const d = await fetchSubscription();
      setData(d);
      const offered = (id?: string) => d.plans.find((p: any) => p.id === id)?.id;
      setPlanId((prev) => offered(prev) || offered(d.subscription?.plan?.id) || d.plans[0]?.id || '');
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Chargement impossible');
    }
  }, []);
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const plan = data?.plans.find((p: any) => p.id === planId);
  const count = Math.max(1, Math.round(Number(periods)) || 1);
  const pending = data?.payments.find((p: any) => p.status === 'PENDING');

  const send = async () => {
    if (!reference.trim()) {
      Alert.alert('Référence', 'Indiquez la référence du paiement (SMS, reçu).');
      return;
    }
    setBusy(true);
    try {
      await declarePayment({ plan: planId, periods: count, method, reference: reference.trim() });
      setReference('');
      await refresh();
      Alert.alert('Paiement déclaré', 'L’abonnement est prolongé dès que l’administrateur confirme.');
    } catch (e: any) {
      Alert.alert('Paiement non déclaré', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const suspended = data?.farm_status === 'SUSPENDED';
  const renews = !!data && !data.lifetime && !pending;
  return (
    <FormPage
      onRefresh={refresh}
      footer={renews ? <PrimaryButton label="Déclarer le paiement" onPress={send} busy={busy} /> : undefined}
    >
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      {suspended && <Banner icon="lock" tone="danger" text="Ferme suspendue : consultation seule jusqu’au renouvellement." />}
      {!!data && (
        <InfoCard
          rows={[
            ['Ferme', data.farm_name],
            ['Accès', suspended ? 'Suspendu' : data.lifetime ? 'Permanent' : data.has_access ? 'Ouvert' : 'À régulariser'],
            ['Formule', data.subscription?.plan?.name],
            ['Échéance', frDay(data.subscription?.ends_at)],
          ]}
        />
      )}
      {!!pending && (
        <Banner icon="cal" tone="info" text={`Paiement de ${formatFcfa(pending.amount_xof)} FCFA en attente de confirmation.`} />
      )}
      {renews && (
        <>
          <SectionHead title="Renouveler ou changer de formule" />
          <SelectField
            label="Formule"
            value={planId}
            onChange={setPlanId}
            options={data.plans.map((p: any) => ({
              key: p.id,
              label: `${p.name} · ${formatFcfa(p.price_xof)} FCFA ${p.billing_period === 'YEARLY' ? 'par an' : 'par mois'}`,
              hint: p.description,
            }))}
          />
          <Stepper label={plan?.billing_period === 'YEARLY' ? 'Nombre d’années' : 'Nombre de mois'} value={periods} onChange={setPeriods} min={1} />
          {!!plan && <InfoCard rows={[['À payer', `${formatFcfa(Number(plan.price_xof) * count)} FCFA`]]} />}
          <ChipRow label="Moyen de paiement" options={METHODS} value={method} onChange={setMethod} />
          <TextBox label="Référence du paiement" value={reference} onChangeText={setReference} autoCapitalize="characters" />
        </>
      )}
      {!!data && (
        <>
          <SectionHead title="Paiements" />
          <ListCard empty="Aucun paiement.">
            {data.payments.map((p: any) => (
              <ListRow
                key={p.id}
                icon="wallet"
                tone={PAYMENT[p.status] || 'neutral'}
                title={`${formatFcfa(p.amount_xof)} FCFA · ${p.plan_name || ''}`}
                subtitle={`${frDay(p.created_at)} · ${p.method_label} ${p.reference}`}
                pill={p.status_label}
              />
            ))}
          </ListCard>
        </>
      )}
    </FormPage>
  );
}
