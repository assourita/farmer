import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  StyleSheet,
  Alert,
  Pressable,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  createPartner,
  fetchPartnerBalance,
  fetchPartners,
  type PartnerBalance,
} from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, radius, spacing, shadow, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
  StatTile,
} from '../ui';
import { useShell } from '../shell/ShellContext';

type PartnerType =
  | 'CLIENT'
  | 'SUPPLIER'
  | 'CLIENT_SUPPLIER'
  | 'SERVICE_PROVIDER'
  | 'TRANSPORTER'
  | 'ALL';

type PartnerRow = {
  id: string;
  name: string;
  partner_type: string;
  phone?: string;
  city?: string;
  contact_person?: string;
  is_active?: boolean;
  receivable_xof?: string;
  payable_xof?: string;
};

const TYPE_FILTERS: { value: PartnerType; label: string }[] = [
  { value: 'ALL', label: 'Tous' },
  { value: 'CLIENT', label: 'Clients' },
  { value: 'SUPPLIER', label: 'Fournisseurs' },
  { value: 'CLIENT_SUPPLIER', label: 'Mixte' },
  { value: 'SERVICE_PROVIDER', label: 'Prestataires' },
  { value: 'TRANSPORTER', label: 'Transport' },
];

const CREATE_TYPES = TYPE_FILTERS.filter((t) => t.value !== 'ALL');

const MANAGE_ROLES = new Set([
  'SALES',
  'ACCOUNTANT',
  'FARM_MANAGER',
  'ADMIN',
  'OWNER',
  'STOREKEEPER',
  'LIVESTOCK_MANAGER',
]);

function typeLabel(type: string) {
  const map: Record<string, string> = {
    CLIENT: 'Client',
    SUPPLIER: 'Fournisseur',
    CLIENT_SUPPLIER: 'Client & fournisseur',
    SERVICE_PROVIDER: 'Prestataire',
    TRANSPORTER: 'Transporteur',
  };
  return map[type] || type;
}

function formatXof(raw?: string | number | null) {
  const n = Number(raw || 0);
  if (!Number.isFinite(n)) return '0';
  return `${n.toLocaleString('fr-FR')} F`;
}

