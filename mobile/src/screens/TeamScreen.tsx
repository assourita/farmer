import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  TextInput,
  StyleSheet,
  Alert,
  Pressable,
  Share,
  ScrollView,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import {
  fetchFarmMembers,
  fetchFarmRoles,
  createFarmAccount,
  patchFarmMember,
} from '../api';
import { KeyboardModalShell } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

const ROLE_NAMES: Record<string, string> = { OWNER: 'Propriétaire', FARM_MANAGER: 'Gérant', COURIER: 'Coursier' };

function roleLabel(m: any) {
  const codes = m.role_codes?.length
    ? m.role_codes
    : m.role_code
      ? [m.role_code]
      : [];
  const names = codes.map((c: string) => ROLE_NAMES[c]).filter(Boolean);
  return names.join(', ') || 'Ancien compte, sans accès';
}

export function TeamScreen() {
  const { roleCode: shellRole } = useShell();
  const theme = themeForRole(shellRole);
  const [rows, setRows] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [query, setQuery] = useState('');
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleCode, setRoleCode] = useState('FARM_MANAGER');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    try {
      const [members, farmRoles] = await Promise.all([
        fetchFarmMembers(),
        fetchFarmRoles(),
      ]);
      setRows(
        [...members].sort((a, b) =>
          (a.user_label || a.username || '').localeCompare(
            b.user_label || b.username || ''
          )
        )
      );
      // Le serveur indique les rôles que l'utilisateur peut donner ;
      // à défaut, aucun : seul le propriétaire donne un accès.
      const inviteRoles = farmRoles.filter((r: any) =>
        !!r.assignable
      );
      setRoles(inviteRoles);
      setRoleCode((prev) =>
        inviteRoles.some((r: any) => r.code === prev)
          ? prev
          : inviteRoles[0]?.code || 'FARM_MANAGER'
      );
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Chargement équipe impossible');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((m) =>
      `${m.user_label || ''} ${m.username || ''} ${roleLabel(m)}`
        .toLowerCase()
        .includes(q)
    );
  }, [rows, query]);

  const saveInvite = async () => {
    if (!firstName.trim() || !lastName.trim() || !email.trim()) {
      Alert.alert('À compléter', 'Indiquez le prénom, le nom et l’adresse e-mail.');
      return;
    }
    if (!online) {
      Alert.alert('En ligne requis', 'La création d’un compte demande du réseau.');
      return;
    }
    setBusy(true);
    try {
      const created = await createFarmAccount({
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        email: email.trim(),
        phone: phone.trim(),
        role_codes: [roleCode],
      });
      setOpen(false);
      setFirstName('');
      setLastName('');
      setEmail('');
      setPhone('');
      await refresh();
      const message = `Compte FARM MANAGER\nAdresse e-mail : ${created.email || email.trim()}\nMot de passe provisoire : ${created.temporary_password}`;
      Alert.alert(
        'Compte créé',
        `${message}\n\nCe mot de passe ne s’affiche qu’une fois. Il sera changé à la première connexion.`,
        [
          { text: 'Envoyer', onPress: () => void Share.share({ message }) },
          { text: 'Fermer', style: 'cancel' },
        ]
      );
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Compte non créé');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = (m: any) => {
    if (!online) {
      Alert.alert('En ligne requis', 'Modification impossible hors ligne.');
      return;
    }
    const next = !m.is_active;
    const codes = m.role_codes || [m.role_code];
    if (codes.includes('OWNER')) {
      Alert.alert(
        'Gouvernance',
        'Le compte d’un propriétaire se gère depuis le site web.'
      );
      return;
    }
    Alert.alert(
      next ? 'Réactiver' : 'Désactiver',
      `${m.user_label || m.username} — confirmer ?`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'OK',
          onPress: async () => {
            setBusy(true);
            try {
              await patchFarmMember(m.id, { is_active: next });
              await refresh();
            } catch (e: any) {
              Alert.alert('Erreur', e?.message || 'Mise à jour échouée');
            } finally {
              setBusy(false);
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.container}>

<TextInput
        style={styles.search}
        placeholder="Rechercher…"
        placeholderTextColor={colors.muted}
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
      />

      <View style={{ marginVertical: 12 }}>
        <PrimaryButton
          label="Créer un compte"
          onPress={() => setOpen(true)}
          disabled={!online || busy}
        />
      </View>

      <FlatList
        style={{ marginTop: 12, flex: 1 }}
        data={filtered}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={
          <Text style={styles.empty}>Aucun compte.</Text>
        }
        renderItem={({ item }) => (
          <Pressable style={styles.card} onPress={() => toggleActive(item)}>
            <View style={styles.cardTop}>
              <Text style={styles.cardTitle}>
                {item.user_label || item.username}
              </Text>
              <Badge
                label={item.is_active ? 'Actif' : 'Inactif'}
                tone={item.is_active ? 'ok' : 'off'}
              />
            </View>
            <Text style={styles.cardSub}>@{item.username}</Text>
            <Text style={styles.cardSub}>{roleLabel(item)}</Text>
            <Text style={styles.hint}>Toucher pour activer / désactiver</Text>
          </Pressable>
        )}
      />

      <KeyboardModalShell visible={open} onClose={() => setOpen(false)}>
            <Text style={styles.modalTitle}>Créer un compte</Text>
            <Text style={styles.pageSub}>
              Gérant ou coursier. Les autres employés n’ont pas de compte.
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Prénom"
              placeholderTextColor={colors.muted}
              value={firstName}
              onChangeText={setFirstName}
            />
            <TextInput
              style={styles.input}
              placeholder="Nom"
              placeholderTextColor={colors.muted}
              value={lastName}
              onChangeText={setLastName}
            />
            <TextInput
              style={styles.input}
              placeholder="Adresse e-mail"
              placeholderTextColor={colors.muted}
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <TextInput
              style={styles.input}
              placeholder="Téléphone (facultatif)"
              placeholderTextColor={colors.muted}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
            />
            <Text style={styles.label}>Rôle</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={{ flexGrow: 0, marginBottom: 14 }}
            >
              {roles.map((r) => (
                <Pressable
                  key={r.code}
                  style={[
                    styles.chip,
                    roleCode === r.code && styles.chipOn,
                  ]}
                  onPress={() => setRoleCode(r.code)}
                >
                  <Text
                    style={[
                      styles.chipText,
                      roleCode === r.code && styles.chipTextOn,
                    ]}
                  >
                    {r.name || r.code}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <PrimaryButton
              label={busy ? 'Envoi…' : 'Créer le compte'}
              onPress={saveInvite}
              disabled={busy}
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
  container: {
    flex: 1,
    padding: spacing.xl,
    backgroundColor: colors.bg,
  },
  pageTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 10, marginTop: 2 },
  search: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    color: colors.ink,
  },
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
    maxHeight: '80%',
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: colors.ink },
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
    marginTop: 14,
    marginBottom: 8,
    fontWeight: '700',
    color: colors.ink,
  },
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
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  chipText: { color: colors.ink, fontWeight: '600', fontSize: 13 },
  chipTextOn: { color: '#fff' },
  cancel: {
    textAlign: 'center',
    color: colors.muted,
    fontWeight: '600',
    marginTop: 14,
    marginBottom: 8,
  },
});
