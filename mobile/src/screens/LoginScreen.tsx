import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Linking,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { changePassword, login, type LoginResult } from '../api';
import { WEB_URL } from '../config';
import { persistSession } from '../authSession';
import { colors, radius, spacing, typography, shadow } from '../theme';
import {
  Field,
  PrimaryButton,
} from '../ui';

export function LoginScreen({
  navigation,
  onLoggedIn,
}: {
  navigation?: any;
  onLoggedIn: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);
  /** Session ouverte avec un mot de passe provisoire, à remplacer. */
  const [provisional, setProvisional] = useState<LoginResult | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');

  const submit = async () => {
    if (!username.trim() || !password) {
      setError('Identifiant et mot de passe requis.');
      return;
    }
    if (provisional && newPassword.length < 8) {
      setError('8 caractères au moins.');
      return;
    }
    if (provisional && newPassword !== confirm) {
      setError('Les deux mots de passe sont différents.');
      return;
    }
    setLoading(true);
    setError('');
    const slowTimer = setTimeout(() => setSlow(true), 5000);
    try {
      let tokens: LoginResult;
      if (provisional) {
        tokens = await changePassword(provisional.access, password, newPassword);
        // Si la suite échoue, on se reconnecte avec le nouveau mot de passe.
        setPassword(newPassword);
        setProvisional(null);
      } else {
        tokens = await login(username.trim(), password);
        if (tokens.must_change_password) {
          setProvisional(tokens);
          return;
        }
      }
      await persistSession(tokens);
      onLoggedIn();
    } catch (e: any) {
      setError(e?.message || 'Échec de connexion');
    } finally {
      clearTimeout(slowTimer);
      setSlow(false);
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { paddingTop: insets.top + 16 }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.orbA} />
      <View style={styles.orbB} />
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + 28 },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <View style={styles.hero}>
          <View style={styles.mark}>
            <Text style={styles.markText}>FM</Text>
          </View>
          <Text style={styles.brand}>FARM MANAGER</Text>
          <Text style={styles.title}>Bon retour</Text>
          <Text style={styles.sub}>
            Connectez-vous pour reprendre le terrain, les stocks et la finance.
          </Text>
        </View>

        <View style={styles.panel}>
          {provisional ? (
            <>
              <Text style={styles.notice}>
                Votre mot de passe est provisoire. Choisissez le vôtre.
              </Text>
              <Field
                label="Nouveau mot de passe"
                secureTextEntry
                autoCapitalize="none"
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <Field
                label="Confirmer"
                secureTextEntry
                autoCapitalize="none"
                value={confirm}
                onChangeText={setConfirm}
              />
            </>
          ) : (
            <>
              <Field
                label="Identifiant"
                placeholder="ex. awa.traore"
                autoCapitalize="none"
                autoCorrect={false}
                value={username}
                onChangeText={setUsername}
              />
              <Field
                label="Mot de passe"
                placeholder="••••••••"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
            </>
          )}
          {!!error && <Text style={styles.error}>{error}</Text>}
          {slow && (
            <Text style={styles.notice}>
              Le serveur se réveille, cela peut prendre une à deux minutes.
            </Text>
          )}

          <PrimaryButton
            label={
              loading ? 'Connexion…' : provisional ? 'Enregistrer' : 'Se connecter'
            }
            onPress={submit}
            busy={loading}
            disabled={loading}
          />
          {!provisional && (
            <Pressable
              onPress={() => void Linking.openURL(`${WEB_URL}/forgot-password`)}
              style={styles.forgot}
            >
              <Text style={styles.linkMuted}>Mot de passe oublié ?</Text>
            </Pressable>
          )}
        </View>

        <Pressable
          onPress={() => navigation?.navigate?.('Onboard')}
          style={styles.linkWrap}
        >
          <Text style={styles.linkMuted}>Nouvelle exploitation ?</Text>
          <Text style={styles.link}>Créer ma ferme</Text>
        </Pressable>

        {!!navigation && (
          <Pressable
            onPress={() => navigation.navigate('Welcome')}
            style={styles.backWelcome}
          >
            <Text style={styles.backWelcomeText}>← Présentation</Text>
          </Pressable>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  orbA: {
    position: 'absolute',
    top: -80,
    right: -60,
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: colors.greenSoft,
    opacity: 0.85,
  },
  orbB: {
    position: 'absolute',
    bottom: 40,
    left: -90,
    width: 260,
    height: 260,
    borderRadius: 130,
    backgroundColor: colors.greenMist,
    opacity: 0.9,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: spacing.xxl,
    justifyContent: 'center',
  },
  hero: { marginBottom: 22, alignItems: 'flex-start' },
  mark: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: colors.greenPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    ...shadow.card,
  },
  markText: { color: '#fff', fontWeight: '900', fontSize: 18 },
  brand: { ...typography.brand, color: colors.greenDeep, marginBottom: 8 },
  title: { ...typography.hero, color: colors.ink, fontSize: 28 },
  sub: {
    ...typography.subtitle,
    color: colors.muted,
    marginTop: 8,
  },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 18,
    ...shadow.card,
  },
  error: {
    color: colors.danger,
    fontWeight: '600',
    marginBottom: 10,
    fontSize: 13,
  },
  notice: { color: colors.muted, marginBottom: 10, fontSize: 13 },
  forgot: { marginTop: 14, alignItems: 'center' },
  linkWrap: {
    marginTop: 22,
    alignItems: 'center',
    gap: 4,
  },
  linkMuted: { color: colors.muted, fontSize: 13 },
  link: {
    color: colors.greenPrimary,
    fontWeight: '800',
    fontSize: 15,
  },
  backWelcome: { marginTop: 18, alignItems: 'center' },
  backWelcomeText: { color: colors.muted, fontWeight: '600' },
});