export function PartnersScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const canManage = MANAGE_ROLES.has(roleCode || '');

  const defaultFilter: PartnerType =
    roleCode === 'SALES'
      ? 'CLIENT'
      : roleCode === 'STOREKEEPER' || roleCode === 'ACCOUNTANT'
        ? 'SUPPLIER'
        : 'ALL';

  const [filter, setFilter] = useState<PartnerType>(defaultFilter);
  const [rows, setRows] = useState<PartnerRow[]>([]);
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('Bamako');
  const [contact, setContact] = useState('');
  const [partnerType, setPartnerType] = useState<string>(
    defaultFilter === 'ALL' ? 'CLIENT' : defaultFilter
  );

  const [selected, setSelected] = useState<PartnerRow | null>(null);
  const [balance, setBalance] = useState<PartnerBalance | null>(null);
  const [detailBusy, setDetailBusy] = useState(false);

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setError('Partenaires en ligne uniquement — reconnectez-vous.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const list =
        filter === 'ALL'
          ? await fetchPartners()
          : await fetchPartners(filter);
      const base: PartnerRow[] = list.map((p: any) => ({
        id: p.id,
        name: p.name,
        partner_type: p.partner_type,
        phone: p.phone,
        city: p.city,
        contact_person: p.contact_person,
        is_active: p.is_active,
        receivable_xof: '0',
        payable_xof: '0',
      }));

      // Soldes en parallèle (limités pour rester fluide)
      const withBalances = await Promise.all(
        base.slice(0, 80).map(async (p) => {
          try {
            const b = await fetchPartnerBalance(p.id);
            return {
              ...p,
              receivable_xof: b.receivable_xof,
              payable_xof: b.payable_xof,
            };
          } catch {
            return p;
          }
        })
      );
      const rest = base.slice(80);
      setRows(
        [...withBalances, ...rest].sort((a, b) =>
          (a.name || '').localeCompare(b.name || '', 'fr')
        )
      );
    } catch (e: any) {
      setError(e?.message || 'Chargement partenaires impossible.');
    } finally {
      setBusy(false);
    }
  }, [filter]);

  useFocusEffect(
    useCallback(() => {
      void refresh();
      const unsub = NetInfo.addEventListener((state) => {
        setOnline(!!state.isConnected);
      });
      return () => unsub();
    }, [refresh])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((p) =>
      `${p.name} ${p.phone || ''} ${p.city || ''} ${p.partner_type}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, query]);

  const totals = useMemo(() => {
    let recv = 0;
    let pay = 0;
    for (const p of rows) {
      recv += Number(p.receivable_xof || 0) || 0;
      pay += Number(p.payable_xof || 0) || 0;
    }
    return { recv, pay };
  }, [rows]);

  const openCreate = () => {
    setPartnerType(filter === 'ALL' ? 'CLIENT' : filter);
    setName('');
    setPhone('');
    setCity('Bamako');
    setContact('');
    setCreateOpen(true);
  };

  const save = async () => {
    if (!name.trim()) {
      Alert.alert('Nom requis', 'Indiquez le nom du partenaire.');
      return;
    }
    if (!online) {
      Alert.alert('En ligne requis', 'Création impossible hors ligne.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await createPartner({
        name: name.trim(),
        partner_type: partnerType,
        phone: phone.trim(),
        city: city.trim(),
        contact_person: contact.trim(),
      });
      setCreateOpen(false);
      setMessage('Partenaire enregistré.');
      await refresh();
    } catch (e: any) {
      setError(e?.message || 'Création impossible.');
    } finally {
      setBusy(false);
    }
  };

  const openDetail = async (partner: PartnerRow) => {
    setSelected(partner);
    setBalance(null);
    setDetailBusy(true);
    try {
      setBalance(await fetchPartnerBalance(partner.id));
    } catch (e: any) {
      setError(e?.message || 'Solde impossible à charger.');
    } finally {
      setDetailBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        refreshControl={
          <RefreshControl refreshing={busy} onRefresh={refresh} />
        }
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>

<View style={styles.badges}>
              <Badge
                label={online ? 'En ligne' : 'Hors ligne'}
                tone={online ? 'ok' : 'off'}
              />
            </View>

            {!!error && <Text style={styles.error}>{error}</Text>}
            {!!message && <Text style={styles.ok}>{message}</Text>}

            <View style={styles.stats}>
              <StatTile label="Créances" value={formatXof(totals.recv)} />
              <StatTile
                label="Dettes"
                value={formatXof(totals.pay)}
                warn={totals.pay > 0}
              />
            </View>

<ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              {TYPE_FILTERS.map((t) => {
                const on = filter === t.value;
                return (
                  <Pressable
                    key={t.value}
                    style={[
                      styles.chip,
                      on && {
                        borderColor: theme.accent,
                        backgroundColor: theme.soft,
                      },
                    ]}
                    onPress={() => setFilter(t.value)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        on && { color: theme.accent },
                      ]}
                    >
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <TextInput
              style={styles.search}
              placeholder="Rechercher nom, téléphone, ville…"
              placeholderTextColor={colors.muted}
              value={query}
              onChangeText={setQuery}
              autoCapitalize="none"
            />

            {canManage && (
              <PrimaryButton
                label="+ Nouveau partenaire"
                onPress={openCreate}
                disabled={!online}
              />
            )}
          </View>
        }
        ListEmptyComponent={
          busy ? (
            <ActivityIndicator color={theme.accent} style={{ marginTop: 24 }} />
          ) : (
            <Text style={styles.empty}>
              {online
                ? 'Aucun partenaire pour ce filtre.'
                : 'Reconnectez-vous pour charger les fiches.'}
            </Text>
          )
        }
        renderItem={({ item }) => (
          <Pressable
            style={styles.card}
            onPress={() => openDetail(item)}
          >
            <View style={styles.cardTop}>
              <Text style={styles.title}>{item.name}</Text>
              <Badge label={typeLabel(item.partner_type)} tone="ok" />
            </View>
            <Text style={styles.sub}>
              {[item.phone, item.city, item.contact_person]
                .filter(Boolean)
                .join(' · ') || 'Sans contact'}
            </Text>
            <View style={styles.balanceRow}>
              <Text style={styles.balance}>
                Créances {formatXof(item.receivable_xof)}
              </Text>
              <Text style={styles.balance}>
                Dettes {formatXof(item.payable_xof)}
              </Text>
            </View>
          </Pressable>
        )}
      />

      {/* Création */}
      <KeyboardModalShell
        visible={createOpen}
        onClose={() => setCreateOpen(false)}
      >
              <Text style={styles.sheetTitle}>Nouveau partenaire</Text>

              <Text style={styles.label}>Type</Text>
              <View style={styles.typeGrid}>
                {CREATE_TYPES.map((t) => {
                  const on = partnerType === t.value;
                  return (
                    <Pressable
                      key={t.value}
                      style={[
                        styles.typeChip,
                        on && {
                          borderColor: theme.accent,
                          backgroundColor: theme.soft,
                        },
                      ]}
                      onPress={() => setPartnerType(t.value)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          on && { color: theme.accent },
                        ]}
                      >
                        {t.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Nom *</Text>
              <TextInput
                style={styles.input}
                value={name}
                onChangeText={setName}
                placeholder="Ex. Société Bamako"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Téléphone</Text>
              <TextInput
                style={styles.input}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Ville</Text>
              <TextInput
                style={styles.input}
                value={city}
                onChangeText={setCity}
                placeholderTextColor={colors.muted}
              />
              <Text style={styles.label}>Contact</Text>
              <TextInput
                style={styles.input}
                value={contact}
                onChangeText={setContact}
                placeholder="Personne à contacter"
                placeholderTextColor={colors.muted}
              />
              <PrimaryButton
                label={busy ? 'Enregistrement…' : 'Enregistrer'}
                onPress={save}
                busy={busy}
                disabled={busy || !online}
              />
      </KeyboardModalShell>

      {/* Détail soldes */}
      <KeyboardModalShell
        visible={!!selected}
        onClose={() => {
          setSelected(null);
          setBalance(null);
        }}
      >
              <View style={styles.detailHead}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.sheetTitle}>
                    {selected?.name || 'Partenaire'}
                  </Text>
                  <Text style={styles.sub}>
                    {typeLabel(selected?.partner_type || '')}
                    {selected?.phone ? ` · ${selected.phone}` : ''}
                    {selected?.city ? ` · ${selected.city}` : ''}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setSelected(null);
                    setBalance(null);
                  }}
                >
                  <Text style={[styles.close, { color: theme.accent }]}>
                    Fermer
                  </Text>
                </Pressable>
              </View>

              {detailBusy && (
                <ActivityIndicator
                  color={theme.accent}
                  style={{ marginVertical: 16 }}
                />
              )}

              {!!balance && (
                <View style={styles.detailStats}>
                  <StatTile
                    label="Créance client"
                    value={formatXof(balance.receivable_xof)}
                    warn={Number(balance.receivable_xof || 0) > 0}
                  />
                  <StatTile
                    label="Dette fournisseur"
                    value={formatXof(balance.payable_xof)}
                    warn={Number(balance.payable_xof || 0) > 0}
                  />
                  <StatTile
                    label="Facturé client"
                    value={formatXof(balance.customer_invoiced_xof)}
                  />
                  <StatTile
                    label="Payé client"
                    value={formatXof(balance.customer_paid_xof)}
                  />
                  <StatTile
                    label="Facturé fournisseur"
                    value={formatXof(balance.supplier_invoiced_xof)}
                  />
                  <StatTile
                    label="Payé fournisseur"
                    value={formatXof(balance.supplier_paid_xof)}
                  />
                </View>
              )}
      </KeyboardModalShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  listContent: {
    padding: spacing.xl,
    paddingBottom: 40,
    flexGrow: 1,
  },
  badges: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  error: { color: colors.danger, fontWeight: '600', marginBottom: 8 },
  ok: { color: colors.greenDeep, fontWeight: '600', marginBottom: 8 },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 12,
  },
  chips: { gap: 8, paddingBottom: 12 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  chipText: { fontWeight: '700', color: colors.muted, fontSize: 13 },
  search: {
    backgroundColor: colors.greenMist,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    marginBottom: 12,
  },
  empty: { color: colors.muted, marginTop: 20, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 10,
    ...shadow.soft,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { flex: 1, fontSize: 15, fontWeight: '700', color: colors.ink },
  sub: { color: colors.muted, marginTop: 4, lineHeight: 18 },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
    gap: 8,
  },
  balance: { color: colors.inkSoft, fontWeight: '600', fontSize: 12 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: colors.overlay,
  },
  sheet: {
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    maxHeight: '88%',
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.ink,
    marginBottom: 12,
  },
  label: {
    fontWeight: '700',
    color: colors.inkSoft,
    marginBottom: 6,
    marginTop: 8,
    fontSize: 13,
  },
  input: {
    backgroundColor: colors.greenMist,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    marginBottom: 4,
  },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  typeChip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  detailHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 8,
  },
  close: { fontWeight: '800', fontSize: 14 },
  detailStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
});
