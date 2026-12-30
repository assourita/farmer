import React, { useCallback, useState } from 'react';
import { Alert, Linking } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  fetchCashAccounts,
  fetchCatalogProducts,
  fetchPartners,
  fetchSalesOrders,
} from '../api';
import { Banner, formatFcfa, ListCard, ListRow, Pill, SectionHead, Segmented } from '../blocks';
import { QuantityField } from '../components/QuantityField';
import { ChipRow, DayPicker, FormPage, frDay, InfoCard, isoDay, Pair, SelectField, TextBox } from '../form';
import { PAY_METHODS } from '../labels';
import {
  createMission,
  fetchCouriers,
  fetchMissions,
  missionAction,
  missionAmount,
  missionTone,
  qty,
  toNumber,
} from '../operations';
import { useShell } from '../shell/ShellContext';
import { getEggsPerTray } from '../sync';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';

type Tab = 'check' | 'open' | 'done';
const TAB: Record<Tab, string[]> = {
  check: ['DELIVERED'],
  open: ['ASSIGNED', 'PICKED_UP'],
  done: ['CLOSED', 'CANCELLED'],
};
const label = (m: any) => (m.status === 'DELIVERED' ? 'À vérifier' : m.status_label);

/** Livraisons du coursier : le gérant assigne et clôture, le propriétaire consulte. */
export function DeliveriesScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const [rows, setRows] = useState<any[]>([]);
  const [tab, setTab] = useState<Tab | null>(null);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    setBusy(true);
    try {
      const list = await fetchMissions();
      setRows(list);
      setError('');
      setTab((prev) => prev ?? (list.some((m) => m.status === 'DELIVERED') ? 'check' : 'open'));
    } catch (e: any) {
      setError(e?.message || 'Chargement impossible');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const current = tab ?? 'open';
  const count = (t: Tab) => {
    const n = rows.filter((m) => TAB[t].includes(m.status)).length;
    return n && t !== 'done' ? ` (${n})` : '';
  };
  return (
    <FormPage
      busy={busy}
      onRefresh={refresh}
      footer={
        roleCode === 'FARM_MANAGER' ? (
          <PrimaryButton label="Nouvelle livraison" onPress={() => navigation.navigate('DeliveryForm')} disabled={!online} />
        ) : undefined
      }
    >
      <Segmented
        options={[
          { key: 'check', label: `À vérifier${count('check')}` },
          { key: 'open', label: `En cours${count('open')}` },
          { key: 'done', label: 'Terminées' },
        ]}
        value={current}
        onChange={setTab}
      />
      {!online && <Banner icon="wifiOff" tone="warn" text="Le suivi des livraisons demande du réseau." />}
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      <ListCard empty={busy ? 'Chargement…' : 'Aucune livraison ici.'}>
        {rows
          .filter((m) => TAB[current].includes(m.status))
          .map((m) => (
            <ListRow
              key={m.id}
              icon={m.has_incident ? 'alert' : 'truck'}
              tone={m.has_incident ? 'danger' : missionTone[m.status]}
              title={m.customer_name}
              subtitle={`${m.courier_name} · ${frDay(m.scheduled_for)} · ${formatFcfa(missionAmount(m))} FCFA`}
              pill={label(m)}
              pillTone={missionTone[m.status]}
              onPress={() => navigation.navigate('DeliveryDetail', { mission: m })}
            />
          ))}
      </ListCard>
    </FormPage>
  );
}

