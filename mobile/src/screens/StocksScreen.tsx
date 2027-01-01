import React, { useCallback, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  fetchInventoryItem,
  fetchStockMovements,
  submitPhysicalCount,
} from '../api';
import {
  Banner,
  formatFcfa,
  KpiGrid,
  ListCard,
  ListRow,
  SectionHead,
  Segmented,
  Tone,
} from '../blocks';
import { IconName } from '../components/Icon';
import { ChipRow, FormPage, frDay, InfoCard, Pair, TextBox } from '../form';
import { useShell } from '../shell/ShellContext';
import {
  CachedInventoryItem,
  getCachedInventoryItems,
  isLowStock,
  pullAndCache,
} from '../sync';
import { GhostButton, PrimaryButton } from '../ui';

export const CATEGORIES: Record<string, string> = {
  FEED: 'Aliments',
  MEDICINE: 'Médicaments',
  VACCINE: 'Vaccins',
  VET_MATERIAL: 'Matériel véto',
  EQUIPMENT: 'Équipements',
  LIVESTOCK_MATERIAL: 'Matériel d’élevage',
  CLEANING: 'Nettoyage',
  AGRICULTURAL: 'Agricole',
  OTHER: 'Autres',
};

/** Rôles qui font les entrées, sorties et inventaires. */
const HANDLES_STOCK = new Set(['FARM_MANAGER']);

function level(i: CachedInventoryItem): { tone: Tone; pill?: string } {
  if (Number(i.quantity_on_hand) <= 0 && isLowStock(i)) {
    return { tone: 'danger', pill: 'Rupture' };
  }
  return isLowStock(i) ? { tone: 'warn', pill: 'Bas' } : { tone: 'ok' };
}

