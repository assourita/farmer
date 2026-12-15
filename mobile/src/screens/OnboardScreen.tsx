import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Switch,
  Pressable,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { onboardFarm } from '../api';
import { persistOnboardResult } from '../authSession';
import { colors, radius, spacing, typography, shadow } from '../theme';
import {
  Chip,
  Field,
  GhostButton,
  PrimaryButton,
  StepRail,
} from '../ui';

const STEP_TITLES = [
  'Informations générales',
  'Propriétaire',
  'Localisation',
  'Caractéristiques',
  'Comptes responsables',
  'Paramètres régionaux',
];

const EXPLOITATION_TYPES = [
  { value: 'CATTLE', label: 'Élevage bovin' },
  { value: 'SHEEP', label: 'Élevage ovin' },
  { value: 'GOAT', label: 'Élevage caprin' },
  { value: 'POULTRY', label: 'Aviculture' },
  { value: 'MIXED', label: 'Exploitation mixte' },
  { value: 'OTHER', label: 'Autre' },
];

const SPECIES = [
  { value: 'BOVINS', label: 'Bovins', hint: 'Vaches / zébus' },
  { value: 'OVINS', label: 'Ovins', hint: 'Moutons' },
  { value: 'CAPRINS', label: 'Caprins', hint: 'Chèvres' },
  { value: 'VOLAILLES', label: 'Volailles', hint: 'Poules / œufs' },
];

const ACTIVITIES = [
  { value: 'ELEVAGE_REPRO', label: 'Élevage et reproduction' },
  { value: 'LAIT', label: 'Production laitière' },
  { value: 'OEUFS', label: 'Production d’œufs' },
  { value: 'VIANDE', label: 'Production de viande' },
  { value: 'VENTE_ANIMAUX', label: 'Vente d’animaux' },
  { value: 'VENTE_PRODUITS', label: 'Vente de produits' },
];

const MALI_REGIONS = [
  'Bamako',
  'Kayes',
  'Koulikoro',
  'Sikasso',
  'Ségou',
  'Mopti',
  'Tombouctou',
  'Gao',
  'Kidal',
  'Taoudénit',
  'Ménaka',
];

const PAYMENTS = [
  { value: 'CASH', label: 'Espèces' },
  { value: 'MOBILE_MONEY', label: 'Mobile Money' },
  { value: 'BANK', label: 'Banque' },
  { value: 'CHECK', label: 'Chèque' },
];

function today() {
  return new Date().toISOString().slice(0, 10);
}

function toggle(list: string[], value: string) {
  return list.includes(value)
    ? list.filter((v) => v !== value)
    : [...list, value];
}