/** Détail d’une livraison, puis vérification et clôture par le gérant. */
export function DeliveryDetailScreen({ navigation, route }: any) {
  const m = route.params.mission;
  const { roleCode } = useShell();
  const manages = roleCode === 'FARM_MANAGER';
  const [perTray, setPerTray] = useState(0);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [closing, setClosing] = useState(false);
  const [lines, setLines] = useState<{ line: any; delivered: number; lost: number }[]>(() =>
    m.lines.map((line: any) => ({
      line,
      delivered: Number(line.quantity_delivered),
      lost: Number(line.quantity_lost),
    }))
  );
  const [cash, setCash] = useState(String(Number(m.cash_collected_xof) || ''));
  const [method, setMethod] = useState('CASH');
  const [accountId, setAccountId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    void getEggsPerTray().then(setPerTray);
    if (!manages || m.status !== 'DELIVERED') return;
    void fetchCashAccounts()
      .then((list) => {
        setAccounts(list);
        setAccountId(list[0]?.id ?? '');
      })
      .catch(() => null);
  }, [manages, m.status]);

  const act = async (action: 'close' | 'cancel', payload: Record<string, unknown>) => {
    setBusy(true);
    try {
      await missionAction(m.id, action, payload);
      navigation.goBack();
      Alert.alert(
        action === 'close' ? 'Livraison clôturée' : 'Livraison annulée',
        action === 'close' ? 'Retours remis en stock, vente enregistrée.' : m.number
      );
    } catch (e: any) {
      Alert.alert('Opération refusée', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    if (lines.some((l) => Number(l.line.quantity_picked_up) < l.delivered + l.lost)) {
      Alert.alert('Quantités', 'Livré et perdu dépassent la quantité enlevée.');
      return;
    }
    void act('close', {
      lines: lines.map((l) => ({
        id: l.line.id,
        quantity_delivered: l.delivered,
        quantity_lost: l.lost,
        loss_reason: l.line.loss_reason,
      })),
      cash_received_xof: toNumber(cash),
      method,
      cash_account: accountId || null,
      note: note.trim(),
    });
  };

  const cancel = () =>
    Alert.alert('Annuler cette livraison ?', `${m.number} · ${m.customer_name}`, [
      { text: 'Non', style: 'cancel' },
      { text: 'Annuler la livraison', style: 'destructive', onPress: () => void act('cancel', { note: '' }) },
    ]);

  if (!perTray) return null;
  const set = (i: number, patch: object) =>
    setLines((list) => list.map((l, n) => (n === i ? { ...l, ...patch } : l)));

  let footer: React.ReactNode;
  if (manages && m.status === 'DELIVERED') {
    footer = closing ? (
      <Pair>
        <GhostButton label="Retour" onPress={() => setClosing(false)} />
        <PrimaryButton label="Clôturer" onPress={close} busy={busy} />
      </Pair>
    ) : (
      <PrimaryButton label="Vérifier et clôturer" onPress={() => setClosing(true)} />
    );
  } else if (manages && m.status === 'ASSIGNED') {
    footer = <GhostButton label="Annuler la livraison" tone="danger" onPress={cancel} disabled={busy} />;
  }

  return (
    <FormPage footer={footer}>
      <Pill label={label(m)} tone={missionTone[m.status]} />
      <InfoCard
        rows={[
          ['Livraison', m.number],
          ['Client', m.customer_name],
          ['Coursier', m.courier_name],
          ['Prévue le', frDay(m.scheduled_for)],
          ['Adresse', m.address],
          ['Reçu par', m.receiver_name],
          ['Argent encaissé', Number(m.cash_collected_xof) ? `${formatFcfa(m.cash_collected_xof)} FCFA` : ''],
          ['Facture', m.invoice_number],
          ['Clôturée par', m.closed_by_name],
        ]}
      />
      {closing ? (
        <>
          {lines.map((l, i) => (
            <React.Fragment key={l.line.id}>
              <SectionHead title={l.line.label} />
              <QuantityField label="Livré" line={l.line} perTray={perTray} value={l.delivered} onChange={(delivered) => set(i, { delivered })} />
              <QuantityField label="Perdu" line={l.line} perTray={perTray} value={l.lost} onChange={(lost) => set(i, { lost })} />
              <InfoCard
                rows={[
                  ['Enlevé', qty(l.line.quantity_picked_up, l.line, perTray)],
                  [
                    'Retour en stock',
                    qty(Number(l.line.quantity_picked_up) - l.delivered - l.lost, l.line, perTray),
                    Number(l.line.quantity_picked_up) < l.delivered + l.lost ? colors.danger : undefined,
                  ],
                ]}
              />
            </React.Fragment>
          ))}
          <TextBox label="Argent reçu du coursier (FCFA)" keyboardType="number-pad" value={cash} onChangeText={setCash} />
          {toNumber(cash) > 0 && (
            <>
              <ChipRow label="Moyen" options={PAY_METHODS} value={method} onChange={setMethod} />
              <SelectField label="Compte crédité" value={accountId} onChange={setAccountId} options={accounts.map((a) => ({ key: a.id, label: a.name }))} />
            </>
          )}
          <TextBox label="Observation (facultatif)" value={note} onChangeText={setNote} multiline />
        </>
      ) : (
        <>
          <SectionHead title="Produits" />
          <ListCard>
            {m.lines.map((l: any) => (
              <ListRow
                key={l.id}
                icon={l.product_type === 'EGGS' ? 'egg' : 'box'}
                lines={5}
                title={l.label}
                subtitle={[
                  `Prévu ${qty(l.quantity_planned, l, perTray)}`,
                  Number(l.quantity_picked_up) ? `enlevé ${qty(l.quantity_picked_up, l, perTray)}` : '',
                  Number(l.quantity_returned) ? `rapporté ${qty(l.quantity_returned, l, perTray)}` : '',
                  Number(l.quantity_lost) ? `perdu ${qty(l.quantity_lost, l, perTray)} (${l.loss_reason})` : '',
                ]
                  .filter(Boolean)
                  .join(', ')}
                value={['DELIVERED', 'CLOSED'].includes(m.status) ? qty(l.quantity_delivered, l, perTray) : undefined}
              />
            ))}
          </ListCard>
          <SectionHead title="Suivi" />
          <ListCard>
            {m.events.map((e: any) => (
              <ListRow
                key={e.id}
                icon={e.kind === 'INCIDENT' ? 'alert' : 'check'}
                lines={6}
                tone={e.kind === 'INCIDENT' ? 'danger' : 'ok'}
                title={e.kind_label}
                subtitle={[`${frDay(e.happened_at)} à ${localTime(e.happened_at)} · ${e.user_name}`, e.note].filter(Boolean).join('\n')}
                onPress={e.photo ? () => void Linking.openURL(e.photo) : undefined}
                pill={e.photo ? 'Photo' : undefined}
                pillTone="info"
              />
            ))}
          </ListCard>
        </>
      )}
    </FormPage>
  );
}

export function localTime(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

type Draft = { product: string; quantity: number; price: string };
const NEW_LINE: Draft = { product: '', quantity: 0, price: '' };

/** Le gérant confie une livraison au coursier. */
export function DeliveryFormScreen({ navigation }: any) {
  const [perTray, setPerTray] = useState(0);
  const [couriers, setCouriers] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [courier, setCourier] = useState('');
  const [order, setOrder] = useState('');
  const [customer, setCustomer] = useState('');
  const [day, setDay] = useState(isoDay());
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [instructions, setInstructions] = useState('');
  const [lines, setLines] = useState<Draft[]>([NEW_LINE]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    void (async () => {
      setPerTray(await getEggsPerTray());
      try {
        const [c, p, cat, so] = await Promise.all([
          fetchCouriers(),
          fetchPartners(),
          fetchCatalogProducts(),
          fetchSalesOrders().catch(() => []),
        ]);
        setCouriers(c);
        setCourier(c[0]?.id ?? '');
        setCustomers(p.filter((x: any) => ['CLIENT', 'CLIENT_SUPPLIER'].includes(x.partner_type)));
        setProducts(
          cat.filter((x: any) => x.is_active !== false && !['ANIMAL', 'ANIMAL_BATCH', 'SERVICE'].includes(x.product_type))
        );
        setOrders(so.filter((o: any) => !['DELIVERED', 'CANCELLED', 'DRAFT'].includes(o.status)));
      } catch (e: any) {
        setError(e?.message || 'Chargement impossible');
      }
    })();
  }, []);

  const set = (i: number, patch: Partial<Draft>) =>
    setLines((list) => list.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  const product = (id: string) => products.find((p) => p.id === id);
  const total = lines.reduce((s, l) => s + l.quantity * toNumber(l.price), 0);

  const pickCustomer = (id: string) => {
    const c = customers.find((x) => x.id === id);
    setCustomer(id);
    setAddress(c?.address || c?.city || '');
    setPhone(c?.phone || '');
  };

  const save = async () => {
    if (!courier) return Alert.alert('Coursier', 'Le propriétaire doit d’abord créer le compte du coursier.');
    if (!order && (!customer || lines.some((l) => !l.product || l.quantity <= 0))) {
      return Alert.alert('À compléter', 'Choisissez le client, les produits et les quantités.');
    }
    setBusy(true);
    try {
      const m = await createMission({
        courier,
        scheduled_for: day || isoDay(),
        address: address.trim(),
        contact_phone: phone.trim(),
        instructions: instructions.trim(),
        ...(order
          ? { sales_order: order }
          : {
              customer,
              lines: lines.map((l) => ({
                product: l.product,
                quantity: l.quantity,
                unit_price_xof: toNumber(l.price),
              })),
            }),
      });
      navigation.goBack();
      Alert.alert('Livraison confiée', `${m.number} · ${m.courier_name}`);
    } catch (e: any) {
      Alert.alert('Livraison non créée', e?.message || 'Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  if (!perTray) return null;
  return (
    <FormPage footer={<PrimaryButton label="Confier la livraison" onPress={save} busy={busy} />}>
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      <SelectField
        label="Coursier"
        value={courier}
        onChange={setCourier}
        options={couriers.map((c) => ({ key: c.id, label: c.name }))}
        empty="Aucun coursier. Le propriétaire crée son compte."
      />
      {orders.length > 0 && (
        <SelectField
          label="Commande à livrer"
          value={order}
          onChange={setOrder}
          clearLabel="Sans commande"
          options={orders.map((o) => ({ key: o.id, label: [o.number, o.customer_name].filter(Boolean).join(' · ') }))}
        />
      )}
      {!order && (
        <>
          <SelectField
            label="Client"
            value={customer}
            onChange={pickCustomer}
            options={customers.map((c) => ({ key: c.id, label: c.name }))}
            empty="Aucun client enregistré."
          />
          {lines.map((l, i) => {
            const p = product(l.product);
            return (
              <React.Fragment key={i}>
                <SelectField
                  label={lines.length > 1 ? `Produit ${i + 1}` : 'Produit'}
                  value={l.product}
                  onChange={(id) => set(i, { product: id, quantity: 0, price: String(Number(product(id)?.sale_price_xof || 0)) })}
                  options={products.map((x) => ({ key: x.id, label: x.name }))}
                />
                {!!p && (
                  <>
                    <QuantityField key={p.id} label="Quantité" line={p} perTray={perTray} value={l.quantity} onChange={(quantity) => set(i, { quantity })} />
                    <TextBox
                      label={p.product_type === 'EGGS' ? 'Prix d’un œuf (FCFA)' : `Prix (FCFA par ${p.unit || 'unité'})`}
                      keyboardType="decimal-pad"
                      value={l.price}
                      onChangeText={(price) => set(i, { price })}
                    />
                  </>
                )}
              </React.Fragment>
            );
          })}
          <GhostButton label="Ajouter un produit" onPress={() => setLines((l) => [...l, NEW_LINE])} />
          {total > 0 && <InfoCard rows={[['Total', `${formatFcfa(total)} FCFA`]]} />}
        </>
      )}
      <DayPicker label="Jour de livraison" value={day} onChange={setDay} days={[0, 1, 2]} />
      <TextBox label="Adresse de livraison" placeholder="Quartier, repère" value={address} onChangeText={setAddress} />
      <TextBox label="Téléphone du client" keyboardType="phone-pad" value={phone} onChangeText={setPhone} />
      <TextBox label="Consignes" placeholder="Ex. Encaisser à la livraison" value={instructions} onChangeText={setInstructions} multiline />
    </FormPage>
  );
}
