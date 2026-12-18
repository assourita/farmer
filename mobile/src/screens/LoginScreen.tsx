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
import { colors, shadow } from '../theme';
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
        <View style={[styles.hero, { paddingTop: insets.top + 48 }]}>
          <View style={styles.mark}>
            <Icon name="leaf" size={30} color="#fff" />
          </View>
          <Text style={styles.brand}>FARM MANAGER</Text>
          <Text style={styles.sub}>Gestion d’élevage, même sans réseau</Text>
        </View>

        <View style={styles.panel}>
          <Text style={styles.title}>Connexion</Text>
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
  scroll: { flexGrow: 1 },
  hero: {
    backgroundColor: colors.greenHeader,
    paddingHorizontal: 24,
    paddingBottom: 92,
  },
  mark: {
    width: 58,
    height: 58,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  brand: {
    color: '#fff',
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 1,
  },
  sub: { color: colors.onHeaderMuted, fontSize: 15, marginTop: 4 },
  panel: {
    marginTop: -52,
    marginHorizontal: 16,
    backgroundColor: colors.surface,
    borderRadius: 18,
    padding: 22,
    ...shadow.card,
  },
  title: {
    color: colors.greenDeep,
    fontSize: 21,
    fontWeight: '800',
    marginBottom: 14,
  },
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
  linkWrap: { marginTop: 24, alignItems: 'center', gap: 4 },
  linkMuted: { color: colors.muted, fontSize: 13 },
  link: { color: colors.greenPrimary, fontWeight: '700', fontSize: 15 },
  backWelcome: { marginTop: 18, alignItems: 'center' },
  backWelcomeText: { color: colors.muted, fontWeight: '600' },
});
