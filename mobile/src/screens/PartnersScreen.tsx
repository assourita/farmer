import React, { useCallback, useState } from 'react';
import { Alert, Linking } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  createPartner,
  fetchInvoices,
  fetchPartnerBalance,
  fetchPartners,
  type PartnerBalance,
} from '../api';
import {
  Banner,
  formatFcfa,
  KpiGrid,
  ListCard,
  ListRow,
  SectionHead,
  shortFcfa,
} from '../blocks';
import { ChipRow, FormPage, frDay, InfoCard, Pair, TextBox } from '../form';
import { docStatus } from '../labels';
import { useShell } from '../shell/ShellContext';
import { GhostButton, PrimaryButton } from '../ui';

const TYPES: Record<string, string> = {
  CLIENT: 'Client',
  SUPPLIER: 'Fournisseur',
  CLIENT_SUPPLIER: 'Client et fournisseur',
  SERVICE_PROVIDER: 'Prestataire',
  TRANSPORTER: 'Transporteur',
};
const TYPE_OPTIONS = Object.entries(TYPES).map(([key, label]) => ({ key, label }));
const FILTERS = [
  { key: '', label: 'Tous' },
  { key: 'CLIENT', label: 'Clients' },
  { key: 'SUPPLIER', label: 'Fournisseurs' },
  { key: 'CLIENT_SUPPLIER', label: 'Les deux' },
  { key: 'SERVICE_PROVIDER', label: 'Prestataires' },
  { key: 'TRANSPORTER', label: 'Transport' },
];

const MANAGES = new Set(['SALES', 'FARM_MANAGER']);

function defaultFilter(role: string) {
  if (role === 'SALES') return 'CLIENT';
  return role === 'STOREKEEPER' || role === 'ACCOUNTANT' ? 'SUPPLIER' : '';
}

export function PartnersScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const [filter, setFilter] = useState(defaultFilter(roleCode));
  const [rows, setRows] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      const list = await fetchPartners(filter || undefined);
      // Un serveur plus ancien ne joint pas les soldes à la liste.
      const complete = await Promise.all(
        list.map(async (p, n) =>
          p.receivable_xof !== undefined || n >= 80
            ? p
            : { ...p, ...(await fetchPartnerBalance(p.id).catch(() => ({}))) }
        )
      );
      setRows(
        complete.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr'))
      );
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Partenaires indisponibles');
    } finally {
      setBusy(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const q = query.trim().toLowerCase();
  const shown = rows.filter((p) =>
    `${p.name} ${p.phone || ''} ${p.city || ''}`.toLowerCase().includes(q)
  );
  const sum = (key: string) => rows.reduce((s, p) => s + Number(p[key] || 0), 0);

  return (
    <FormPage
      busy={busy}
      onRefresh={refresh}
      footer={
        MANAGES.has(roleCode) ? (
          <PrimaryButton
            label={filter === 'CLIENT' ? 'Nouveau client' : 'Nouveau partenaire'}
            onPress={() =>
              navigation.navigate('PartnerForm', { type: filter || 'CLIENT' })
            }
            disabled={!online}
          />
        ) : null
      }
    >
      <KpiGrid
        items={[
          { label: 'Créances', value: shortFcfa(sum('receivable_xof')), hint: 'FCFA' },
          { label: 'Dettes', value: shortFcfa(sum('payable_xof')), hint: 'FCFA' },
        ]}
      />
      <TextBox
        placeholder="Rechercher un nom, un téléphone…"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />
      <ChipRow options={FILTERS} value={filter} onChange={setFilter} />
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="Les partenaires demandent du réseau." />
      )}
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      <ListCard empty={busy ? 'Chargement…' : 'Aucun partenaire.'}>
        {shown.map((p) => {
          const due = Number(p.receivable_xof || 0) || Number(p.payable_xof || 0);
          return (
            <ListRow
              key={p.id}
              icon="users"
              tone={due > 0 ? 'warn' : 'ok'}
              title={p.name}
              subtitle={[TYPES[p.partner_type], p.phone, p.city]
                .filter(Boolean)
                .join(' · ')}
              value={due > 0 ? formatFcfa(due) : undefined}
              onPress={() => navigation.navigate('PartnerDetail', { partner: p })}
            />
          );
        })}
      </ListCard>
    </FormPage>
  );
}

