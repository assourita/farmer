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
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  createEmployee,
  createPayroll,
  fetchAttendance,
  fetchCashAccounts,
  fetchEmployees,
  fetchFarmRoles,
  fetchPayroll,
  saveAttendanceBulk,
  updateEmployee,
} from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing } from '../theme';
import { Badge, PrimaryButton, StatTile } from '../ui';
import { useShell } from '../shell/ShellContext';

type TabId = 'fiches' | 'presences' | 'paie';
type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'HALF' | 'LEAVE';

type FarmRoleOpt = { code: string; name: string; assignable?: boolean };

/** Postes : liste fixe des métiers de la ferme, jamais de saisie libre. */
const JOB_TITLES = [
  'Gérant',
  'Responsable d’élevage',
  'Vétérinaire',
  'Magasinier',
  'Comptable',
  'Commercial',
  'Ouvrier',
  'Gardien',
  'Chauffeur',
];

type EmployeeRow = {
  id: string;
  first_name: string;
  last_name: string;
  full_name: string;
  job_title: string;
  status: string;
  phone?: string;
  hire_date?: string | null;
  remuneration_xof?: string | null;
  open_advances_xof?: string | null;
  observations?: string;
  role_codes: string[];
  role_names: string[];
};

const MANAGE_ROLES = new Set(['ADMIN', 'FARM_MANAGER']);
const PAY_ROLES = new Set(['FARM_MANAGER']);
const VIEW_ROLES = new Set([
  'ADMIN',
  'FARM_MANAGER',
  'LIVESTOCK_MANAGER',
  'OWNER',
]);

const STATUS_FILTERS = [
  { value: '', label: 'Tous' },
  { value: 'ACTIVE', label: 'Actifs' },
  { value: 'INACTIVE', label: 'Inactifs' },
];

const ATTENDANCE_OPTS: { value: AttendanceStatus; label: string }[] = [
  { value: 'PRESENT', label: 'Présent' },
  { value: 'ABSENT', label: 'Absent' },
  { value: 'HALF', label: 'Demi' },
  { value: 'LEAVE', label: 'Congé' },
];

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function formatXof(raw?: string | number | null) {
  const n = Number(raw || 0);
  if (!Number.isFinite(n)) return '0';
  return `${n.toLocaleString('fr-FR')} F`;
}

function statusTone(status: string) {
  return status === 'ACTIVE' ? 'ok' : 'off';
}

