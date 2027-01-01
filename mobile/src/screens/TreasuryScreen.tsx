import React, { useCallback, useState } from 'react';
import { Alert, Share } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  fetchAccountingCsv,
  fetchCashAccounts,
  fetchPayments,
  transferTreasury,
} from '../api';
import {
  Banner,
  formatFcfa,
  ListCard,
  ListRow,
  SectionHead,
  Tone,
  TotalCard,
} from '../blocks';
import { IconName } from '../components/Icon';
import {
  FormPage,
  frDay,
  InfoCard,
  isoDay,
  Pair,
  SelectField,
  TextBox,
} from '../form';
import { payMethod } from '../labels';
import { createMovement, pendingDetail } from '../operations';
import { useShell } from '../shell/ShellContext';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';

const ACCOUNT: Record<string, { label: string; icon: IconName; tone: Tone }> = {
  CASH: { label: 'Caisse physique', icon: 'wallet', tone: 'ok' },
  MOBILE_MONEY: { label: 'Mobile Money', icon: 'phone', tone: 'warn' },
  BANK: { label: 'Compte bancaire', icon: 'home', tone: 'info' },
  OTHER: { label: 'Autre compte', icon: 'wallet', tone: 'neutral' },
};

export function TreasuryScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const readOnly = roleCode === 'OWNER';
  const [accounts, setAccounts] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      const [acc, pays] = await Promise.all([
        fetchCashAccounts(),
        fetchPayments().catch(() => []),
      ]);
      setAccounts(acc);
      setPayments(pays.slice(0, 15));
    } catch (e: any) {
      Alert.alert('Trésorerie indisponible', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const exportCsv = async () => {
    setBusy(true);
    try {
      const { filename, csv } = await fetchAccountingCsv(
        `${isoDay().slice(0, 8)}01`,
        isoDay()
      );
      await Share.share({ title: filename, message: csv });
    } catch (e: any) {
      Alert.alert('Export impossible', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage busy={busy} onRefresh={refresh}>
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="La trésorerie demande du réseau." />
      )}
      <TotalCard
        label="Solde total"
        amount={accounts.reduce((s, a) => s + Number(a.balance_xof || 0), 0)}
        note={`${accounts.length} compte${accounts.length > 1 ? 's' : ''}`}
      />
      <ListCard
        empty={busy ? 'Chargement…' : 'Aucun compte. Créez-les sur le site web.'}
      >
        {accounts.map((a) => {
          const t = ACCOUNT[a.account_type] || ACCOUNT.OTHER;
          return (
            <ListRow
              key={a.id}
              icon={t.icon}
              tone={t.tone}
              title={a.name}
              subtitle={`${t.label} · ${a.code}`}
              value={formatFcfa(a.balance_xof)}
            />
          );
        })}
      </ListCard>
      {!readOnly && (
        <PrimaryButton
          label="Nouvelle dépense"
          onPress={() => navigation.navigate('Expense', { accounts })}
          disabled={!online || !accounts.length}
        />
      )}
      <Pair>
        {!readOnly && (
          <GhostButton
            label="Transfert"
            onPress={() => navigation.navigate('Transfer', { accounts })}
            disabled={!online || accounts.length < 2}
          />
        )}
        <GhostButton
          label="Export du mois"
          onPress={exportCsv}
          disabled={!online || busy}
        />
      </Pair>
      <SectionHead title="Derniers paiements" />
      <ListCard empty="Aucun paiement récent.">
        {payments.map((p) => {
          const isIn = p.direction === 'INBOUND';
          return (
            <ListRow
              key={p.id}
              icon={isIn ? 'plus' : 'wallet'}
              tone={isIn ? 'ok' : 'danger'}
              title={p.reference || (isIn ? 'Encaissement' : 'Décaissement')}
              subtitle={[frDay(p.paid_at || p.created_at), payMethod(p.method)]
                .filter(Boolean)
                .join(' · ')}
              value={`${isIn ? '+' : '−'}${formatFcfa(p.amount_xof)}`}
              valueColor={isIn ? colors.success : colors.danger}
            />
          );
        })}
      </ListCard>
      {readOnly && (
        <Banner
          icon="lock"
          tone="info"
          text="Le gérant saisit les paiements ; les sorties attendent votre accord."
        />
      )}
    </FormPage>
  );
}

/** Déplacement d'argent entre deux comptes de la ferme. */
export function TransferScreen({ navigation, route }: any) {
  const accounts: any[] = route.params?.accounts ?? [];
  const [fromId, setFromId] = useState(accounts[0]?.id ?? '');
  const [toId, setToId] = useState(accounts[1]?.id ?? '');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const value = Number(amount) || 0;
  const from = accounts.find((a) => a.id === fromId);
  const to = accounts.find((a) => a.id === toId);
  const options = accounts.map((a) => ({
    key: a.id,
    label: `${a.name} · ${formatFcfa(a.balance_xof)}`,
    hint: a.code,
  }));

  const save = async () => {
    if (!fromId || !toId || fromId === toId) {
      Alert.alert('Comptes', 'Choisissez deux comptes différents.');
      return;
    }
    if (value <= 0) {
      Alert.alert('Montant', 'Indiquez un montant positif.');
      return;
    }
    setBusy(true);
    try {
      await transferTreasury({
        from_account_id: fromId,
        to_account_id: toId,
        amount_xof: amount,
        notes: notes.trim(),
      });
      Alert.alert('Transfert enregistré', `${formatFcfa(value)} FCFA déplacés.`);
      navigation.goBack();
    } catch (e: any) {
      Alert.alert('Transfert refusé', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={
        <PrimaryButton label="Valider le transfert" onPress={save} busy={busy} />
      }
    >
      <SelectField
        label="Depuis"
        value={fromId}
        onChange={setFromId}
        options={options}
      />
      <SelectField label="Vers" value={toId} onChange={setToId} options={options} />
      <TextBox
        label="Montant (FCFA)"
        value={amount}
        onChangeText={(t) => setAmount(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
      />
      <TextBox label="Motif" value={notes} onChangeText={setNotes} />
      {!!from && !!to && from !== to && value > 0 && (
        <InfoCard
          rows={[
            [
              `${from.name} après`,
              `${formatFcfa(Number(from.balance_xof) - value)} FCFA`,
              Number(from.balance_xof) < value ? colors.danger : undefined,
            ],
            [
              `${to.name} après`,
              `${formatFcfa(Number(to.balance_xof) + value)} FCFA`,
            ],
          ]}
        />
      )}
    </FormPage>
  );
}

/** Dépense préparée par le gérant ; l’argent sort après l’accord du propriétaire. */
export function ExpenseScreen({ navigation, route }: any) {
  const accounts: any[] = route.params?.accounts ?? [];
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!Number(amount) || !notes.trim()) {
      Alert.alert('À compléter', 'Indiquez le montant et le motif.');
      return;
    }
    setBusy(true);
    try {
      const res = await createMovement({
        account_id: accountId,
        tx_type: 'OUT',
        amount_xof: amount,
        notes: notes.trim(),
      });
      navigation.goBack();
      Alert.alert('Dépense envoyée', pendingDetail(res) || `${formatFcfa(amount)} FCFA`);
    } catch (e: any) {
      Alert.alert('Dépense refusée', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage footer={<PrimaryButton label="Envoyer au propriétaire" onPress={save} busy={busy} />}>
      <TextBox label="Motif" placeholder="Ex. Réparation des abreuvoirs" value={notes} onChangeText={setNotes} />
      <TextBox
        label="Montant (FCFA)"
        value={amount}
        onChangeText={(t) => setAmount(t.replace(/\D/g, ''))}
        keyboardType="number-pad"
      />
      <SelectField
        label="Compte débité"
        value={accountId}
        onChange={setAccountId}
        options={accounts.map((a) => ({ key: a.id, label: `${a.name} · ${formatFcfa(a.balance_xof)} FCFA` }))}
      />
      <Banner icon="shield" tone="info" text="L’argent sort seulement après l’accord du propriétaire." />
    </FormPage>
  );
}