export function OnboardScreen({
  navigation,
  onLoggedIn,
}: {
  navigation: any;
  onLoggedIn: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState(1);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // 1 general
  const [name, setName] = useState('');
  const [exploitationType, setExploitationType] = useState('MIXED');
  const [foundedAt, setFoundedAt] = useState(today());
  const [description, setDescription] = useState('');

  // 2 owner
  const [ownerFullName, setOwnerFullName] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerPhone2, setOwnerPhone2] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerAddress, setOwnerAddress] = useState('');
  const [ownerKind, setOwnerKind] = useState<'INDIVIDUAL' | 'COMPANY'>(
    'INDIVIDUAL'
  );
  const [companyName, setCompanyName] = useState('');

  // 3 location
  const [region, setRegion] = useState('Bamako');
  const [cercle, setCercle] = useState('');
  const [commune, setCommune] = useState('');
  const [locality, setLocality] = useState('');
  const [address, setAddress] = useState('');
  const [areaValue, setAreaValue] = useState('');

  // 4 characteristics
  const [species, setSpecies] = useState<string[]>([]);
  const [approxAnimals, setApproxAnimals] = useState('');
  const [buildingsTotal, setBuildingsTotal] = useState('');
  const [workersCount, setWorkersCount] = useState('');
  const [activities, setActivities] = useState<string[]>([]);

  // 5 staff
  const [managerSame, setManagerSame] = useState(true);
  const [adminSame, setAdminSame] = useState(true);
  const [ownerUsername, setOwnerUsername] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [managerUsername, setManagerUsername] = useState('');
  const [managerPassword, setManagerPassword] = useState('');

  // 6 regional
  const [payments, setPayments] = useState([
    'CASH',
    'MOBILE_MONEY',
    'BANK',
    'CHECK',
  ]);
  const [eggsPerTray] = useState('30');

  const canSkip = step === 4 || step === 6;
  const title = useMemo(() => STEP_TITLES[step - 1], [step]);

  const validate = () => {
    setError('');
    if (step === 1 && !name.trim()) {
      setError('Le nom de la ferme est obligatoire.');
      return false;
    }
    if (step === 2) {
      if (!ownerFullName.trim() || !ownerPhone.trim()) {
        setError('Nom et téléphone du propriétaire sont obligatoires.');
        return false;
      }
      if (ownerKind === 'COMPANY' && !companyName.trim()) {
        setError('Dénomination sociale obligatoire.');
        return false;
      }
    }
    if (step === 3 && !region.trim()) {
      setError('La région est obligatoire.');
      return false;
    }
    if (step === 5) {
      if (!ownerUsername.trim() || ownerPassword.length < 8) {
        setError('Compte propriétaire : identifiant + mot de passe (min. 8).');
        return false;
      }
      if (
        !managerSame &&
        (!managerUsername.trim() || managerPassword.length < 8)
      ) {
        setError('Compte gérant invalide, ou cochez « même personne ».');
        return false;
      }
    }
    return true;
  };

  const next = () => {
    if (!validate()) return;
    if (step < 6) setStep((s) => s + 1);
  };

  const back = () => {
    setError('');
    if (step > 1) setStep((s) => s - 1);
    else navigation.goBack();
  };

  const skip = () => {
    if (!canSkip) return;
    setError('');
    if (step === 6) {
      void submit();
      return;
    }
    setStep((s) => s + 1);
  };

  const buildPayload = () => {
    const parts = ownerFullName.trim().split(/\s+/);
    const staff: Record<string, unknown> = {
      manager_same_as_owner: managerSame,
      admin_same_as_owner: adminSame,
      admin_same_as_manager: false,
      owner: {
        username: ownerUsername.trim(),
        password: ownerPassword,
        email: ownerEmail,
        first_name: parts[0] || '',
        last_name: parts.slice(1).join(' '),
        phone: ownerPhone,
      },
    };
    if (!managerSame) {
      staff.manager = {
        username: managerUsername.trim(),
        password: managerPassword,
        email: '',
        first_name: '',
        last_name: '',
      };
    }
    return {
      general: {
        name: name.trim(),
        exploitation_type: exploitationType,
        founded_at: foundedAt,
        status: 'ACTIVE',
        description,
      },
      owner: {
        owner_full_name: ownerFullName.trim(),
        owner_phone: ownerPhone.trim(),
        owner_phone_secondary: ownerPhone2,
        owner_email: ownerEmail,
        owner_address: ownerAddress,
        owner_kind: ownerKind,
        company_name: companyName,
        legal_rep_name: '',
        registration_number: '',
        tax_id: '',
      },
      location: {
        country: 'ML',
        region,
        cercle,
        commune,
        locality,
        address,
        latitude: null,
        longitude: null,
        area_value: areaValue || null,
        area_unit: 'HA',
      },
      characteristics: {
        species,
        approx_animals: approxAnimals || null,
        buildings_total: buildingsTotal || null,
        buildings_livestock: null,
        workers_count: workersCount || null,
        activities_primary: activities,
        activities_secondary: [],
      },
      staff,
      regional: {
        currency: 'XOF',
        language: 'fr',
        country: 'ML',
        timezone: 'Africa/Bamako',
        date_format: 'DD/MM/YYYY',
        payment_methods: payments,
        invoice_numbering_auto: true,
        quote_numbering_auto: true,
        eggs_per_tray: Number(eggsPerTray) || 30,
      },
    };
  };

  const submit = async () => {
    if (step === 5 && !validate()) return;
    if (step === 6 && !validate()) return;
    if (step < 5) return;
    setLoading(true);
    setError('');
    try {
      const result = await onboardFarm(buildPayload());
      await persistOnboardResult(result);
      onLoggedIn();
    } catch (e: any) {
      setError(e?.message || 'Impossible de créer la ferme.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top + 8 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.orb} />
      <View style={styles.header}>
        <Pressable onPress={back} hitSlop={10}>
          <Text style={styles.back}>← Retour</Text>
        </Pressable>
        <View style={styles.brandWrap}>
          <Text style={styles.brandTop}>FARM MANAGER</Text>
          <Text style={styles.brand}>Création ferme</Text>
        </View>
        <View style={{ width: 56 }} />
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <StepRail step={step} total={6} />
        <Text style={styles.meta}>Étape {step} sur 6</Text>
        <Text style={styles.title}>{title}</Text>

        {step === 1 && (
          <View style={styles.panel}>
            <Field
              label="Nom de la ferme *"
              value={name}
              onChangeText={setName}
              placeholder="Ferme Assourita"
            />
            <Text style={styles.label}>Type d’exploitation</Text>
            {EXPLOITATION_TYPES.map((t) => (
              <Chip
                key={t.value}
                label={t.label}
                selected={exploitationType === t.value}
                onPress={() => setExploitationType(t.value)}
              />
            ))}
            <Field
              label="Date de création"
              value={foundedAt}
              onChangeText={setFoundedAt}
              placeholder="AAAA-MM-JJ"
            />
            <Field
              label="Description"
              value={description}
              onChangeText={setDescription}
              placeholder="Optionnel"
              multiline
            />
          </View>
        )}

        {step === 2 && (
          <View style={styles.panel}>
            <Text style={styles.label}>Statut</Text>
            <Chip
              label="Personne physique"
              selected={ownerKind === 'INDIVIDUAL'}
              onPress={() => setOwnerKind('INDIVIDUAL')}
            />
            <Chip
              label="Entreprise"
              selected={ownerKind === 'COMPANY'}
              onPress={() => setOwnerKind('COMPANY')}
            />
            <Field
              label="Nom complet *"
              value={ownerFullName}
              onChangeText={setOwnerFullName}
            />
            {ownerKind === 'COMPANY' && (
              <Field
                label="Dénomination sociale *"
                value={companyName}
                onChangeText={setCompanyName}
              />
            )}
            <Field
              label="Téléphone *"
              value={ownerPhone}
              onChangeText={setOwnerPhone}
              keyboardType="phone-pad"
            />
            <Field
              label="Téléphone secondaire"
              value={ownerPhone2}
              onChangeText={setOwnerPhone2}
              keyboardType="phone-pad"
            />
            <Field
              label="Email"
              value={ownerEmail}
              onChangeText={setOwnerEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Field
              label="Adresse"
              value={ownerAddress}
              onChangeText={setOwnerAddress}
            />
          </View>
        )}

        {step === 3 && (
          <View style={styles.panel}>
            <Text style={styles.label}>Région *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 8 }}>
                {MALI_REGIONS.map((r) => (
                  <Pressable
                    key={r}
                    style={[styles.pill, region === r && styles.pillOn]}
                    onPress={() => setRegion(r)}
                  >
                    <Text
                      style={[
                        styles.pillText,
                        region === r && styles.pillTextOn,
                      ]}
                    >
                      {r}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </ScrollView>
            <Field label="Cercle" value={cercle} onChangeText={setCercle} />
            <Field label="Commune" value={commune} onChangeText={setCommune} />
            <Field
              label="Localité"
              value={locality}
              onChangeText={setLocality}
            />
            <Field label="Adresse" value={address} onChangeText={setAddress} />
            <Field
              label="Superficie (ha)"
              value={areaValue}
              onChangeText={setAreaValue}
              keyboardType="decimal-pad"
            />
          </View>
        )}

        {step === 4 && (
          <View style={styles.panel}>
            <Text style={styles.label}>Espèces</Text>
            {SPECIES.map((s) => (
              <Chip
                key={s.value}
                label={s.label}
                hint={s.hint}
                selected={species.includes(s.value)}
                onPress={() => setSpecies((v) => toggle(v, s.value))}
              />
            ))}
            <Field
              label="Effectif approximatif"
              value={approxAnimals}
              onChangeText={setApproxAnimals}
              keyboardType="number-pad"
            />
            <Field
              label="Bâtiments (total)"
              value={buildingsTotal}
              onChangeText={setBuildingsTotal}
              keyboardType="number-pad"
            />
            <Field
              label="Travailleurs"
              value={workersCount}
              onChangeText={setWorkersCount}
              keyboardType="number-pad"
            />
            <Text style={styles.label}>Activités principales</Text>
            {ACTIVITIES.map((a) => (
              <Chip
                key={a.value}
                label={a.label}
                selected={activities.includes(a.value)}
                onPress={() => setActivities((v) => toggle(v, a.value))}
              />
            ))}
          </View>
        )}

        {step === 5 && (
          <View style={styles.panel}>
            <Field
              label="Identifiant propriétaire *"
              value={ownerUsername}
              onChangeText={setOwnerUsername}
              autoCapitalize="none"
            />
            <Field
              label="Mot de passe propriétaire * (min. 8)"
              value={ownerPassword}
              onChangeText={setOwnerPassword}
              secureTextEntry
            />
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Gérant = propriétaire</Text>
              <Switch
                value={managerSame}
                onValueChange={setManagerSame}
                trackColor={{ true: colors.greenSecondary }}
              />
            </View>
            {!managerSame && (
              <>
                <Field
                  label="Identifiant gérant *"
                  value={managerUsername}
                  onChangeText={setManagerUsername}
                  autoCapitalize="none"
                />
                <Field
                  label="Mot de passe gérant *"
                  value={managerPassword}
                  onChangeText={setManagerPassword}
                  secureTextEntry
                />
              </>
            )}
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Admin = propriétaire</Text>
              <Switch
                value={adminSame}
                onValueChange={setAdminSame}
                trackColor={{ true: colors.greenSecondary }}
              />
            </View>
          </View>
        )}

        {step === 6 && (
          <View style={styles.panel}>
            <Text style={styles.hint}>
              Devise XOF · Fuseau Africa/Bamako · Format DD/MM/YYYY
            </Text>
            <Text style={styles.label}>Moyens de paiement</Text>
            {PAYMENTS.map((p) => (
              <Chip
                key={p.value}
                label={p.label}
                selected={payments.includes(p.value)}
                onPress={() => setPayments((v) => toggle(v, p.value))}
              />
            ))}
          </View>
        )}

        {!!error && <Text style={styles.error}>{error}</Text>}

        <View style={styles.actions}>
          {step < 6 ? (
            <PrimaryButton
              label="Continuer"
              onPress={next}
              disabled={loading}
            />
          ) : (
            <PrimaryButton
              label={loading ? 'Création…' : 'Créer la ferme'}
              onPress={submit}
              busy={loading}
              disabled={loading}
            />
          )}
          {canSkip && (
            <>
              <View style={{ height: 10 }} />
              <GhostButton
                label={step === 6 ? 'Passer et créer' : 'Passer'}
                onPress={skip}
                disabled={loading}
              />
            </>
          )}
          <Pressable
            onPress={() => navigation.navigate('Login')}
            style={styles.loginLink}
          >
            <Text style={styles.loginLinkText}>Déjà un compte ? Se connecter</Text>
          </Pressable>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  orb: {
    position: 'absolute',
    top: -100,
    right: -70,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: colors.greenSoft,
    opacity: 0.7,
  },
  header: {
    paddingHorizontal: spacing.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  back: { color: colors.greenDeep, fontWeight: '700' },
  brandWrap: { alignItems: 'center' },
  brandTop: {
    ...typography.brand,
    color: colors.greenDeep,
    fontSize: 10,
    marginBottom: 2,
  },
  brand: {
    color: colors.muted,
    fontWeight: '700',
    fontSize: 12,
  },
  scroll: { paddingHorizontal: spacing.xl, paddingTop: 8 },
  meta: { color: colors.muted, fontWeight: '600', fontSize: 12 },
  title: { ...typography.title, color: colors.ink, marginTop: 4, marginBottom: 14 },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 16,
    ...shadow.soft,
  },
  label: {
    ...typography.label,
    color: colors.inkSoft,
    marginBottom: 8,
    marginTop: 4,
  },
  hint: { color: colors.muted, marginBottom: 12, lineHeight: 20 },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.greenMist,
    borderWidth: 1,
    borderColor: colors.lineSoft,
  },
  pillOn: {
    backgroundColor: colors.greenPrimary,
    borderColor: colors.greenPrimary,
  },
  pillText: { fontWeight: '700', color: colors.ink, fontSize: 13 },
  pillTextOn: { color: '#fff' },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginVertical: 10,
  },
  switchLabel: { fontWeight: '600', color: colors.ink, flex: 1, paddingRight: 12 },
  error: {
    color: colors.danger,
    fontWeight: '700',
    marginTop: 12,
    marginBottom: 4,
  },
  actions: { marginTop: 18 },
  loginLink: { marginTop: 18, alignItems: 'center' },
  loginLinkText: { color: colors.muted, fontWeight: '600' },
});