export function EmployeesScreen() {
  const { roleCode } = useShell();
  const canView = VIEW_ROLES.has(roleCode || '');
  const canManage = MANAGE_ROLES.has(roleCode || '');
  const canPay = PAY_ROLES.has(roleCode || '');

  const [tab, setTab] = useState<TabId>('fiches');
  const [rows, setRows] = useState<EmployeeRow[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [attendanceDate, setAttendanceDate] = useState(todayIso());
  const [attendanceMap, setAttendanceMap] = useState<
    Record<string, AttendanceStatus>
  >({});

  const [payroll, setPayroll] = useState<any[]>([]);
  const [cashAccounts, setCashAccounts] = useState<any[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [jobTitle, setJobTitle] = useState('Ouvrier');
  const [phone, setPhone] = useState('');
  const [hireDate, setHireDate] = useState('');
  const [remuneration, setRemuneration] = useState('');
  const [empStatus, setEmpStatus] = useState('ACTIVE');
  const [observations, setObservations] = useState('');
  const [farmRoles, setFarmRoles] = useState<FarmRoleOpt[]>([]);
  const [selectedRoleCodes, setSelectedRoleCodes] = useState<string[]>([
    'EMPLOYEE',
  ]);

  const [payOpen, setPayOpen] = useState<'ADVANCE' | 'SALARY' | null>(null);
  const [payEmployeeId, setPayEmployeeId] = useState('');
  const [payAccountId, setPayAccountId] = useState('');
  const [payAmount, setPayAmount] = useState('');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const refresh = useCallback(async () => {
    if (!canView) {
      setError('Accès réservé au personnel de la ferme.');
      return;
    }
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) {
      setError('Personnel en ligne uniquement.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const [emps, att, pay, accounts, roles] = await Promise.all([
        fetchEmployees(),
        fetchAttendance({ date: attendanceDate }).catch(() => []),
        fetchPayroll().catch(() => []),
        canPay ? fetchCashAccounts().catch(() => []) : Promise.resolve([]),
        fetchFarmRoles().catch(() => []),
      ]);
      setFarmRoles(
        (roles as FarmRoleOpt[]).map((r) => ({
          code: r.code,
          name: r.name || r.code,
          assignable: r.assignable,
        }))
      );
      const mapped: EmployeeRow[] = emps.map((e: any) => {
        const role_codes: string[] = Array.isArray(e.role_codes)
          ? e.role_codes
          : e.role_code
            ? [e.role_code]
            : [];
        const role_names: string[] = Array.isArray(e.role_names)
          ? e.role_names
          : [];
        return {
          id: e.id,
          first_name: e.first_name,
          last_name: e.last_name,
          full_name: e.full_name || `${e.last_name} ${e.first_name}`.trim(),
          job_title: e.job_title || '',
          status: e.status || 'ACTIVE',
          phone: e.phone,
          hire_date: e.hire_date,
          remuneration_xof: e.remuneration_xof,
          open_advances_xof: e.open_advances_xof,
          observations: e.observations,
          role_codes,
          role_names,
        };
      });
      setRows(
        mapped.sort((a, b) =>
          (a.full_name || '').localeCompare(b.full_name || '', 'fr')
        )
      );

      const map: Record<string, AttendanceStatus> = {};
      for (const e of mapped.filter((x) => x.status === 'ACTIVE')) {
        map[e.id] = 'PRESENT';
      }
      for (const a of att) {
        if (a.employee) map[a.employee] = a.status;
      }
      setAttendanceMap(map);
      setPayroll(pay);
      setCashAccounts(accounts);
      setPayAccountId((prev) => prev || accounts[0]?.id || '');
    } catch (e: any) {
      setError(e?.message || 'Chargement personnel impossible.');
    } finally {
      setBusy(false);
    }
  }, [attendanceDate, canPay, canView]);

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
    let list = rows;
    if (statusFilter) list = list.filter((e) => e.status === statusFilter);
    const q = query.trim().toLowerCase();
    if (q) {
      list = list.filter((e) =>
        `${e.full_name} ${e.job_title} ${e.phone || ''} ${e.role_names.join(' ')} ${e.role_codes.join(' ')}`
          .toLowerCase()
          .includes(q)
      );
    }
    return list;
  }, [rows, statusFilter, query]);

  const activeCount = useMemo(
    () => rows.filter((e) => e.status === 'ACTIVE').length,
    [rows]
  );

  const activeEmployees = useMemo(
    () => rows.filter((e) => e.status === 'ACTIVE'),
    [rows]
  );

  const toggleRoleCode = (code: string) => {
    setSelectedRoleCodes((prev) => {
      if (prev.includes(code)) {
        if (prev.length <= 1) return prev;
        return prev.filter((c) => c !== code);
      }
      return [...prev, code];
    });
  };

  const openForm = (emp?: EmployeeRow) => {
    if (!canManage) return;
    if (emp) {
      setEditingId(emp.id);
      setFirstName(emp.first_name || '');
      setLastName(emp.last_name || '');
      setJobTitle(emp.job_title || 'Ouvrier');
      setPhone(emp.phone || '');
      setHireDate(emp.hire_date || '');
      setRemuneration(
        emp.remuneration_xof != null ? String(emp.remuneration_xof) : ''
      );
      setEmpStatus(emp.status || 'ACTIVE');
      setObservations(emp.observations || '');
      setSelectedRoleCodes(
        emp.role_codes?.length ? [...emp.role_codes] : ['EMPLOYEE']
      );
    } else {
      setEditingId(null);
      setFirstName('');
      setLastName('');
      setJobTitle('Ouvrier');
      setPhone('');
      setHireDate(todayIso());
      setRemuneration('');
      setEmpStatus('ACTIVE');
      setObservations('');
      setSelectedRoleCodes(['EMPLOYEE']);
    }
    setFormOpen(true);
  };

  const saveForm = async () => {
    if (!firstName.trim() || !lastName.trim()) {
      Alert.alert('Champs requis', 'Prénom et nom sont obligatoires.');
      return;
    }
    if (!selectedRoleCodes.length) {
      Alert.alert('Rôles requis', 'Sélectionnez au moins un rôle.');
      return;
    }
    if (!online) {
      Alert.alert('En ligne requis', 'Modification impossible hors ligne.');
      return;
    }
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        job_title: jobTitle.trim() || 'Ouvrier',
        phone: phone.trim(),
        hire_date: hireDate || null,
        status: empStatus,
        observations: observations.trim(),
        remuneration_xof: remuneration.trim() || null,
        role_codes: selectedRoleCodes,
      };
      if (editingId) await updateEmployee(editingId, payload);
      else await createEmployee(payload);
      setFormOpen(false);
      await refresh();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Enregistrement impossible');
    } finally {
      setBusy(false);
    }
  };

  const saveAttendance = async () => {
    if (!canManage) return;
    if (!online) {
      Alert.alert('En ligne requis', 'Présences hors ligne impossibles.');
      return;
    }
    const items = activeEmployees.map((e) => ({
      employee_id: e.id,
      status: attendanceMap[e.id] || 'PRESENT',
    }));
    if (!items.length) {
      Alert.alert('Aucun actif', 'Ajoutez des fiches actives d’abord.');
      return;
    }
    setBusy(true);
    try {
      await saveAttendanceBulk({ date: attendanceDate, items });
      Alert.alert('Présences', `${items.length} ligne(s) enregistrée(s).`);
      await refresh();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Enregistrement impossible');
    } finally {
      setBusy(false);
    }
  };

  const openPay = (kind: 'ADVANCE' | 'SALARY') => {
    if (!canPay) return;
    setPayOpen(kind);
    setPayEmployeeId(activeEmployees[0]?.id || '');
    setPayAccountId(cashAccounts[0]?.id || '');
    setPayAmount('');
    setPeriodStart(todayIso().slice(0, 8) + '01');
    setPeriodEnd(todayIso());
    setPayNotes('');
  };

  const savePay = async () => {
    const kind = payOpen;
    if (!kind || !payEmployeeId || !payAccountId) {
      Alert.alert('Champs requis', 'Employé et compte caisse obligatoires.');
      return;
    }
    if (kind === 'ADVANCE' && !payAmount.trim()) {
      Alert.alert('Montant requis', 'Indiquez le montant de l’avance.');
      return;
    }
    if (kind === 'SALARY' && (!periodStart || !periodEnd)) {
      Alert.alert('Période requise', 'Début et fin de période obligatoires.');
      return;
    }
    setBusy(true);
    try {
      await createPayroll({
        kind,
        employee_id: payEmployeeId,
        cash_account_id: payAccountId,
        amount_xof: payAmount.trim() || undefined,
        period_start: kind === 'SALARY' ? periodStart : undefined,
        period_end: kind === 'SALARY' ? periodEnd : undefined,
        notes: payNotes.trim(),
      });
      setPayOpen(null);
      await refresh();
      Alert.alert(
        'Paie',
        kind === 'ADVANCE' ? 'Avance enregistrée.' : 'Salaire versé.'
      );
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Paiement impossible');
    } finally {
      setBusy(false);
    }
  };

  if (!canView) {
    return (
      <View style={styles.container}>
        <Text style={styles.error}>
          Accès réservé admin, gérant, élevage et propriétaire.
        </Text>
      </View>
    );
  }

  const headerBlock = (
    <>
      {!!error && <Text style={styles.error}>{error}</Text>}
      <View style={styles.stats}>
        <StatTile
          label="Actifs"
          value={activeCount}
          onPress={() => {
            setTab('fiches');
            setStatusFilter('ACTIVE');
          }}
        />
        <StatTile
          label="Fiches"
          value={rows.length}
          onPress={() => {
            setTab('fiches');
            setStatusFilter('');
          }}
        />
        <StatTile
          label="Paie"
          value={payroll.length}
          onPress={() => setTab('paie')}
        />
      </View>
    </>
  );

  const tabsBlock = (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={styles.tabs}
      contentContainerStyle={styles.tabsContent}
    >
      {(
        [
          { id: 'fiches' as TabId, label: 'Fiches' },
          { id: 'presences' as TabId, label: 'Présences' },
          { id: 'paie' as TabId, label: 'Paie' },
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
  );

  return (
    <View style={styles.container}>
      {tab === 'fiches' ? (
        <FlatList
          style={styles.body}
          data={filtered}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl refreshing={busy} onRefresh={refresh} />
          }
          contentContainerStyle={styles.listContent}
          ListHeaderComponent={
            <View>
              {headerBlock}
              {tabsBlock}
              <TextInput
                style={styles.search}
                placeholder="Rechercher…"
                placeholderTextColor={colors.muted}
                value={query}
                onChangeText={setQuery}
                autoCapitalize="none"
              />
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={{ marginBottom: 8 }}
              >
                {STATUS_FILTERS.map((f) => (
                  <Pressable
                    key={f.value || 'all'}
                    style={[
                      styles.chip,
                      statusFilter === f.value && styles.chipOn,
                    ]}
                    onPress={() => setStatusFilter(f.value)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        statusFilter === f.value && styles.chipTextOn,
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              {canManage && (
                <PrimaryButton
                  label="+ Nouvelle fiche"
                  onPress={() => openForm()}
                  disabled={!online || busy}
                />
              )}
              <View style={{ height: 10 }} />
            </View>
          }
          ListEmptyComponent={
            <Text style={styles.empty}>Aucune fiche personnel.</Text>
          }
          renderItem={({ item }) => (
            <Pressable
              style={styles.card}
              onPress={() => canManage && openForm(item)}
            >
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle}>{item.full_name}</Text>
                <Badge
                  label={item.status === 'ACTIVE' ? 'Actif' : 'Inactif'}
                  tone={statusTone(item.status)}
                />
              </View>
              <Text style={styles.cardSub}>
                {item.job_title || '—'}
                {item.phone ? ` · ${item.phone}` : ''}
              </Text>
              {!!(item.role_names?.length || item.role_codes?.length) && (
                <Text style={styles.cardSub}>
                  Rôles :{' '}
                  {(item.role_names?.length
                    ? item.role_names
                    : item.role_codes
                  ).join(', ')}
                </Text>
              )}
              <Text style={styles.cardSub}>
                Rému. {formatXof(item.remuneration_xof)}
                {Number(item.open_advances_xof || 0) > 0
                  ? ` · avances ${formatXof(item.open_advances_xof)}`
                  : ''}
              </Text>
              {canManage && (
                <Text style={styles.hint}>Toucher pour modifier</Text>
              )}
            </Pressable>
          )}
        />
      ) : (
        <ScrollView
          style={styles.body}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={busy} onRefresh={refresh} />
          }
          keyboardShouldPersistTaps="handled"
        >
          {headerBlock}
          {tabsBlock}
          {tab === 'presences' && (
            <>
              <Text style={styles.label}>Date (AAAA-MM-JJ)</Text>
              <TextInput
                style={styles.input}
                value={attendanceDate}
                onChangeText={setAttendanceDate}
                placeholder="2026-03-15"
                placeholderTextColor={colors.muted}
                autoCapitalize="none"
              />
              <PrimaryButton
                label="Recharger ce jour"
                onPress={refresh}
                disabled={!online || busy}
              />
              {activeEmployees.map((e) => (
                <View key={e.id} style={styles.card}>
                  <Text style={styles.cardTitle}>{e.full_name}</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={{ marginTop: 8 }}
                  >
                    {ATTENDANCE_OPTS.map((opt) => {
                      const on = attendanceMap[e.id] === opt.value;
                      return (
                        <Pressable
                          key={opt.value}
                          style={[styles.chip, on && styles.chipOn]}
                          disabled={!canManage}
                          onPress={() =>
                            setAttendanceMap((prev) => ({
                              ...prev,
                              [e.id]: opt.value,
                            }))
                          }
                        >
                          <Text
                            style={[
                              styles.chipText,
                              on && styles.chipTextOn,
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              ))}
              {canManage && (
                <PrimaryButton
                  label={
                    busy ? 'Enregistrement…' : 'Enregistrer les présences'
                  }
                  onPress={saveAttendance}
                  disabled={!online || busy}
                  busy={busy}
                />
              )}
              {!canManage && (
                <Text style={styles.hint}>
                  Lecture seule — saisie réservée au gérant / admin.
                </Text>
              )}
            </>
          )}
          {tab === 'paie' && (
            <>
              {canPay && (
                <View style={styles.payActions}>
                  <PrimaryButton
                    label="+ Avance"
                    onPress={() => openPay('ADVANCE')}
                    disabled={!online || busy || !activeEmployees.length}
                  />
                  <PrimaryButton
                    label="+ Salaire"
                    onPress={() => openPay('SALARY')}
                    disabled={!online || busy || !activeEmployees.length}
                  />
                </View>
              )}
              {!canPay && (
                <Text style={styles.hint}>
                  Versements : gérant uniquement. Consultation ouverte.
                </Text>
              )}
              {payroll.length === 0 ? (
                <Text style={styles.empty}>Aucun mouvement de paie.</Text>
              ) : (
                payroll.map((p) => (
                  <View key={p.id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <Text style={styles.cardTitle}>
                        {p.employee_name || 'Employé'}
                      </Text>
                      <Badge
                        label={p.kind === 'ADVANCE' ? 'Avance' : 'Salaire'}
                        tone="ok"
                      />
                    </View>
                    <Text style={styles.cardSub}>
                      Net {formatXof(p.net_xof)}
                      {Number(p.advances_deducted_xof || 0) > 0
                        ? ` · retenues ${formatXof(p.advances_deducted_xof)}`
                        : ''}
                    </Text>
                    <Text style={styles.cardSub}>
                      {p.cash_account_name || 'Caisse'} ·{' '}
                      {(p.paid_at || '').slice(0, 10)}
                    </Text>
                  </View>
                ))
              )}
            </>
          )}
        </ScrollView>
      )}

      <KeyboardModalShell visible={formOpen} onClose={() => setFormOpen(false)}>
              <Text style={styles.modalTitle}>
                {editingId ? 'Modifier la fiche' : 'Nouvelle fiche'}
              </Text>
              <TextInput
                style={styles.input}
                placeholder="Prénom *"
                placeholderTextColor={colors.muted}
                value={firstName}
                onChangeText={setFirstName}
              />
              <TextInput
                style={styles.input}
                placeholder="Nom *"
                placeholderTextColor={colors.muted}
                value={lastName}
                onChangeText={setLastName}
              />
              <Text style={styles.label}>Poste</Text>
              <View style={styles.roleWrap}>
                {(JOB_TITLES.includes(jobTitle) || !jobTitle
                  ? JOB_TITLES
                  : [jobTitle, ...JOB_TITLES]
                )
                  .filter(
                    (j) =>
                      j !== 'Gérant' ||
                      jobTitle === 'Gérant' ||
                      farmRoles.some((r) => r.code === 'FARM_MANAGER' && r.assignable !== false)
                  )
                  .map((j) => {
                    const on = jobTitle === j;
                    return (
                      <Pressable
                        key={j}
                        style={[styles.chip, on && styles.chipOn]}
                        onPress={() => setJobTitle(j)}
                      >
                        <Text style={[styles.chipText, on && styles.chipTextOn]}>{j}</Text>
                      </Pressable>
                    );
                  })}
              </View>
              <Text style={styles.label}>Rôles (multi-sélection)</Text>
              <View style={styles.roleWrap}>
                {(farmRoles.length
                  ? farmRoles.filter(
                      (r) => r.assignable !== false || selectedRoleCodes.includes(r.code)
                    )
                  : [{ code: 'EMPLOYEE', name: 'Employé / Ouvrier' } as FarmRoleOpt]
                ).map((r) => {
                  const on = selectedRoleCodes.includes(r.code);
                  const locked = r.assignable === false;
                  return (
                    <Pressable
                      key={r.code}
                      style={[styles.chip, on && styles.chipOn, locked && { opacity: 0.5 }]}
                      disabled={locked}
                      onPress={() => toggleRoleCode(r.code)}
                    >
                      <Text
                        style={[styles.chipText, on && styles.chipTextOn]}
                      >
                        {r.name || r.code}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <TextInput
                style={styles.input}
                placeholder="Téléphone"
                placeholderTextColor={colors.muted}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
              <TextInput
                style={styles.input}
                placeholder="Embauche (AAAA-MM-JJ)"
                placeholderTextColor={colors.muted}
                value={hireDate}
                onChangeText={setHireDate}
                autoCapitalize="none"
              />
              <TextInput
                style={styles.input}
                placeholder="Rémunération FCFA"
                placeholderTextColor={colors.muted}
                value={remuneration}
                onChangeText={setRemuneration}
                keyboardType="numeric"
              />
              <Text style={styles.label}>Statut</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {['ACTIVE', 'INACTIVE'].map((s) => (
                  <Pressable
                    key={s}
                    style={[styles.chip, empStatus === s && styles.chipOn]}
                    onPress={() => setEmpStatus(s)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        empStatus === s && styles.chipTextOn,
                      ]}
                    >
                      {s === 'ACTIVE' ? 'Actif' : 'Inactif'}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <TextInput
                style={[styles.input, { minHeight: 64 }]}
                placeholder="Observations"
                placeholderTextColor={colors.muted}
                value={observations}
                onChangeText={setObservations}
                multiline
              />
              <PrimaryButton
                label={busy ? 'Enregistrement…' : 'Enregistrer'}
                onPress={saveForm}
                disabled={busy}
                busy={busy}
              />
              <Pressable onPress={() => setFormOpen(false)}>
                <Text style={styles.cancel}>Annuler</Text>
              </Pressable>
      </KeyboardModalShell>

      <KeyboardModalShell
        visible={!!payOpen}
        onClose={() => setPayOpen(null)}
      >
              <Text style={styles.modalTitle}>
                {payOpen === 'ADVANCE' ? 'Avance' : 'Salaire'}
              </Text>
              <Text style={styles.label}>Employé</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {activeEmployees.map((e) => (
                  <Pressable
                    key={e.id}
                    style={[
                      styles.chip,
                      payEmployeeId === e.id && styles.chipOn,
                    ]}
                    onPress={() => setPayEmployeeId(e.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        payEmployeeId === e.id && styles.chipTextOn,
                      ]}
                    >
                      {e.full_name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Text style={styles.label}>Compte caisse</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {cashAccounts.map((a) => (
                  <Pressable
                    key={a.id}
                    style={[
                      styles.chip,
                      payAccountId === a.id && styles.chipOn,
                    ]}
                    onPress={() => setPayAccountId(a.id)}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        payAccountId === a.id && styles.chipTextOn,
                      ]}
                    >
                      {a.name || a.code}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <TextInput
                style={styles.input}
                placeholder={
                  payOpen === 'SALARY'
                    ? 'Montant brut (optionnel)'
                    : 'Montant avance *'
                }
                placeholderTextColor={colors.muted}
                value={payAmount}
                onChangeText={setPayAmount}
                keyboardType="numeric"
              />
              {payOpen === 'SALARY' && (
                <>
                  <TextInput
                    style={styles.input}
                    placeholder="Début période *"
                    placeholderTextColor={colors.muted}
                    value={periodStart}
                    onChangeText={setPeriodStart}
                    autoCapitalize="none"
                  />
                  <TextInput
                    style={styles.input}
                    placeholder="Fin période *"
                    placeholderTextColor={colors.muted}
                    value={periodEnd}
                    onChangeText={setPeriodEnd}
                    autoCapitalize="none"
                  />
                </>
              )}
              <TextInput
                style={styles.input}
                placeholder="Notes"
                placeholderTextColor={colors.muted}
                value={payNotes}
                onChangeText={setPayNotes}
              />
              <PrimaryButton
                label={busy ? 'Paiement…' : 'Valider'}
                onPress={savePay}
                disabled={busy}
                busy={busy}
              />
              <Pressable onPress={() => setPayOpen(null)}>
                <Text style={styles.cancel}>Annuler</Text>
              </Pressable>
      </KeyboardModalShell>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  body: { flex: 1 },
  listContent: {
    padding: spacing.xl,
    paddingBottom: 40,
    flexGrow: 1,
  },
  stats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  tabs: { marginBottom: 8, maxHeight: 44 },
  tabsContent: { alignItems: 'center', paddingVertical: 2 },
  search: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
    color: colors.ink,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
    color: colors.ink,
    backgroundColor: colors.bg,
  },
  label: {
    marginTop: 12,
    marginBottom: 6,
    fontWeight: '700',
    color: colors.ink,
  },
  error: { color: '#b42318', marginBottom: 8, fontWeight: '600' },
  empty: { color: colors.muted, marginTop: 24, textAlign: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 14,
    marginBottom: 10,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, flex: 1 },
  cardSub: { color: colors.muted, marginTop: 4 },
  hint: { color: colors.muted, fontSize: 11, marginTop: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    backgroundColor: colors.bg,
  },
  chipOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenPrimary,
  },
  chipText: { color: colors.ink, fontWeight: '600', fontSize: 13 },
  chipTextOn: { color: '#fff' },
  roleWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  payActions: { gap: 8, marginBottom: 12 },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: 20,
    maxHeight: '88%',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
  cancel: {
    textAlign: 'center',
    color: colors.muted,
    fontWeight: '600',
    marginTop: 14,
    marginBottom: 8,
  },
});
