import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  Alert,
  Pressable,
  ScrollView,
  TextInput,
  RefreshControl,
} from 'react-native';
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
import { getCachedBatches } from '../sync';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
  StatTile,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type TabId = 'devis' | 'commandes' | 'livraisons';

function today() {
  return new Date().toISOString().slice(0, 10);
}

function remainingDeliver(order: any) {
  return (order.items || []).filter(
    (i: any) =>
      Number(i.quantity_ordered || 0) > Number(i.quantity_delivered || 0)
  ).length;
}

function formatXof(raw?: string | number | null) {
  const n = Number(raw || 0);
  if (!Number.isFinite(n)) return '0';
  return `${n.toLocaleString('fr-FR')} F`;
}

export function SalesScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode || 'SALES');
  // OWNER / ACCOUNTANT : lecture ; SALES / GÉRANT : écriture
  const canWrite = roleCode === 'SALES' || roleCode === 'FARM_MANAGER';

  const [tab, setTab] = useState<TabId>('commandes');
  const [quotes, setQuotes] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [deliveries, setDeliveries] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [animals, setAnimals] = useState<any[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [invoicedOrderIds, setInvoicedOrderIds] = useState<Set<string>>(
    new Set()
  );
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const [customerId, setCustomerId] = useState('');
  const [productId, setProductId] = useState('');
  const [animalId, setAnimalId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('unité');
  const [price, setPrice] = useState('');
  const [notes, setNotes] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setError('Ventes en ligne uniquement.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const [
        quoteList,
        orderList,
        deliveryList,
        clients,
        both,
        productList,
        animalList,
        batchList,
        invoices,
      ] = await Promise.all([
        fetchSalesQuotes().catch(() => []),
        fetchSalesOrders(),
        fetchDeliveries().catch(() => []),
        fetchPartners('CLIENT'),
        fetchPartners('CLIENT_SUPPLIER').catch(() => []),
        fetchCatalogProducts().catch(() => []),
        fetchAnimalsOnline().catch(() => []),
        getCachedBatches().catch(() => []),
        fetchInvoices('CUSTOMER').catch(() => []),
      ]);
      setQuotes(quoteList);
      setOrders(orderList);
      setDeliveries(deliveryList);
      setProducts(productList);
      setAnimals(
        animalList.filter((a: any) =>
          ['ACTIVE', 'QUARANTINE'].includes(a.status)
        )
      );
      setBatches(
        (batchList as any[]).filter((b) => b.status === 'ACTIVE')
      );
      const map = new Map<string, any>();
      [...clients, ...both].forEach((p) => map.set(p.id, p));
      const list = [...map.values()];
      setCustomers(list);
      setCustomerId((prev) => prev || (list[0]?.id ?? ''));
      const ids = new Set(
        invoices
          .filter((i: any) => i.sales_order)
          .map((i: any) => String(i.sales_order))
      );
      setInvoicedOrderIds(ids);
    } catch (e: any) {
      setError(e?.message || 'Chargement ventes impossible');
    } finally {
      setBusy(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const openQuotes = useMemo(
    () =>
      quotes.filter(
        (q) => !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status)
      ).length,
    [quotes]
  );

  const pickProduct = (id: string) => {
    setProductId(id);
    setAnimalId('');
    setBatchId('');
    const p = products.find((x) => x.id === id);
    if (!p) return;
    setDescription(p.name || '');
    setUnit(p.unit || 'unité');
    setPrice(p.sale_price_xof != null ? String(p.sale_price_xof) : '');
  };

  const pickAnimal = (id: string) => {
    setAnimalId(id);
    setProductId('');
    setBatchId('');
    const a = animals.find((x) => x.id === id);
    if (!a) return;
    setDescription(
      a.name ? `${a.internal_id} · ${a.name}` : a.internal_id || ''
    );
    setQuantity('1');
    setUnit('tête');
  };

  const pickBatch = (id: string) => {
    setBatchId(id);
    setProductId('');
    setAnimalId('');
    const b = batches.find((x) => x.id === id);
    if (!b) return;
    setDescription(`Lot ${b.code} — ${b.name}`);
    setUnit('tête');
  };

  const createQuoteOnly = async () => {
    if (!canWrite) return;
    if (!online) {
      Alert.alert('En ligne requis', 'Les devis se créent en ligne.');
      return;
    }
    if (!customerId || !description.trim() || !price.trim()) {
      Alert.alert(
        'Champs requis',
        'Client, description et prix sont obligatoires.'
      );
      return;
    }
    setBusy(true);
    try {
      const quote = await createSalesQuote({
        customer: customerId,
        quoted_at: today(),
        status: 'SENT',
        notes: notes.trim(),
        items: [
          {
            description: description.trim(),
            quantity: quantity.trim() || '1',
            unit: unit.trim() || 'unité',
            unit_price_xof: price.trim(),
            product: productId || null,
            animal: animalId || null,
            batch: batchId || null,
          },
        ],
      });
      setOpen(false);
      setDescription('');
      setQuantity('1');
      setPrice('');
      setNotes('');
      setProductId('');
      setAnimalId('');
      setBatchId('');
      setTab('devis');
      await refresh();
      Alert.alert('Devis créé', `${quote.number} — convertissez-le en commande.`);
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Création devis échouée');
    } finally {
      setBusy(false);
    }
  };

  const convert = (quote: any) => {
    if (!canWrite || !online) {
      Alert.alert('En ligne requis', 'Conversion impossible hors ligne.');
      return;
    }
    Alert.alert(
      'Convertir',
      `${quote.number} → commande confirmée ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'OK',
          onPress: async () => {
            setBusy(true);
            try {
              const order = await createSalesOrderFromQuote({
                customer: quote.customer,
                quote: quote.id,
                ordered_at: today(),
                notes: quote.notes || '',
              });
              setTab('commandes');
              await refresh();
              Alert.alert(
                'Commande créée',
                `${order.number} — ${formatXof(order.total_xof)}`
              );
            } catch (e: any) {
              Alert.alert('Erreur', e?.message || 'Conversion refusée');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const deliver = (order: any) => {
    if (!canWrite || !online) {
      Alert.alert('En ligne requis', 'Livraison impossible hors ligne.');
      return;
    }
    Alert.alert(
      'Livrer',
      `${order.number} — livrer le reste (${remainingDeliver(order)} ligne(s)) ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'OK',
          onPress: async () => {
            setBusy(true);
            try {
              const dn = await deliverSalesOrder(order.id, {
                auto_confirm: true,
              });
              setTab('livraisons');
              await refresh();
              Alert.alert('Livraison OK', dn.number || 'Bon de livraison créé');
            } catch (e: any) {
              Alert.alert('Erreur', e?.message || 'Livraison échouée');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  const invoice = (order: any) => {
    if (!canWrite || !online) {
      Alert.alert('En ligne requis', 'Facturation impossible hors ligne.');
      return;
    }
    if (invoicedOrderIds.has(order.id)) {
      Alert.alert('Déjà facturée', 'Cette commande a déjà une facture.');
      return;
    }
    Alert.alert('Facturer', `${order.number} — créer la facture client ?`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'OK',
        onPress: async () => {
          setBusy(true);
          try {
            const inv = await createInvoiceFromSalesOrder(order.id, {
              tax_xof: '0',
            });
            await refresh();
            Alert.alert(
              'Facture créée',
              `${inv.number} — ${formatXof(inv.total_xof)} (onglet Factures)`
            );
          } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Facturation échouée');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const customerName = (id?: string) =>
    customers.find((c) => c.id === id)?.name || (id ? id.slice(0, 8) : '—');

  const listData =
    tab === 'devis' ? quotes : tab === 'commandes' ? orders : deliveries;

  return (
    <View style={styles.container}>

{!!error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.stats}>
        <StatTile
          label="Devis ouverts"
          value={openQuotes}
          onPress={() => setTab('devis')}
        />
        <StatTile
          label="Commandes"
          value={orders.length}
          onPress={() => setTab('commandes')}
        />
        <StatTile
          label="Livraisons"
          value={deliveries.length}
          onPress={() => setTab('livraisons')}
        />
      </View>

<ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabs}
      >
        {(
          [
            { id: 'devis' as TabId, label: 'Devis' },
            { id: 'commandes' as TabId, label: 'Commandes' },
            { id: 'livraisons' as TabId, label: 'Livraisons' },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.id}
            style={[styles.chip, tab === t.id && styles.chipOn]}
            onPress={() => setTab(t.id)}
          >
            <Text style={[styles.chipText, tab === t.id && styles.chipTextOn]}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {canWrite && (
        <PrimaryButton
          label="+ Nouveau devis"
          onPress={() => setOpen(true)}
          disabled={!online || !customers.length}
        />
      )}

      <FlatList
        style={{ marginTop: 12, flex: 1 }}
        data={listData}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {tab === 'devis'
              ? 'Aucun devis.'
              : tab === 'commandes'
                ? 'Aucune commande.'
                : 'Aucune livraison.'}
          </Text>
        }
        renderItem={({ item }) => {
          if (tab === 'devis') {
            const canConvert =
              canWrite &&
              !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(item.status);
            return (
              <Pressable
                style={styles.card}
                onPress={() =>
                  Alert.alert(
                    item.number,
                    `${customerName(item.customer)}\n${formatXof(item.total_xof)}\nStatut : ${item.status}\n${(item.quoted_at || '').slice(0, 10)}`
                  )
                }
              >
                <View style={styles.row}>
                  <Text style={styles.title}>{item.number}</Text>
                  <Badge
                    label={item.status}
                    tone={item.status === 'CONVERTED' ? 'ok' : 'warn'}
                  />
                </View>
                <Text style={styles.sub}>
                  {customerName(item.customer)} · {formatXof(item.total_xof)} ·{' '}
                  {(item.quoted_at || '').slice(0, 10)}
                </Text>
                {canConvert && (
                  <Pressable
                    style={styles.actionBtn}
                    onPress={() => convert(item)}
                    disabled={busy}
                  >
                    <Text style={styles.actionText}>→ Commande</Text>
                  </Pressable>
                )}
              </Pressable>
            );
          }
          if (tab === 'livraisons') {
            return (
              <Pressable
                style={styles.card}
                onPress={() =>
                  Alert.alert(
                    item.number,
                    `Livraison\n${(item.delivered_at || item.created_at || '').slice(0, 10)}${item.sales_order_number ? `\nCmd ${item.sales_order_number}` : ''}`
                  )
                }
              >
                <View style={styles.row}>
                  <Text style={styles.title}>{item.number}</Text>
                  <Badge label={item.status || 'OK'} tone="ok" />
                </View>
                <Text style={styles.sub}>
                  {(item.delivered_at || item.created_at || '').slice(0, 10)}
                  {item.sales_order_number
                    ? ` · cmd ${item.sales_order_number}`
                    : ''}
                </Text>
              </Pressable>
            );
          }
          const canDeliver =
            canWrite &&
            ['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(item.status) &&
            remainingDeliver(item) > 0;
          const canInvoice =
            canWrite &&
            item.status !== 'CANCELLED' &&
            item.status !== 'DRAFT' &&
            !invoicedOrderIds.has(item.id);
          return (
            <Pressable
              style={styles.card}
              onPress={() =>
                Alert.alert(
                  item.number,
                  `${customerName(item.customer)}\n${formatXof(item.total_xof)}\nStatut : ${item.status}\n${item.ordered_at || ''}`
                )
              }
            >
              <View style={styles.row}>
                <Text style={styles.title}>{item.number}</Text>
                <Badge
                  label={item.status}
                  tone={
                    item.status === 'DELIVERED'
                      ? 'ok'
                      : item.status === 'CANCELLED'
                        ? 'danger'
                        : 'warn'
                  }
                />
              </View>
              <Text style={styles.sub}>
                {customerName(item.customer)} · {formatXof(item.total_xof)} ·{' '}
                {item.ordered_at}
                {canDeliver
                  ? ` · reste ${remainingDeliver(item)} ligne(s)`
                  : ''}
                {invoicedOrderIds.has(item.id) ? ' · facturée' : ''}
              </Text>
              {(canDeliver || canInvoice) && (
                <View style={styles.actions}>
                  {canDeliver && (
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => deliver(item)}
                      disabled={busy}
                    >
                      <Text style={styles.actionText}>Livrer</Text>
                    </Pressable>
                  )}
                  {canInvoice && (
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() => invoice(item)}
                      disabled={busy}
                    >
                      <Text style={styles.actionText}>Facturer</Text>
                    </Pressable>
                  )}
                </View>
              )}
            </Pressable>
          );
        }}
      />

      <KeyboardModalShell visible={open} onClose={() => setOpen(false)}>
              <Text style={styles.sheetTitle}>Nouveau devis</Text>
              <Text style={styles.hint}>
                Créez le devis, puis convertissez-le en commande.
              </Text>

              <Text style={styles.label}>Client *</Text>
              {customers.map((c) => (
                <Pressable
                  key={c.id}
                  style={[styles.chip, customerId === c.id && styles.chipOn]}
                  onPress={() => setCustomerId(c.id)}
                >
                  <Text style={styles.chipText}>{c.name}</Text>
                </Pressable>
              ))}

              {products.length > 0 && (
                <>
                  <Text style={styles.label}>Produit catalogue</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {products.slice(0, 40).map((p) => (
                      <Pressable
                        key={p.id}
                        style={[
                          styles.chip,
                          productId === p.id && styles.chipOn,
                        ]}
                        onPress={() => pickProduct(p.id)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            productId === p.id && styles.chipTextOn,
                          ]}
                        >
                          {p.name}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              )}

              {animals.length > 0 && (
                <>
                  <Text style={styles.label}>Animal</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {animals.slice(0, 40).map((a) => (
                      <Pressable
                        key={a.id}
                        style={[
                          styles.chip,
                          animalId === a.id && styles.chipOn,
                        ]}
                        onPress={() => pickAnimal(a.id)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            animalId === a.id && styles.chipTextOn,
                          ]}
                        >
                          {a.internal_id}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              )}

              {batches.length > 0 && (
                <>
                  <Text style={styles.label}>Lot</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                    {batches.slice(0, 40).map((b) => (
                      <Pressable
                        key={b.id}
                        style={[styles.chip, batchId === b.id && styles.chipOn]}
                        onPress={() => pickBatch(b.id)}
                      >
                        <Text
                          style={[
                            styles.chipText,
                            batchId === b.id && styles.chipTextOn,
                          ]}
                        >
                          {b.code}
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </>
              )}

              <Text style={styles.label}>Description *</Text>
              <TextInput
                style={styles.input}
                value={description}
                onChangeText={setDescription}
                placeholder="Ex. Œufs plateaux"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Quantité</Text>
              <TextInput
                style={styles.input}
                value={quantity}
                onChangeText={setQuantity}
                keyboardType="decimal-pad"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Unité</Text>
              <TextInput
                style={styles.input}
                value={unit}
                onChangeText={setUnit}
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Prix unitaire (FCFA) *</Text>
              <TextInput
                style={styles.input}
                value={price}
                onChangeText={setPrice}
                keyboardType="number-pad"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Notes</Text>
              <TextInput
                style={styles.input}
                value={notes}
                onChangeText={setNotes}
                placeholderTextColor={colors.muted}
              />

              <PrimaryButton
                label={busy ? 'Création…' : 'Créer le devis'}
                onPress={createQuoteOnly}
                busy={busy}
              />
              <Pressable onPress={() => setOpen(false)}>
                <Text style={styles.cancel}>Annuler</Text>
              </Pressable>
      </KeyboardModalShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg, padding: spacing.xl },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  tabs: { marginBottom: 8, maxHeight: 44 },
  error: { color: '#b42318', marginBottom: 8, fontWeight: '600' },
  empty: { textAlign: 'center', marginTop: 24, color: colors.muted },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 14,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.lineSoft,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  actionBtn: {
    borderWidth: 1,
    borderColor: colors.greenPrimary,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: colors.greenSoft,
  },
  actionText: { color: colors.greenDeep, fontWeight: '700', fontSize: 13 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(23,37,28,0.35)',
  },
  sheet: {
    backgroundColor: colors.greenMist,
    padding: 16,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '90%',
  },
  sheetTitle: { fontWeight: '800', fontSize: 18, color: colors.ink },
  hint: { color: colors.muted, marginBottom: 10, marginTop: 4, fontSize: 13 },
  label: {
    fontWeight: '700',
    fontSize: 13,
    color: colors.ink,
    marginBottom: 6,
    marginTop: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    marginBottom: 6,
    marginRight: 8,
    backgroundColor: colors.greenMist,
  },
  chipOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenPrimary,
  },
  chipText: { fontWeight: '600', color: colors.ink },
  chipTextOn: { color: '#fff' },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    padding: 10,
    marginBottom: 4,
    color: colors.ink,
    backgroundColor: colors.surface,
  },
  cancel: {
    textAlign: 'center',
    marginTop: 12,
    color: colors.muted,
    fontWeight: '600',
  },
});
