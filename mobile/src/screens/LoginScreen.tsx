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
import {
  changePassword,
  isTwoFactorChallenge,
  login,
  resendTwoFactor,
  verifyTwoFactor,
  type LoginResult,
  type TwoFactorChallenge,
} from '../api';
import { WEB_URL } from '../config';
import { persistSession } from '../authSession';
import { Icon } from '../components/Icon';
import { Reveal } from '../motion';
import { colors, shadow } from '../theme';
import {
  Field,
  PrimaryButton,
} from '../ui';

export function LoginScreen({
  onLoggedIn,
}: {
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
  /** Double authentification : code reçu par SMS ou WhatsApp. */
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [code, setCode] = useState('');
  const [info, setInfo] = useState('');

  /** Fin commune : mot de passe provisoire à remplacer, sinon session ouverte. */
  const finish = async (tokens: LoginResult) => {
    if (tokens.must_change_password) {
      setProvisional(tokens);
      return;
    }
    await persistSession(tokens);
    onLoggedIn();
  };

  const submitCode = async () => {
    if (!challenge) return;
    if (!/^\d{6}$/.test(code.trim())) {
      setError('Saisissez les 6 chiffres reçus.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const tokens = await verifyTwoFactor(challenge.challenge, code.trim());
      setChallenge(null);
      setCode('');
      await finish(tokens);
    } catch (e: any) {
      setError(e?.message || 'Code incorrect.');
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (!challenge || loading) return;
    setError('');
    try {
      setChallenge(await resendTwoFactor(challenge.challenge));
      setInfo('Nouveau code envoyé.');
    } catch (e: any) {
      setError(e?.message || 'Renvoi impossible.');
    }
  };

  const cancelCode = () => {
    setChallenge(null);
    setCode('');
    setInfo('');
    setError('');
  };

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
        const res = await login(username.trim(), password);
        if (isTwoFactorChallenge(res)) {
          setChallenge(res);
          setCode('');
          setInfo('');
          return;
        }
        tokens = res;
      }
      await finish(tokens);
    } catch (e: any) {
      setError(e?.message || 'Échec de connexion');
    } finally {
      clearTimeout(slowTimer);
      setSlow(false);
      setLoading(false);
    }
  };

  const [title, lead] = challenge
    ? ['Code de vérification', 'Une étape de plus pour protéger votre compte.']
    : provisional
      ? ['Nouveau mot de passe', 'Votre mot de passe est provisoire : choisissez le vôtre.']
      : ['Bienvenue', 'Connectez-vous à votre espace.'];

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingBottom: insets.bottom + 28 },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <View style={[styles.hero, { paddingTop: insets.top + 36 }]}>
          <View style={styles.glow} />
          <View style={styles.ring} />
          <View style={styles.ringSm} />
          <Reveal>
            <View style={styles.markRow}>
              <View style={styles.mark}>
                <Icon name="leaf" size={24} color={colors.night} />
              </View>
              <Text style={styles.brand}>FARM MANAGER</Text>
            </View>
            <Text style={styles.headline}>{'Votre ferme,\nbien tenue.'}</Text>
            <Text style={styles.sub}>Œufs, lait, ventes et argent, au même endroit.</Text>
          </Reveal>
        </View>

        <Reveal order={2} style={styles.panel}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.lead}>{lead}</Text>
          {challenge ? (
            <>
              <Text style={styles.notice}>
                {challenge.sent
                  ? `Code envoyé par ${challenge.channel === 'SMS' ? 'SMS' : 'WhatsApp'} au ${challenge.phone_hint}.`
                  : "Le code n'a pas pu être envoyé. Demandez-en un nouveau."}
              </Text>
              <Field
                label="Code à 6 chiffres"
                placeholder="000000"
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="sms-otp"
                maxLength={6}
                value={code}
                onChangeText={(t: string) => setCode(t.replace(/\D/g, ''))}
              />
              {!!info && <Text style={styles.notice}>{info}</Text>}
            </>
          ) : provisional ? (
            <>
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
                label="Adresse e-mail"
                placeholder="exemple@ferme.com"
                keyboardType="email-address"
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
              loading
                ? 'Connexion…'
                : challenge
                  ? 'Valider le code'
                  : provisional
                    ? 'Enregistrer'
                    : 'Se connecter'
            }
            onPress={challenge ? submitCode : submit}
            busy={loading}
            disabled={loading}
          />
          {challenge && (
            <View style={styles.codeLinks}>
              <Pressable hitSlop={8} onPress={resend}>
                <Text style={styles.link}>Renvoyer le code</Text>
              </Pressable>
              <Pressable hitSlop={8} onPress={cancelCode}>
                <Text style={styles.linkMuted}>Changer de compte</Text>
              </Pressable>
            </View>
          )}
          {!provisional && !challenge && (
            <Pressable
              hitSlop={8}
              onPress={() => void Linking.openURL(`${WEB_URL}/forgot-password`)}
              style={styles.forgot}
            >
              <Text style={styles.linkMuted}>Mot de passe oublié ?</Text>
            </Pressable>
          )}
        </Reveal>

        <Text style={styles.reserved}>Accès réservé aux utilisateurs autorisés.</Text>

      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1 },
  hero: {
    backgroundColor: colors.night,
    paddingHorizontal: 24,
    paddingBottom: 84,
    borderBottomLeftRadius: 36,
    borderBottomRightRadius: 36,
    overflow: 'hidden',
  },
  glow: {
    position: 'absolute',
    right: -90,
    top: -60,
    width: 300,
    height: 300,
    borderRadius: 150,
    backgroundColor: 'rgba(227, 199, 156, 0.12)',
  },
  ring: {
    position: 'absolute',
    right: -50,
    top: -20,
    width: 220,
    height: 220,
    borderRadius: 110,
    borderWidth: 1,
    borderColor: 'rgba(227, 199, 156, 0.3)',
  },
  ringSm: {
    position: 'absolute',
    right: 0,
    top: 30,
    width: 120,
    height: 120,
    borderRadius: 60,
    borderWidth: 1,
    borderColor: 'rgba(227, 199, 156, 0.18)',
  },
  markRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  mark: {
    width: 46,
    height: 46,
    borderRadius: 15,
    backgroundColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 2,
  },
  headline: {
    marginTop: 34,
    color: '#fff',
    fontSize: 36,
    lineHeight: 41,
    fontWeight: '800',
    letterSpacing: -1.2,
  },
  sub: { color: colors.onHeaderMuted, fontSize: 15, marginTop: 10 },
  panel: {
    marginTop: -48,
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: 28,
    padding: 22,
    ...shadow.card,
  },
  title: {
    color: colors.ink,
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginBottom: 4,
  },
  lead: { color: colors.muted, fontSize: 14, marginBottom: 18 },
  error: {
    color: colors.danger,
    fontWeight: '600',
    marginBottom: 10,
    fontSize: 13,
  },
  notice: { color: colors.muted, marginBottom: 10, fontSize: 13 },
  forgot: { marginTop: 16, alignItems: 'center' },
  codeLinks: {
    marginTop: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  reserved: { marginTop: 22, textAlign: 'center', color: colors.muted, fontSize: 13 },
  linkMuted: { color: colors.muted, fontSize: 13 },
  link: { color: colors.accent, fontWeight: '700', fontSize: 15 },
});
