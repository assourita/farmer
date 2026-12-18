import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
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
import {
  Banner,
  formatFcfa,
  ListCard,
  ListRow,
  SectionHead,
  Segmented,
} from '../blocks';
import { IconName } from '../components/Icon';
import {
  ChipRow,
  FormPage,
  Pair,
  SelectField,
  Stepper,
  TextBox,
} from '../form';
import { docStatus } from '../labels';
import { colors } from '../theme';
import { GhostButton, PrimaryButton } from '../ui';
import { useShell } from '../shell/ShellContext';

type TabId = 'demandes' | 'commandes';

const CATEGORIES = [
  { value: 'FEED', label: 'Aliment' },
  { value: 'MEDICINE', label: 'Médicament' },
  { value: 'EQUIPMENT', label: 'Équipement' },
  { value: 'OTHER', label: 'Autre' },
];

const CATEGORY_LABEL: Record<string, string> = {
  ANIMALS: 'Animaux',
  VACCINE: 'Vaccin',
  MATERIAL: 'Matériel',
  SERVICE: 'Service',
  TRANSPORT: 'Transport',
  ...Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label])),
};

export function PurchasingScreen() {
  const { roleCode } = useShell();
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
      setError('Les achats demandent du réseau.');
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
        `${pr.number || 'La demande'} est en brouillon : soumettez-la au gérant.`
      );
    } catch (e: any) {
      Alert.alert('Demande non créée', e?.message || 'Réessayez.');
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
        text: 'Confirmer',
        onPress: async () => {
          setBusy(true);
          try {
            await run();
            await refresh();
          } catch (e: any) {
            Alert.alert('Action refusée', e?.message || 'Réessayez.');
          } finally {
            setBusy(false);
          }
        },
      },
    ]);
  };

  const supplierName = (item: any): string =>
    item.supplier_name ||
    suppliers.find((s) => s.id === item.supplier)?.name ||
    '';

  const small = (label: string, onPress: () => void, primary = true) =>
    primary ? (
      <PrimaryButton key={label} label={label} onPress={onPress} disabled={busy} />
    ) : (
      <GhostButton key={label} label={label} onPress={onPress} disabled={busy} />
    );

  const requestActions = (item: any) => {
    const list: React.ReactNode[] = [];
    if (canRequest && item.status === 'DRAFT') {
      list.push(
        small('Soumettre', () =>
          act('Soumettre ?', `${item.number} part chez le gérant.`, async () => {
            await submitPurchaseRequest(item.id);
          })
        )
      );
    }
    if (canApprove && item.status === 'PENDING_APPROVAL') {
      list.push(
        small(
          'Rejeter',
          () =>
            act('Rejeter ?', item.number, async () => {
              await rejectPurchaseRequest(item.id, 'Rejet mobile');
            }),
          false
        ),
        small('Approuver', () =>
          act(
            'Approuver ?',
            `${item.number} : ${formatFcfa(item.total_estimated_xof)} FCFA`,
            async () => {
              await approvePurchaseRequest(item.id);
            }
          )
        )
      );
    }
    if ((canApprove || roleCode === 'ACCOUNTANT') && item.status === 'APPROVED') {
      list.push(
        small('Commander', () =>
          act('Créer la commande ?', item.number, async () => {
            await createOrderFromPurchaseRequest(item.id);
            setTab('commandes');
          })
        )
      );
    }
    return list;
  };

  const orderActions = (item: any) => {
    const list: React.ReactNode[] = [];
    if (
      (canApprove || roleCode === 'ACCOUNTANT') &&
      ['RECEIVED', 'PARTIALLY_RECEIVED'].includes(item.status)
    ) {
      list.push(
        small(
          'Facturer',
          () =>
            act('Créer la facture fournisseur ?', item.number, async () => {
              const inv = await createInvoiceFromPurchaseOrder(item.id);
              Alert.alert('Facture créée', inv.number);
            }),
          false
        )
      );
    }
    if (canReceive && !['RECEIVED', 'CANCELLED', 'CLOSED'].includes(item.status)) {
      list.push(
        small('Réceptionner', () =>
          act('Tout réceptionner ?', 'Le stock sera mis à jour.', async () => {
            await receivePurchaseOrder(item.id, { auto_validate: true });
          })
        )
      );
    }
    return list;
  };

  const card = (
    item: any,
    icon: IconName,
    amount: unknown,
    actions: React.ReactNode[]
  ) => {
    const s =
      tab === 'commandes' && item.status === 'CONFIRMED'
        ? { label: 'À recevoir', tone: 'warn' as const }
        : docStatus(item.status);
    return (
      <View key={item.id} style={styles.card}>
        <ListRow
          icon={icon}
          tone={s.tone}
          title={[item.number, supplierName(item)].filter(Boolean).join(' · ')}
          subtitle={[
            CATEGORY_LABEL[item.category],
            `${formatFcfa(amount as string)} FCFA`,
          ]
            .filter(Boolean)
            .join(' · ')}
          pill={s.label}
        />
        {actions.length > 0 && <Pair>{actions}</Pair>}
      </View>
    );
  };

  if (open) {
    return (
      <FormPage
        footer={
          <Pair>
            <GhostButton label="Annuler" onPress={() => setOpen(false)} />
            <PrimaryButton label="Créer" onPress={createRequest} busy={busy} />
          </Pair>
        }
      >
        <SectionHead title="Nouvelle demande d’achat" />
        <ChipRow
          label="Catégorie"
          options={CATEGORIES.map((c) => ({ key: c.value, label: c.label }))}
          value={category}
          onChange={setCategory}
        />
        <SelectField
          label="Fournisseur"
          value={supplierId}
          onChange={setSupplierId}
          clearLabel="Pas encore choisi"
          options={suppliers.map((s) => ({ key: s.id, label: s.name }))}
        />
        <TextBox label="Article" value={description} onChangeText={setDescription} />
        <Stepper label="Quantité" value={quantity} onChange={setQuantity} min={1} />
        <TextBox
          label="Prix unitaire (FCFA)"
          value={unitPrice}
          onChangeText={(t) => setUnitPrice(t.replace(/\D/g, ''))}
          keyboardType="number-pad"
        />
        <TextBox label="Remarque" value={notes} onChangeText={setNotes} />
      </FormPage>
    );
  }

  return (
    <FormPage
      busy={busy}
      onRefresh={refresh}
      footer={
        canRequest && tab === 'demandes' ? (
          <PrimaryButton
            label="Nouvelle demande"
            onPress={() => setOpen(true)}
            disabled={!online}
          />
        ) : null
      }
    >
      {canViewOrders && (
        <Segmented
          options={[
            {
              key: 'demandes',
              label: `Demandes${pendingCount ? ` (${pendingCount})` : ''}`,
            },
            {
              key: 'commandes',
              label: `Commandes${openOrders ? ` (${openOrders})` : ''}`,
            },
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      {!!error && <Banner icon="alert" tone="warn" text={error} />}
      {tab === 'demandes' ? (
        <>
          {requests.length === 0 && (
            <ListCard empty={busy ? 'Chargement…' : 'Aucune demande.'} />
          )}
          {requests.map((r) =>
            card(r, 'cart', r.total_estimated_xof, requestActions(r))
          )}
        </>
      ) : (
        <>
          {orders.length === 0 && (
            <ListCard empty={busy ? 'Chargement…' : 'Aucune commande.'} />
          )}
          {orders.map((o) => card(o, 'truck', o.total_xof, orderActions(o)))}
        </>
      )}
    </FormPage>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    padding: 14,
    paddingVertical: 6,
    gap: 4,
  },
});
