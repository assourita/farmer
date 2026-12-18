import React, { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchCashAccounts, fetchInvoices, payInvoice } from '../api';
import {
  Banner,
  formatFcfa,
  ListCard,
  ListRow,
  Segmented,
  TotalCard,
} from '../blocks';
import { ChipRow, FormPage, frDay, SelectField, TextBox } from '../form';
import { isUnpaid, PAY_METHODS } from '../labels';
import { PrimaryButton } from '../ui';

type Mode = 'in' | 'out';

/** Factures à encaisser (clients) ou à payer (fournisseurs). */
export function CollectScreen({ navigation }: any) {
  const [mode, setMode] = useState<Mode>('in');
  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const isIn = mode === 'in';

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      setRows(
        (await fetchInvoices(isIn ? 'CUSTOMER' : 'SUPPLIER')).filter(isUnpaid)
      );
    } catch (e: any) {
      Alert.alert('Factures indisponibles', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  }, [isIn]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  return (
    <FormPage busy={busy} onRefresh={refresh}>
      <Segmented
        options={[
          { key: 'in', label: 'Encaisser' },
          { key: 'out', label: 'Décaisser' },
        ]}
        value={mode}
        onChange={(m) => {
          setRows([]);
          setMode(m);
        }}
      />
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="Les paiements demandent du réseau." />
      )}
      {!isIn && (
        <Banner
          icon="shield"
          tone="info"
          text="Seuls les paiements autorisés par le gérant sont acceptés."
        />
      )}
      {rows.length > 0 && (
        <TotalCard
          label={isIn ? 'Total à encaisser' : 'Total à payer'}
          amount={rows.reduce((s, i) => s + Number(i.balance_due_xof || 0), 0)}
          note={`${rows.length} facture${rows.length > 1 ? 's' : ''}`}
        />
      )}
      <ListCard
        empty={
          busy
            ? 'Chargement…'
            : isIn
              ? 'Aucune facture à encaisser.'
              : 'Aucune facture à payer.'
        }
      >
        {rows.map((i) => (
          <ListRow
            key={i.id}
            icon="file"
            tone={!isIn && i.payment_authorized_at ? 'ok' : 'warn'}
            title={[i.number, i.partner_name].filter(Boolean).join(' · ')}
            subtitle={
              i.due_at
                ? `Échéance ${frDay(i.due_at)}`
                : `Total ${formatFcfa(i.total_xof)} FCFA`
            }
            value={formatFcfa(i.balance_due_xof)}
            pill={
              isIn ? undefined : i.payment_authorized_at ? 'Autorisé' : 'Attente'
            }
            onPress={() => navigation.navigate('Payment', { invoice: i })}
          />
        ))}
      </ListCard>
    </FormPage>
  );
}

/** Saisie d'un encaissement client ou d'un paiement fournisseur. */
export function PaymentScreen({ navigation, route }: any) {
  const invoice = route.params.invoice;
  const isIn = invoice.invoice_type !== 'SUPPLIER';
  const balance = Math.round(Number(invoice.balance_due_xof || 0));
  const [amount, setAmount] = useState(String(balance));
  const [method, setMethod] = useState('CASH');
  const [accounts, setAccounts] = useState<any[]>([]);
  const [accountId, setAccountId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const net = await NetInfo.fetch();
        setOnline(!!net.isConnected);
        if (!net.isConnected) return;
        const cash = await fetchCashAccounts().catch(() => []);
        setAccounts(cash);
        // « Sans compte » choisi par la personne reste « sans compte ».
        setAccountId((prev) => prev ?? cash[0]?.id ?? '');
      })();
    }, [])
  );

  const save = async () => {
    const value = Number(amount);
    if (!value || value > balance) {
      Alert.alert(
        'Montant',
        `Indiquez un montant entre 1 et ${formatFcfa(balance)} FCFA.`
      );
      return;
    }
    setBusy(true);
    try {
      const payment = await payInvoice(invoice.id, {
        amount_xof: amount,
        method,
        cash_account_id: accountId || undefined,
        notes: notes.trim(),
      });
      Alert.alert(
        isIn ? 'Encaissement enregistré' : 'Paiement enregistré',
        `${payment.reference || invoice.number} : ${formatFcfa(payment.amount_xof)} FCFA`
      );
      // La facture affichée derrière n'est plus à jour : retour à la liste.
      navigation.popToTop();
    } catch (e: any) {
      Alert.alert('Paiement non enregistré', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton
          label={isIn ? 'Enregistrer l’encaissement' : 'Enregistrer le paiement'}
          onPress={save}
          busy={busy}
          disabled={!online}
        />
      }
    >
      <TotalCard
        label={[invoice.number, invoice.partner_name].filter(Boolean).join(' · ')}
        amount={balance}
        note={`Reste à ${isIn ? 'encaisser' : 'payer'}`}
      />
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="Les paiements demandent du réseau." />
      )}
      {!isIn && !invoice.payment_authorized_at && (
        <Banner
          icon="shield"
          tone="warn"
          text="Sans autorisation du gérant, ce paiement peut être refusé."
        />
      )}
      <TextBox
        label={isIn ? 'Montant reçu (FCFA)' : 'Montant payé (FCFA)'}
        value={amount}
        onChangeText={(t) => setAmount(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
      />
      <ChipRow
        label="Mode de paiement"
        options={PAY_METHODS}
        value={method}
        onChange={setMethod}
      />
      <SelectField
        label={isIn ? 'Compte crédité' : 'Compte débité'}
        value={accountId || ''}
        onChange={setAccountId}
        clearLabel="Sans compte"
        options={accounts.map((a) => ({
          key: a.id,
          label: `${a.name} · ${formatFcfa(a.balance_xof)} FCFA`,
          hint: a.code,
        }))}
      />
      <TextBox
        label="Référence ou remarque"
        value={notes}
        onChangeText={setNotes}
      />
    </FormPage>
  );
}
