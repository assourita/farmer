import React, { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  createInvoiceFromSalesOrder,
  createSalesOrderFromQuote,
  createSalesQuote,
  deliverSalesOrder,
  fetchAnimalsOnline,
  fetchCatalogProducts,
  fetchDeliveries,
  fetchInvoices,
  fetchPartners,
  fetchSalesOrders,
  fetchSalesQuotes,
} from '../api';
import {
  Banner,
  formatFcfa,
  ListCard,
  ListRow,
  SectionHead,
  Segmented,
  TotalCard,
} from '../blocks';
import {
  FormPage,
  frDay,
  InfoCard,
  isoDay,
  Option,
  Pair,
  SelectField,
  Stepper,
  TextBox,
} from '../form';
import { docStatus } from '../labels';
import { useShell } from '../shell/ShellContext';
import { getCachedBatches } from '../sync';
import { GhostButton, PrimaryButton } from '../ui';

type Tab = 'quotes' | 'orders' | 'deliveries';

/** Rôles qui vendent ; les autres consultent. */
const SELLS = new Set(['FARM_MANAGER']);

const isOpenQuote = (q: any) =>
  !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status);

const toDeliver = (o: any) =>
  ['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(o.status) &&
  (o.items || []).some(
    (i: any) => Number(i.quantity_ordered || 0) > Number(i.quantity_delivered || 0)
  );

export function SalesScreen({ navigation, route }: any) {
  const { roleCode } = useShell();
  const [tab, setTab] = useState<Tab>('orders');
  const [quotes, setQuotes] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [invoiced, setInvoiced] = useState<Set<string>>(new Set());
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const asked: Tab | undefined = route?.params?.tab;
  useEffect(() => {
    if (!asked) return;
    setTab(asked);
    navigation.setParams({ tab: undefined });
  }, [asked, navigation]);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      const [q, o, d, partners, invoices] = await Promise.all([
        fetchSalesQuotes().catch(() => []),
        fetchSalesOrders(),
        fetchDeliveries().catch(() => []),
        fetchPartners().catch(() => []),
        fetchInvoices('CUSTOMER').catch(() => []),
      ]);
      setQuotes(q);
      setOrders(o);
      setDeliveries(d);
      setNames(Object.fromEntries(partners.map((p) => [p.id, p.name])));
      setInvoiced(
        new Set(
          invoices
            .filter((i) => i.sales_order && i.status !== 'CANCELLED')
            .map((i) => String(i.sales_order))
        )
      );
      setError('');
    } catch (e: any) {
      setError(e?.message || 'Ventes indisponibles');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const customer = (row: any) => row.customer_name || names[row.customer] || '';
  const title = (row: any) =>
    [row.number, customer(row)].filter(Boolean).join(' · ');
  const waiting = orders.filter(toDeliver).length;
  const openQuotes = quotes.filter(isOpenQuote).length;

  return (
    <FormPage
      busy={busy}
      onRefresh={refresh}
      action={
        SELLS.has(roleCode) ? (
          <PrimaryButton
            label="Nouveau devis"
            onPress={() => navigation.navigate('QuoteForm')}
            disabled={!online}
          />
        ) : null
      }
    >
      <Segmented
        options={[
          { key: 'quotes', label: `Devis${openQuotes ? ` (${openQuotes})` : ''}` },
          { key: 'orders', label: `Commandes${waiting ? ` (${waiting})` : ''}` },
          { key: 'deliveries', label: 'Livraisons' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {!online && (
        <Banner icon="wifiOff" tone="warn" text="Les ventes demandent du réseau." />
      )}
      {!!error && <Banner icon="alert" tone="danger" text={error} />}

      {tab === 'quotes' && (
        <ListCard empty="Aucun devis.">
          {quotes.map((q) => {
            const s = docStatus(q.status);
            return (
              <ListRow
                key={q.id}
                icon="file"
                tone={s.tone}
                title={title(q)}
                subtitle={`${frDay(q.quoted_at)} · ${formatFcfa(q.total_xof)} FCFA`}
                pill={s.label}
                onPress={() =>
                  navigation.navigate('SalesDetail', {
                    kind: 'quote',
                    doc: q,
                    customer: customer(q),
                  })
                }
              />
            );
          })}
        </ListCard>
      )}
      {tab === 'orders' && (
        <ListCard empty="Aucune commande.">
          {orders.map((o) => {
            const s = docStatus(o.status);
            return (
              <ListRow
                key={o.id}
                icon="cart"
                tone={s.tone}
                title={title(o)}
                subtitle={`${frDay(o.ordered_at)} · ${formatFcfa(o.total_xof)} FCFA`}
                pill={s.label}
                onPress={() =>
                  navigation.navigate('SalesDetail', {
                    kind: 'order',
                    doc: o,
                    customer: customer(o),
                    invoiced: invoiced.has(o.id) || !!o.is_invoiced,
                  })
                }
              />
            );
          })}
        </ListCard>
      )}
      {tab === 'deliveries' && (
        <ListCard empty="Aucune livraison.">
          {deliveries.map((d) => (
            <ListRow
              key={d.id}
              icon="truck"
              tone={d.status === 'CANCELLED' ? 'neutral' : 'ok'}
              title={[d.number, d.customer_name].filter(Boolean).join(' · ')}
              subtitle={[frDay(d.delivered_at || d.created_at), d.order_number]
                .filter(Boolean)
                .join(' · ')}
              pill={d.status === 'CONFIRMED' ? 'Livrée' : docStatus(d.status).label}
            />
          ))}
        </ListCard>
      )}
    </FormPage>
  );
}

/** Devis ou commande : articles, circuit, puis l'étape suivante. */
export function SalesDetailScreen({ navigation, route }: any) {
  const { kind, doc, customer, invoiced } = route.params;
  const { roleCode } = useShell();
  const [busy, setBusy] = useState(false);
  const isQuote = kind === 'quote';
  const sells = SELLS.has(roleCode);
  const status = docStatus(doc.status);
  const deliverable = !isQuote && toDeliver(doc);
  const billable =
    !isQuote && !invoiced && !['CANCELLED', 'DRAFT'].includes(doc.status);

  const confirm = (
    title: string,
    message: string,
    action: string,
    tab: Tab,
    run: () => Promise<string>
  ) =>
    Alert.alert(title, message, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: action,
        onPress: async () => {
          setBusy(true);
          try {
            const done = await run();
            Alert.alert('C’est fait', done);
            navigation.navigate('Main', { screen: 'Sales', params: { tab } }, { pop: true });
          } catch (e: any) {
            Alert.alert('Action refusée', e?.message || 'Réessayez.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);

  const convert = () =>
    confirm(
      'Passer en commande ?',
      `${doc.number} devient une commande confirmée.`,
      'Commander',
      'orders',
      async () => {
        const order = await createSalesOrderFromQuote({
          customer: doc.customer,
          quote: doc.id,
          ordered_at: isoDay(),
          notes: doc.notes || '',
        });
        return `Commande ${order.number} créée.`;
      }
    );
  const deliver = () =>
    confirm(
      'Livrer tout le reste ?',
      `${doc.number} : le stock et les effectifs seront diminués.`,
      'Livrer',
      'deliveries',
      async () => {
        const note = await deliverSalesOrder(doc.id, { auto_confirm: true });
        return `Livraison ${note.number || ''} enregistrée.`;
      }
    );
  const invoice = () =>
    confirm(
      'Créer la facture ?',
      `${doc.number} : ${formatFcfa(doc.total_xof)} FCFA`,
      'Facturer',
      'orders',
      async () => {
        const inv = await createInvoiceFromSalesOrder(doc.id, { tax_xof: '0' });
        return `Facture ${inv.number} créée, visible dans Factures.`;
      }
    );

  let footer: React.ReactNode = null;
  if (sells && isQuote && isOpenQuote(doc)) {
    footer = <PrimaryButton label="Passer en commande" onPress={convert} busy={busy} />;
  } else if (sells && deliverable && billable) {
    footer = (
      <Pair>
        <GhostButton label="Facturer" onPress={invoice} disabled={busy} />
        <PrimaryButton label="Livrer" onPress={deliver} busy={busy} />
      </Pair>
    );
  } else if (sells && deliverable) {
    footer = <PrimaryButton label="Livrer" onPress={deliver} busy={busy} />;
  } else if (sells && billable) {
    footer = <PrimaryButton label="Facturer" onPress={invoice} busy={busy} />;
  }

  return (
    <FormPage footer={footer}>
      <TotalCard
        label={[doc.number, customer].filter(Boolean).join(' · ')}
        amount={Number(doc.total_xof || 0)}
        note={status.label}
      />
      <SectionHead title="Articles" />
      <ListCard empty="Aucun article.">
        {(doc.items || []).map((i: any) => {
          const ordered = Number(i.quantity_ordered ?? i.quantity);
          return (
            <ListRow
              key={i.id}
              icon="box"
              tone="neutral"
              title={i.description}
              subtitle={[
                `${ordered} ${i.unit || ''} × ${formatFcfa(i.unit_price_xof)} FCFA`,
                isQuote ? '' : `livré ${Number(i.quantity_delivered || 0)}`,
              ]
                .filter(Boolean)
                .join(' · ')}
              value={formatFcfa(i.line_total_xof)}
            />
          );
        })}
      </ListCard>
      {isQuote ? (
        <InfoCard
          rows={[
            ['Date', frDay(doc.quoted_at)],
            ['Valable jusqu’au', frDay(doc.valid_until)],
            ['Remarque', doc.notes],
          ]}
        />
      ) : (
        <>
          <SectionHead title="Circuit" />
          <ListCard>
            <ListRow
              icon="check"
              title="Commande"
              subtitle={`Le ${frDay(doc.ordered_at)}`}
            />
            <ListRow
              icon="truck"
              tone={doc.status === 'DELIVERED' ? 'ok' : 'warn'}
              title="Livraison"
              subtitle={
                doc.status === 'DELIVERED'
                  ? 'Terminée'
                  : doc.status === 'PARTIALLY_DELIVERED'
                    ? 'Partielle'
                    : 'À faire'
              }
            />
            <ListRow
              icon="file"
              tone={invoiced ? 'ok' : 'neutral'}
              title="Facture"
              subtitle={invoiced ? 'Créée' : 'Pas encore créée'}
            />
            <ListRow
              icon="wallet"
              tone="neutral"
              title="Encaissement"
              subtitle="Par le gérant"
            />
          </ListCard>
        </>
      )}
    </FormPage>
  );
}

type Line = {
  description: string;
  quantity: string;
  unit: string;
  unit_price_xof: string;
  product: string | null;
  animal: string | null;
  batch: string | null;
};

/** Devis à plusieurs articles : catalogue, animaux, lots ou saisie libre. */
export function QuoteFormScreen({ navigation, route }: any) {
  const [customers, setCustomers] = useState<Option[]>([]);
  const [customerId, setCustomerId] = useState(route?.params?.customerId || '');
  const [sources, setSources] = useState<(Option & { line: Partial<Line> })[]>([]);
  const [sourceKey, setSourceKey] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('unité');
  const [price, setPrice] = useState('');
  const [lines, setLines] = useState<Line[]>([]);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const [clients, both, products, animals, batches] = await Promise.all([
          fetchPartners('CLIENT').catch(() => []),
          fetchPartners('CLIENT_SUPPLIER').catch(() => []),
          fetchCatalogProducts().catch(() => []),
          fetchAnimalsOnline().catch(() => []),
          getCachedBatches().catch(() => []),
        ]);
        setCustomers(
          [...clients, ...both].map((c) => ({
            key: c.id,
            label: c.name,
            hint: c.phone || c.city,
          }))
        );
        setSources([
          ...products.map((p) => ({
            key: `p${p.id}`,
            label: p.name,
            hint: `Catalogue · ${formatFcfa(p.sale_price_xof)} FCFA`,
            line: {
              description: p.name,
              unit: p.unit || 'unité',
              unit_price_xof:
                p.sale_price_xof != null
                  ? String(Math.round(Number(p.sale_price_xof)))
                  : '',
              product: p.id,
            },
          })),
          ...(batches as any[])
            .filter((b) => b.status === 'ACTIVE')
            .map((b) => ({
              key: `b${b.id}`,
              label: `Lot ${b.code} · ${b.name}`,
              hint: `${b.current_count} têtes`,
              line: {
                description: `Lot ${b.code} · ${b.name}`,
                unit: 'tête',
                batch: b.id,
              },
            })),
          ...(animals as any[])
            .filter((a) => ['ACTIVE', 'QUARANTINE'].includes(a.status))
            .map((a) => {
              const label = a.name ? `${a.internal_id} · ${a.name}` : a.internal_id;
              return {
                key: `a${a.id}`,
                label,
                hint: 'Animal',
                line: { description: label, unit: 'tête', animal: a.id },
              };
            }),
        ]);
      })();
    }, [])
  );

  const pick = (key: string) => {
    setSourceKey(key);
    const line = sources.find((s) => s.key === key)?.line;
    if (!line) return;
    setDescription(line.description || '');
    setUnit(line.unit || 'unité');
    setPrice(line.unit_price_xof || '');
    if (line.animal) setQuantity('1');
  };

  /** Article en cours de saisie, ou null s'il est incomplet. */
  const current = (): Line | null => {
    const qty = Number(quantity.replace(',', '.'));
    if (!description.trim() || !qty || qty <= 0 || !Number(price)) return null;
    const from = sources.find((s) => s.key === sourceKey)?.line;
    return {
      description: description.trim(),
      quantity: String(qty),
      unit: unit.trim() || 'unité',
      unit_price_xof: price,
      product: from?.product || null,
      animal: from?.animal || null,
      batch: from?.batch || null,
    };
  };

  const addLine = () => {
    const line = current();
    if (!line) {
      Alert.alert('Article incomplet', 'Indiquez l’article, la quantité et le prix.');
      return;
    }
    setLines((prev) => [...prev, line]);
    setSourceKey('');
    setDescription('');
    setQuantity('1');
    setUnit('unité');
    setPrice('');
  };

  const pending = current();
  const all = pending ? [...lines, pending] : lines;
  const total = all.reduce(
    (s, l) => s + Number(l.quantity) * Number(l.unit_price_xof),
    0
  );

  const save = async () => {
    if (!customerId) {
      Alert.alert('Client manquant', 'Choisissez un client.');
      return;
    }
    if (!all.length || (description.trim() && !pending)) {
      Alert.alert('Article incomplet', 'Indiquez l’article, la quantité et le prix.');
      return;
    }
    setBusy(true);
    try {
      const quote = await createSalesQuote({
        customer: customerId,
        quoted_at: isoDay(),
        status: 'SENT',
        notes: notes.trim(),
        items: all,
      });
      Alert.alert(
        'Devis créé',
        `${quote.number} : vous pouvez le passer en commande.`
      );
      navigation.navigate('Main', { screen: 'Sales', params: { tab: 'quotes' } }, { pop: true });
    } catch (e: any) {
      Alert.alert('Devis non créé', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormPage
      footer={<PrimaryButton label="Créer le devis" onPress={save} busy={busy} />}
    >
      <SelectField
        label="Client"
        value={customerId}
        onChange={setCustomerId}
        options={customers}
        empty="Aucun client. Créez-en un dans Clients."
      />
      {lines.length > 0 && (
        <>
          <SectionHead title="Articles du devis" />
          <ListCard>
            {lines.map((l, n) => (
              <ListRow
                key={n}
                icon="x"
                tone="neutral"
                title={l.description}
                subtitle={`${l.quantity} ${l.unit} × ${formatFcfa(l.unit_price_xof)} · toucher pour retirer`}
                value={formatFcfa(Number(l.quantity) * Number(l.unit_price_xof))}
                onPress={() => setLines((prev) => prev.filter((_, i) => i !== n))}
              />
            ))}
          </ListCard>
        </>
      )}
      <SectionHead title={lines.length ? 'Autre article' : 'Article'} />
      <SelectField
        label="Catalogue, lot ou animal"
        value={sourceKey}
        onChange={pick}
        clearLabel="Saisie libre"
        options={sources}
      />
      <TextBox
        label="Description"
        value={description}
        onChangeText={setDescription}
        placeholder="Ex. Plateaux d’œufs moyens"
      />
      <Stepper label="Quantité" value={quantity} onChange={setQuantity} min={1} />
      <Pair>
        <TextBox label="Unité" value={unit} onChangeText={setUnit} />
        <TextBox
          label="Prix unitaire (FCFA)"
          value={price}
          onChangeText={(t) => setPrice(t.replace(/\D/g, ''))}
          keyboardType="number-pad"
        />
      </Pair>
      <GhostButton label="Ajouter un autre article" onPress={addLine} />
      <TextBox label="Remarque" value={notes} onChangeText={setNotes} />
      <TotalCard label="Total du devis" amount={total} />
    </FormPage>
  );
}