export function StocksScreen({ navigation }: any) {
  const { roleCode } = useShell();
  const [items, setItems] = useState<CachedInventoryItem[]>([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');

  useFocusEffect(
    useCallback(() => {
      void getCachedInventoryItems().then(setItems);
    }, [])
  );

  const low = items.filter(isLowStock).length;
  const present = Object.keys(CATEGORIES).filter((c) =>
    items.some((i) => i.category === c)
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(
      (i) =>
        (!filter || (filter === 'LOW' ? isLowStock(i) : i.category === filter)) &&
        (!q || `${i.code} ${i.name} ${i.location}`.toLowerCase().includes(q))
    );
  }, [items, query, filter]);

  return (
    <FormPage
      action={
        HANDLES_STOCK.has(roleCode) ? (
          <Pair>
            <GhostButton
              label="− Sortie"
              onPress={() => navigation.navigate('Main', { screen: 'Issue' }, { pop: true })}
            />
            <PrimaryButton
              label="+ Réception"
              onPress={() => navigation.navigate('Main', { screen: 'Receive' }, { pop: true })}
            />
          </Pair>
        ) : null
      }
    >
      <TextBox
        placeholder="Rechercher un article…"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />
      <ChipRow
        options={[
          { key: '', label: 'Tous' },
          { key: 'LOW', label: `Stocks bas (${low})` },
          ...present.map((c) => ({ key: c, label: CATEGORIES[c] })),
        ]}
        value={filter}
        onChange={setFilter}
      />
      <ListCard
        empty={
          items.length ? 'Aucun article trouvé.' : 'Aucun article. Synchronisez d’abord.'
        }
      >
        {shown.map((i) => {
          const s = level(i);
          return (
            <ListRow
              key={i.id}
              icon="box"
              tone={s.tone}
              title={i.name}
              subtitle={[i.location, `seuil ${Number(i.alert_threshold)}`]
                .filter(Boolean)
                .join(' · ')}
              value={`${Number(i.quantity_on_hand)} ${i.unit}`}
              pill={s.pill}
              onPress={() => navigation.navigate('StockItem', { item: i })}
            />
          );
        })}
      </ListCard>
    </FormPage>
  );
}

const MOVES: Record<string, { label: string; icon: IconName; tone: Tone }> = {
  IN: { label: 'Réception', icon: 'plus', tone: 'ok' },
  OUT: { label: 'Sortie', icon: 'truck', tone: 'danger' },
  INVENTORY: { label: 'Inventaire', icon: 'list', tone: 'info' },
  ADJUSTMENT: { label: 'Ajustement', icon: 'sync', tone: 'warn' },
  TRANSFER: { label: 'Transfert', icon: 'arrow', tone: 'info' },
  RETURN: { label: 'Retour', icon: 'back', tone: 'info' },
};

function moveRow(m: any, withItem: boolean) {
  const kind = MOVES[m.movement_type] || MOVES.ADJUSTMENT;
  const delta = Number(m.quantity_delta || 0);
  return (
    <ListRow
      key={m.id}
      icon={kind.icon}
      tone={kind.tone}
      title={withItem ? m.item_name : kind.label}
      subtitle={[
        frDay(m.moved_at),
        withItem ? kind.label : '',
        m.reason || m.reference,
        `reste ${Number(m.quantity_after)}`,
      ]
        .filter(Boolean)
        .join(' · ')}
      value={`${delta > 0 ? '+' : ''}${delta}`}
    />
  );
}

/** Fiche article : stock, prix, derniers mouvements. */
export function StockItemScreen({ navigation, route }: any) {
  const { roleCode } = useShell();
  const item: CachedInventoryItem = route.params.item;
  const [detail, setDetail] = useState<any>(null);
  const [moves, setMoves] = useState<any[]>([]);
  const [online, setOnline] = useState(true);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        const net = await NetInfo.fetch();
        setOnline(!!net.isConnected);
        if (!net.isConnected) return;
        const [d, m] = await Promise.all([
          fetchInventoryItem(item.id).catch(() => null),
          fetchStockMovements({ item: item.id }).catch(() => []),
        ]);
        setDetail(d);
        setMoves(m);
      })();
    }, [item.id])
  );

  const qty = Number(detail?.quantity_on_hand ?? item.quantity_on_hand);
  const price = Number(detail?.indicative_purchase_price || 0);
  return (
    <FormPage
      footer={
        HANDLES_STOCK.has(roleCode) ? (
          <Pair>
            <GhostButton
              label="Sortie"
              onPress={() =>
                navigation.navigate('Main', {
                  screen: 'Issue',
                  params: { itemId: item.id },
                }, { pop: true })
              }
            />
            <PrimaryButton
              label="Réapprovisionner"
              onPress={() =>
                navigation.navigate('PurchaseDraft', { description: item.name })
              }
            />
          </Pair>
        ) : null
      }
    >
      <KpiGrid
        items={[
          {
            label: 'En stock',
            value: `${qty} ${item.unit}`,
            hint: `seuil ${Number(item.alert_threshold)}`,
            hintTone: isLowStock(item) ? 'danger' : 'neutral',
          },
          {
            label: 'Prix indicatif',
            value: price ? formatFcfa(price) : '—',
            hint: price ? `valeur ${formatFcfa(price * qty)} FCFA` : 'FCFA',
          },
        ]}
      />
      <InfoCard
        rows={[
          ['Article', item.name],
          ['Code', item.code],
          ['Catégorie', CATEGORIES[item.category] || item.category],
          ['Emplacement', item.location],
          ['Fournisseur habituel', detail?.usual_supplier_name],
        ]}
      />
      <SectionHead title="Derniers mouvements" />
      {online ? (
        <ListCard empty="Aucun mouvement.">
          {moves.slice(0, 15).map((m) => moveRow(m, false))}
        </ListCard>
      ) : (
        <Banner icon="wifiOff" tone="warn" text="Les mouvements demandent du réseau." />
      )}
    </FormPage>
  );
}