export function PartnerDetailScreen({ navigation, route }: any) {
  const p = route.params.partner;
  const { roleCode } = useShell();
  const [balance, setBalance] = useState<PartnerBalance | null>(null);
  const [invoices, setInvoices] = useState<any[]>([]);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const [b, list] = await Promise.all([
          fetchPartnerBalance(p.id).catch(() => null),
          fetchInvoices().catch(() => []),
        ]);
        setBalance(b);
        setInvoices(list.filter((i) => i.partner === p.id));
      })();
    }, [p.id])
  );

  const isClient = ['CLIENT', 'CLIENT_SUPPLIER'].includes(p.partner_type);
  const isSupplier = ['SUPPLIER', 'CLIENT_SUPPLIER'].includes(p.partner_type);
  const canSell = isClient && MANAGES.has(roleCode);
  const call = () =>
    Linking.openURL(`tel:${String(p.phone).replace(/[^\d+]/g, '')}`).catch(() =>
      Alert.alert('Appel impossible', p.phone)
    );

  const callButton = !!p.phone && <GhostButton label="Appeler" onPress={call} />;
  const sellButton = canSell && (
    <PrimaryButton
      label="Nouvelle vente"
      onPress={() => navigation.navigate('QuoteForm', { customerId: p.id })}
    />
  );

  return (
    <FormPage
      footer={
        callButton && sellButton ? (
          <Pair>
            {callButton}
            {sellButton}
          </Pair>
        ) : (
          callButton || sellButton || null
        )
      }
    >
      <InfoCard
        rows={[
          ['Nom', p.name],
          ['Type', TYPES[p.partner_type]],
          ['Contact', p.contact_person],
          ['Téléphone', p.phone],
          ['Ville', p.city],
        ]}
      />
      {!!balance && (
        <KpiGrid
          items={[
            ...(isClient
              ? [
                  {
                    label: 'Facturé au client',
                    value: formatFcfa(balance.customer_invoiced_xof),
                    hint: `payé ${formatFcfa(balance.customer_paid_xof)}`,
                  },
                  {
                    label: 'Il nous doit',
                    value: formatFcfa(balance.receivable_xof),
                    hint: 'FCFA',
                    hintTone: 'danger' as const,
                  },
                ]
              : []),
            ...(isSupplier
              ? [
                  {
                    label: 'Facturé par lui',
                    value: formatFcfa(balance.supplier_invoiced_xof),
                    hint: `payé ${formatFcfa(balance.supplier_paid_xof)}`,
                  },
                  {
                    label: 'Nous lui devons',
                    value: formatFcfa(balance.payable_xof),
                    hint: 'FCFA',
                    hintTone: 'danger' as const,
                  },
                ]
              : []),
          ]}
        />
      )}
      <SectionHead title="Factures" />
      <ListCard empty="Aucune facture.">
        {invoices.slice(0, 20).map((i) => {
          const s = docStatus(i.status);
          return (
            <ListRow
              key={i.id}
              icon="file"
              tone={s.tone}
              title={i.number}
              subtitle={`${frDay(i.issued_at)} · ${formatFcfa(i.total_xof)} FCFA`}
              pill={s.label}
              onPress={() => navigation.navigate('InvoiceDetail', { invoice: i })}
            />
          );
        })}
      </ListCard>
    </FormPage>
  );
}

export function PartnerFormScreen({ navigation, route }: any) {
  const [type, setType] = useState(route.params?.type || 'CLIENT');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Bamako');
  const [contact, setContact] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) {
      Alert.alert('Nom manquant', 'Indiquez le nom du partenaire.');
      return;
    }
    setBusy(true);
    try {
      await createPartner({
        name: name.trim(),
        partner_type: type,
        phone: phone.trim(),
        city: city.trim(),
        contact_person: contact.trim(),
      });
      navigation.goBack();
    } catch (e: any) {
      Alert.alert('Partenaire non créé', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={<PrimaryButton label="Enregistrer" onPress={save} busy={busy} />}
    >
      <ChipRow label="Type" options={TYPE_OPTIONS} value={type} onChange={setType} />
      <TextBox
        label="Nom"
        value={name}
        onChangeText={setName}
        placeholder="Ex. Restaurant Le Baobab"
      />
      <TextBox
        label="Téléphone"
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
      />
      <TextBox label="Ville" value={city} onChangeText={setCity} />
      <TextBox
        label="Personne à contacter"
        value={contact}
        onChangeText={setContact}
      />
    </FormPage>
  );
}
