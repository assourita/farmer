import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Alert,
  Pressable,
  RefreshControl,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { fetchFarmSettings, patchFarmSettings } from '../api';
import { FormScroll } from '../keyboard';
import { colors, spacing, themeForRole } from '../theme';
import {
  Badge,
  PrimaryButton,
} from '../ui';
import { useShell } from '../shell/ShellContext';

const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'];

export function FarmSettingsScreen() {
  const { roleCode } = useShell();
  const theme = themeForRole(roleCode);
  const [online, setOnline] = useState(true);
  const [busy, setBusy] = useState(false);
  const [currency, setCurrency] = useState('XOF');
  const [language, setLanguage] = useState('fr');
  const [country, setCountry] = useState('ML');
  const [timezone, setTimezone] = useState('Africa/Bamako');
  const [dateFormat, setDateFormat] = useState('DD/MM/YYYY');
  const [eggsPerTray, setEggsPerTray] = useState('30');
  const [paymentMethods, setPaymentMethods] = useState('CASH, MOBILE_MONEY');

  const refresh = useCallback(async () => {
    const net = await NetInfo.fetch();
    setOnline(!!net.isConnected);
    if (!net.isConnected) return;
    try {
      const s = await fetchFarmSettings();
      setCurrency(s.currency || 'XOF');
      setLanguage(s.language || 'fr');
      setCountry(s.country || 'ML');
      setTimezone(s.timezone || 'Africa/Bamako');
      setDateFormat(s.date_format || 'DD/MM/YYYY');
      setEggsPerTray(String(s.eggs_per_tray ?? 30));
      setPaymentMethods((s.payment_methods || []).join(', '));
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Chargement réglages impossible');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      refresh();
    }, [refresh])
  );

  const save = async () => {
    if (!online) {
      Alert.alert('En ligne requis', 'Enregistrement impossible hors ligne.');
      return;
    }
    const eggs = parseInt(eggsPerTray, 10);
    if (!eggs || eggs < 1) {
      Alert.alert('Plateau', 'Indiquez un nombre d’œufs ≥ 1.');
      return;
    }
    const methods = paymentMethods
      .split(/[,;\s]+/)
      .map((m) => m.trim().toUpperCase())
      .filter(Boolean);
    setBusy(true);
    try {
      await patchFarmSettings({
        currency: currency.trim().toUpperCase() || 'XOF',
        language: language.trim() || 'fr',
        country: country.trim().toUpperCase() || 'ML',
        timezone: timezone.trim() || 'Africa/Bamako',
        date_format: dateFormat,
        eggs_per_tray: eggs,
        payment_methods: methods,
      });
      Alert.alert('Enregistré', 'Paramètres régionaux mis à jour.');
      await refresh();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Enregistrement échoué');
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScroll
      contentContainerStyle={styles.container}
      refreshControl={
        <RefreshControl refreshing={busy} onRefresh={refresh} />
      }
    >

<View style={styles.row}>
        <Badge label={online ? 'En ligne' : 'Hors ligne'} tone={online ? 'ok' : 'off'} />
      </View>

<Text style={styles.label}>Devise</Text>
      <TextInput
        style={styles.input}
        value={currency}
        onChangeText={setCurrency}
        autoCapitalize="characters"
        editable={online}
      />

      <Text style={styles.label}>Pays (ISO)</Text>
      <TextInput
        style={styles.input}
        value={country}
        onChangeText={setCountry}
        autoCapitalize="characters"
        maxLength={2}
        editable={online}
      />

      <Text style={styles.label}>Langue</Text>
      <TextInput
        style={styles.input}
        value={language}
        onChangeText={setLanguage}
        autoCapitalize="none"
        editable={online}
      />

      <Text style={styles.label}>Fuseau horaire</Text>
      <TextInput
        style={styles.input}
        value={timezone}
        onChangeText={setTimezone}
        autoCapitalize="none"
        editable={online}
      />

      <Text style={styles.label}>Format date</Text>
      <View style={styles.chips}>
        {DATE_FORMATS.map((fmt) => (
          <Pressable
            key={fmt}
            style={[styles.chip, dateFormat === fmt && styles.chipOn]}
            onPress={() => online && setDateFormat(fmt)}
          >
            <Text
              style={[
                styles.chipText,
                dateFormat === fmt && styles.chipTextOn,
              ]}
            >
              {fmt}
            </Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.label}>Œufs par plateau</Text>
      <TextInput
        style={styles.input}
        value={eggsPerTray}
        onChangeText={setEggsPerTray}
        keyboardType="number-pad"
        editable={online}
      />

      <Text style={styles.label}>Moyens de paiement</Text>
      <TextInput
        style={styles.input}
        value={paymentMethods}
        onChangeText={setPaymentMethods}
        autoCapitalize="characters"
        placeholder="CASH, MOBILE_MONEY, BANK"
        placeholderTextColor={colors.muted}
        editable={online}
      />

      <View style={{ marginVertical: 12 }}>
        <PrimaryButton
          label={busy ? 'Enregistrement…' : 'Enregistrer'}
          onPress={save}
          disabled={!online || busy}
          busy={busy}
        />
      </View>
    </FormScroll>
  );
}

const styles = StyleSheet.create({
  container: { padding: spacing.xl, backgroundColor: colors.bg, flexGrow: 1 },
  row: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: colors.ink },
  pageSub: { color: colors.muted, marginBottom: 12, marginTop: 2 },
  label: {
    marginTop: 12,
    marginBottom: 6,
    fontWeight: '700',
    color: colors.ink,
    fontSize: 13,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    backgroundColor: colors.surface,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.ink,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    borderWidth: 1,
    borderColor: colors.lineSoft,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  chipOn: {
    borderColor: colors.primary,
    backgroundColor: colors.primary,
  },
  chipText: { color: colors.ink, fontWeight: '600', fontSize: 12 },
  chipTextOn: { color: '#fff' },
});
