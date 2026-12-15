import React, { useCallback, useState } from 'react';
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
  approvePurchaseRequest,
  createInvoiceFromPurchaseOrder,
  createOrderFromPurchaseRequest,
  createPurchaseRequestOnline,
  fetchPartners,
  fetchPurchaseOrders,
  fetchPurchaseRequests,
  receivePurchaseOrder,
  rejectPurchaseRequest,
  submitPurchaseRequest,
} from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
  StatTile,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type TabId = 'demandes' | 'commandes';

const CATEGORIES = [
  { value: 'FEED', label: 'Aliment' },
  { value: 'MEDICINE', label: 'Médicament' },
  { value: 'EQUIPMENT', label: 'Équipement' },
  { value: 'OTHER', label: 'Autre' },
];

function formatXof(raw?: string | number | null) {
  const n = Number(raw || 0);
  if (!Number.isFinite(n)) return '0';
  return `${n.toLocaleString('fr-FR')} F`;
}

export function PurchasingScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const canApprove = roleCode === 'FARM_MANAGER';
  const canReceive =
    roleCode === 'STOREKEEPER' ||
    roleCode === 'FARM_MANAGER' ||
    roleCode === 'ACCOUNTANT';
  const canRequest =
    roleCode === 'STOREKEEPER' ||
    roleCode === 'FARM_MANAGER' ||
    roleCode === 'LIVESTOCK_MANAGER' ||
    roleCode === 'ACCOUNTANT';
  const canViewOrders =
    roleCode === 'STOREKEEPER' ||
    roleCode === 'FARM_MANAGER' ||
    roleCode === 'ACCOUNTANT' ||
    roleCode === 'OWNER' ||
    roleCode === 'ADMIN';

  const [tab, setTab] = useState<TabId>('demandes');
  const [requests, setRequests] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);

  const [category, setCategory] = useState('FEED');
  const [supplierId, setSupplierId] = useState('');
  const [description, setDescription] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [unitPrice, setUnitPrice] = useState('0');
  const [notes, setNotes] = useState('');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setError('Achats en ligne uniquement.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const [reqs, ords, sup, both] = await Promise.all([
        fetchPurchaseRequests(),
        canViewOrders ? fetchPurchaseOrders().catch(() => []) : Promise.resolve([]),
        fetchPartners('SUPPLIER').catch(() => []),
        fetchPartners('CLIENT_SUPPLIER').catch(() => []),
      ]);
      setRequests(reqs);
      setOrders(ords);
      const map = new Map<string, any>();
      [...sup, ...both].forEach((p) => map.set(p.id, p));
      const list = [...map.values()];
      setSuppliers(list);
      setSupplierId((prev) => prev || (list[0]?.id ?? ''));
    } catch (e: any) {
      setError(e?.message || 'Chargement achats impossible');
    } finally {
      setBusy(false);
    }
  }, [canViewOrders]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const pendingCount = requests.filter(
    (r) => r.status === 'PENDING_APPROVAL' || r.status === 'DRAFT'
  ).length;
  const openOrders = orders.filter(
    (o) => !['RECEIVED', 'CANCELLED', 'CLOSED'].includes(o.status)
  ).length;

  const createRequest = async () => {
    if (!canRequest) return;
    if (!description.trim()) {
      Alert.alert('Description', 'Indiquez l’article demandé.');
      return;
    }
    if (!online) {
      Alert.alert('En ligne requis', 'Ou utilisez Besoin matériel hors ligne.');
      return;
    }
    setBusy(true);
    try {
      const pr = await createPurchaseRequestOnline({
        category,
        supplier: supplierId || null,
        notes: notes.trim(),
        items: [
          {
            description: description.trim(),
            quantity: quantity.trim() || '1',
            unit_price_xof: unitPrice.trim() || '0',
            unit: 'unité',
          },
        ],
      });
      setOpen(false);
      setDescription('');
      setQuantity('1');
      setUnitPrice('0');
      setNotes('');
      await refresh();
      Alert.alert(
        'Demande créée',
        `${pr.number || 'DA'} en brouillon — soumettez-la au gérant.`
      );
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Création impossible');
    } finally {
      setBusy(false);
    }
  };

  const act = (
    title: string,
    message: string,
    run: () => Promise<void>
  ) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Action impossible hors ligne.');
      return;
    }
    Alert.alert(title, message, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'OK',
        onPress: async () => {
          setBusy(true);
          try {
            await run();
            await refresh();
          } catch (e: any) {
            Alert.alert('Erreur', e?.message || 'Action échouée');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const supplierName = (id?: string | null) =>
    suppliers.find((s) => s.id === id)?.name || (id ? id.slice(0, 8) : '—');

  const listData = tab === 'demandes' ? requests : orders;

  return (
    <View style={styles.container}>

{!!error && <Text style={styles.error}>{error}</Text>}

      <View style={styles.stats}>
        <StatTile
          label="DA ouvertes"
          value={pendingCount}
          onPress={() => setTab('demandes')}
        />
        <StatTile
          label="Commandes"
          value={orders.length}
          onPress={() => setTab('commandes')}
        />
        <StatTile
          label="À recevoir"
          value={openOrders}
          onPress={() => setTab('commandes')}
        />
      </View>

<ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabs}
      >
        {(
          [
            { id: 'demandes' as TabId, label: 'Demandes' },
            { id: 'commandes' as TabId, label: 'Commandes' },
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

      {canRequest && tab === 'demandes' && (
        <PrimaryButton
          label="+ Nouvelle DA"
          onPress={() => setOpen(true)}
          disabled={!online}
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
            {tab === 'demandes' ? 'Aucune demande.' : 'Aucune commande.'}
          </Text>
        }
        renderItem={({ item }) => {
          if (tab === 'demandes') {
            const canSubmit = canRequest && item.status === 'DRAFT';
            const canAppr =
              canApprove && item.status === 'PENDING_APPROVAL';
            const canOrder =
              (canApprove || roleCode === 'ACCOUNTANT') &&
              item.status === 'APPROVED';
            return (
              <View style={styles.card}>
                <View style={styles.row}>
                  <Text style={styles.title}>
                    {item.number || item.id.slice(0, 8)}
                  </Text>
                  <Badge
                    label={item.status}
                    tone={
                      item.status === 'APPROVED'
                        ? 'ok'
                        : item.status === 'REJECTED'
                          ? 'danger'
                          : 'warn'
                    }
                  />
                </View>
                <Text style={styles.sub}>
                  {item.category || '—'} · {supplierName(item.supplier)} ·{' '}
                  {formatXof(item.total_estimated_xof)}
                </Text>
                <View style={styles.actions}>
                  {canSubmit && (
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() =>
                        act('Soumettre', 'Envoyer au gérant ?', async () => {
                          await submitPurchaseRequest(item.id);
                          Alert.alert('OK', 'Demande soumise.');
                        })
                      }
                    >
                      <Text style={styles.actionText}>Soumettre</Text>
                    </Pressable>
                  )}
                  {canAppr && (
                    <>
                      <Pressable
                        style={styles.actionBtn}
                        onPress={() =>
                          act('Approuver', 'Approuver cette DA ?', async () => {
                            await approvePurchaseRequest(item.id);
                            Alert.alert('OK', 'Demande approuvée.');
                          })
                        }
                      >
                        <Text style={styles.actionText}>Approuver</Text>
                      </Pressable>
                      <Pressable
                        style={styles.actionBtn}
                        onPress={() =>
                          act('Rejeter', 'Rejeter cette DA ?', async () => {
                            await rejectPurchaseRequest(
                              item.id,
                              'Rejet mobile'
                            );
                            Alert.alert('OK', 'Demande rejetée.');
                          })
                        }
                      >
                        <Text style={styles.actionText}>Rejeter</Text>
                      </Pressable>
                    </>
                  )}
                  {canOrder && (
                    <Pressable
                      style={styles.actionBtn}
                      onPress={() =>
                        act(
                          'Commande',
                          'Créer la commande fournisseur ?',
                          async () => {
                            const o = await createOrderFromPurchaseRequest(
                              item.id
                            );
                            setTab('commandes');
                            Alert.alert(
                              'Commande',
                              `${o.number || 'PO'} créée.`
                            );
                          }
                        )
                      }
                    >
                      <Text style={styles.actionText}>→ Commande</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          }

          const canRecv =
            canReceive &&
            !['RECEIVED', 'CANCELLED', 'CLOSED'].includes(item.status);
          const canInvoiceFf =
            (canApprove || roleCode === 'ACCOUNTANT') &&
            ['RECEIVED', 'PARTIALLY_RECEIVED'].includes(item.status);
          return (
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.title}>{item.number}</Text>
                <Badge label={item.status} tone="ok" />
              </View>
              <Text style={styles.sub}>
                {supplierName(item.supplier)} · {formatXof(item.total_xof)}
              </Text>
              <View style={styles.actions}>
                {canRecv && (
                  <Pressable
                    style={styles.actionBtn}
                    onPress={() =>
                      act(
                        'Réception',
                        'Réceptionner et valider le stock ?',
                        async () => {
                          const r = await receivePurchaseOrder(item.id, {
                            auto_validate: true,
                          });
                          Alert.alert(
                            'Réception',
                            r.number || 'Réception validée'
                          );
                        }
                      )
                    }
                  >
                    <Text style={styles.actionText}>Réceptionner</Text>
                  </Pressable>
                )}
                {canInvoiceFf && (
                  <Pressable
                    style={styles.actionBtn}
                    onPress={() =>
                      act(
                        'Facture FF',
                        'Créer la facture fournisseur ?',
                        async () => {
                          const inv = await createInvoiceFromPurchaseOrder(
                            item.id
                          );
                          Alert.alert(
                            'Facture',
                            `${inv.number} — ${formatXof(inv.total_xof)}`
                          );
                        }
                      )
                    }
                  >
                    <Text style={styles.actionText}>Facture FF</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        }}
      />

      <KeyboardModalShell visible={open} onClose={() => setOpen(false)}>
              <Text style={styles.sheetTitle}>Nouvelle demande</Text>
              <Text style={styles.label}>Catégorie</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {CATEGORIES.map((c) => (
                  <Pressable
                    key={c.value}
                    style={[styles.chip, category === c.value && styles.chipOn]}
                    onPress={() => setCategory(c.value)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        category === c.value && styles.chipTextOn,
                      ]}
                    >
                      {c.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              {suppliers.length > 0 && (
                <>
                  <Text style={styles.label}>Fournisseur</Text>
                  {suppliers.map((s) => (
                    <Pressable
                      key={s.id}
                      style={[
                        styles.chip,
                        supplierId === s.id && styles.chipOn,
                      ]}
                      onPress={() => setSupplierId(s.id)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          supplierId === s.id && styles.chipTextOn,
                        ]}
                      >
                        {s.name}
                      </Text>
                    </Pressable>
                  ))}
                </>
              )}
              <Text style={styles.label}>Description *</Text>
              <TextInput
                style={styles.input}
                value={description}
                onChangeText={setDescription}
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
              <Text style={styles.label}>Prix unitaire FCFA</Text>
              <TextInput
                style={styles.input}
                value={unitPrice}
                onChangeText={setUnitPrice}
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
                label={busy ? 'Création…' : 'Créer brouillon'}
                onPress={createRequest}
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
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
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
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  actionBtn: {
    borderWidth: 1,
    borderColor: colors.greenPrimary,
    borderRadius: 14,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: colors.greenSoft,
  },
  actionText: { color: colors.greenDeep, fontWeight: '700', fontSize: 13 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(23,37,28,0.35)',
  },
  sheet: {
    backgroundColor: colors.surface,
    padding: 16,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    maxHeight: '90%',
  },
  sheetTitle: { fontWeight: '800', fontSize: 18, color: colors.ink },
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
    backgroundColor: colors.bg,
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
    backgroundColor: colors.bg,
  },
  cancel: {
    textAlign: 'center',
    marginTop: 12,
    color: colors.muted,
    fontWeight: '600',
  },
});