/** Journal du magasin. */
export function StockMovementsScreen() {
  const [filter, setFilter] = useState<'' | 'IN' | 'OUT' | 'OTHER'>('');
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState('');

  useFocusEffect(
    useCallback(() => {
      fetchStockMovements()
        .then((m) => {
          setRows(m);
          setError('');
        })
        .catch((e: any) => setError(e?.message || 'Mouvements indisponibles'));
    }, [])
  );

  const shown = rows.filter((m) =>
    !filter
      ? true
      : filter === 'OTHER'
        ? !['IN', 'OUT'].includes(m.movement_type)
        : m.movement_type === filter
  );
  return (
    <FormPage>
      <Segmented
        options={[
          { key: '', label: 'Tous' },
          { key: 'IN', label: 'Entrées' },
          { key: 'OUT', label: 'Sorties' },
          { key: 'OTHER', label: 'Autres' },
        ]}
        value={filter}
        onChange={setFilter}
      />
      {!!error && <Banner icon="alert" tone="danger" text={error} />}
      <ListCard empty="Aucun mouvement.">
        {shown.map((m) => moveRow(m, true))}
      </ListCard>
    </FormPage>
  );
}

/** Comptage physique : seuls les articles comptés sont envoyés. */
export function InventoryCountScreen({ navigation }: any) {
  const [items, setItems] = useState<CachedInventoryItem[]>([]);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      void getCachedInventoryItems().then(setItems);
      return NetInfo.addEventListener((s) => setOnline(!!s.isConnected));
    }, [])
  );

  const parse = (v?: string) => {
    const t = (v || '').trim().replace(',', '.');
    return t === '' || Number.isNaN(Number(t)) ? null : Number(t);
  };
  const counted = items.filter((i) => parse(counts[i.id]) !== null);
  const gaps = counted.filter(
    (i) => parse(counts[i.id]) !== Number(i.quantity_on_hand)
  );

  const send = async () => {
    setBusy(true);
    const failed: string[] = [];
    const left = { ...counts };
    for (const i of counted) {
      try {
        await submitPhysicalCount(i.id, String(parse(counts[i.id])));
        delete left[i.id];
      } catch (e: any) {
        failed.push(`${i.name} : ${e?.message || 'échec'}`);
      }
    }
    // Les articles en échec restent saisis, pour être renvoyés.
    setCounts(left);
    await pullAndCache().catch(() => null);
    setItems(await getCachedInventoryItems());
    setBusy(false);
    if (failed.length) {
      Alert.alert('Comptages non enregistrés', failed.slice(0, 5).join('\n'));
    } else {
      Alert.alert('Inventaire enregistré', 'Le stock correspond au comptage.');
      navigation.goBack();
    }
  };

  const finish = () =>
    Alert.alert(
      'Terminer l’inventaire ?',
      `${counted.length} article(s) comptés, ${gaps.length} écart(s). Le stock prendra les quantités comptées.`,
      [
        { text: 'Annuler', style: 'cancel' },
        { text: 'Terminer', onPress: () => void send() },
      ]
    );

  return (
    <FormPage
      footer={
        <PrimaryButton
          label="Terminer l’inventaire"
          onPress={finish}
          busy={busy}
          disabled={!online || counted.length === 0}
        />
      }
    >
      <KpiGrid
        items={[
          { label: 'Articles comptés', value: `${counted.length} / ${items.length}` },
          {
            label: 'Écarts',
            value: gaps.length,
            hintTone: gaps.length ? 'danger' : 'neutral',
          },
        ]}
      />
      {!online && (
        <Banner
          icon="wifiOff"
          tone="warn"
          text="Comptez maintenant ; l’envoi attend le réseau. Gardez cet écran ouvert."
        />
      )}
      {items.map((i) => {
        const n = parse(counts[i.id]);
        const gap = n === null ? 0 : n - Number(i.quantity_on_hand);
        return (
          <TextBox
            key={i.id}
            label={`${i.name} · théorique ${Number(i.quantity_on_hand)} ${i.unit}${
              gap ? ` · écart ${gap > 0 ? '+' : ''}${Math.round(gap * 1000) / 1000}` : ''
            }`}
            keyboardType="decimal-pad"
            placeholder="Quantité comptée"
            value={counts[i.id] || ''}
            onChangeText={(t) => setCounts((prev) => ({ ...prev, [i.id]: t }))}
          />
        );
      })}
    </FormPage>
  );
}
