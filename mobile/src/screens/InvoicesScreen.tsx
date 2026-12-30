import React, { useCallback, useState } from 'react';
import { Alert, Share } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchInvoices } from '../api';
import {
  Banner,
  BarList,
  formatFcfa,
  KpiGrid,
  ListCard,
  ListRow,
  Pill,
  SectionHead,
  Segmented,
} from '../blocks';
import { ChipRow, FormPage, frDay, InfoCard, isoDay, Pair, TextBox } from '../form';
import { docStatus, isUnpaid } from '../labels';
import { useShell } from '../shell/ShellContext';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';

type Kind = 'CUSTOMER' | 'SUPPLIER';

/** Rôles qui voient aussi les factures fournisseur. */
const SEES_SUPPLIERS = new Set(['FARM_MANAGER', 'OWNER']);

function invoiceStatus(i: any) {
  const due = String(i.due_at || '').slice(0, 10);
  return isUnpaid(i) && due && due < isoDay()
    ? { label: 'Retard', tone: 'danger' as const }
    : docStatus(i.status);
}

export function InvoicesScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const [kind, setKind] = useState<Kind>('CUSTOMER');
  const [filter, setFilter] = useState('');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      setRows(await fetchInvoices(kind));
    } catch (e: any) {
      Alert.alert('Factures indisponibles', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  }, [kind]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    (i) =>
      (!filter || i.status === filter) &&
      (!q || `${i.number} ${i.partner_name || ''}`.toLowerCase().includes(q))
  );
  const due = shown
    .filter(isUnpaid)
    .reduce((s, i) => s + Number(i.balance_due_xof || 0), 0);

  return (
    <FormPage busy={busy} onRefresh={refresh}>
      {SEES_SUPPLIERS.has(roleCode) && (
        <Segmented
          options={[
            { key: 'CUSTOMER', label: 'Clients' },
            { key: 'SUPPLIER', label: 'Fournisseurs' },
          ]}
          value={kind}
          onChange={(k) => {
            setRows([]);
            setKind(k);
          }}
        />
      )}
      <TextBox
        placeholder="Rechercher une facture…"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />
      <ChipRow
        options={[
          { key: '', label: 'Toutes' },
          { key: 'ISSUED', label: 'Non payées' },
          { key: 'PARTIALLY_PAID', label: 'Partielles' },
          { key: 'PAID', label: 'Payées' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="Les factures demandent du réseau." />
      )}
      <ListCard empty={busy ? 'Chargement…' : 'Aucune facture.'}>
        {shown.map((i) => {
          const s = invoiceStatus(i);
          return (
            <ListRow
              key={i.id}
              icon="file"
              tone={s.tone}
              title={[i.number, i.partner_name].filter(Boolean).join(' · ')}
              subtitle={[frDay(i.issued_at), `${formatFcfa(i.total_xof)} FCFA`]
                .filter(Boolean)
                .join(' · ')}
              pill={s.label}
              onPress={() => navigation.navigate('InvoiceDetail', { invoice: i })}
            />
          );
        })}
      </ListCard>
      {due > 0 && (
        <InfoCard
          rows={[
            [
              kind === 'CUSTOMER' ? 'Total à encaisser' : 'Total à payer',
              `${formatFcfa(due)} FCFA`,
            ],
          ]}
        />
      )}
    </FormPage>
  );
}

export function InvoiceDetailScreen({ navigation, route }: any) {
  const { roleCode, farmName } = useShell();
  const i = route.params.invoice;
  const s = invoiceStatus(i);
  const isCustomer = i.invoice_type !== 'SUPPLIER';
  const unpaid = isUnpaid(i);
  const total = Number(i.total_xof || 0);
  const paid = Number(i.amount_paid_xof ?? total - Number(i.balance_due_xof || 0));
  const canPay =
    unpaid && roleCode === 'FARM_MANAGER' && (isCustomer || !!i.payment_authorized_at);

  const share = () =>
    Share.share({
      message: [
        farmName,
        `Facture ${i.number} du ${frDay(i.issued_at)}`,
        i.partner_name,
        ...(i.items || []).map(
          (l: any) =>
            `• ${l.description} : ${Number(l.quantity)} × ${formatFcfa(l.unit_price_xof)} = ${formatFcfa(l.line_total_xof)}`
        ),
        `Total : ${formatFcfa(total)} FCFA`,
        `Reste à payer : ${formatFcfa(i.balance_due_xof)} FCFA`,
      ]
        .filter(Boolean)
        .join('\n'),
    });
  const pay = () => navigation.navigate('Payment', { invoice: i });

  let footer: React.ReactNode = null;
  if (isCustomer && canPay) {
    footer = (
      <Pair>
        <GhostButton label="Partager" onPress={share} />
        <PrimaryButton label="Encaisser" onPress={pay} />
      </Pair>
    );
  } else if (isCustomer) {
    footer = <PrimaryButton label="Partager" onPress={share} />;
  } else if (canPay) {
    footer = <PrimaryButton label="Enregistrer le paiement" onPress={pay} />;
  }

  return (
    <FormPage footer={footer}>
      <InfoCard
        rows={[
          ['Facture', i.number],
          [isCustomer ? 'Client' : 'Fournisseur', i.partner_name],
          ['Date', frDay(i.issued_at)],
          ['Échéance', frDay(i.due_at)],
        ]}
      />
      <Pill label={s.label} tone={s.tone} />
      <KpiGrid
        items={[
          { label: 'Total', value: formatFcfa(total), hint: 'FCFA' },
          {
            label: 'Reste',
            value: formatFcfa(i.balance_due_xof),
            hint: 'FCFA',
            hintTone: unpaid ? 'danger' : 'ok',
          },
        ]}
      />
      <BarList
        items={[
          { label: 'Payé', value: paid, text: `${formatFcfa(paid)} FCFA` },
          {
            label: 'Reste',
            value: Number(i.balance_due_xof || 0),
            text: `${formatFcfa(i.balance_due_xof)} FCFA`,
            color: colors.ochreFill,
          },
        ]}
      />
      <SectionHead title="Articles" />
      <ListCard empty="Détail non renseigné.">
        {(i.items || []).map((l: any) => (
          <ListRow
            key={l.id}
            icon="box"
            tone="neutral"
            title={l.description}
            subtitle={`${Number(l.quantity)} × ${formatFcfa(l.unit_price_xof)} FCFA`}
            value={formatFcfa(l.line_total_xof)}
          />
        ))}
      </ListCard>
      {!isCustomer && unpaid && !i.payment_authorized_at && (
        <Banner
          icon="shield"
          tone="warn"
          text="Le propriétaire n’a pas encore autorisé ce paiement."
        />
      )}
    </FormPage>
  );
}
