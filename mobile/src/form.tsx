import React, { useContext, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  View,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { blockStyles } from './blocks';
import { Icon } from './components/Icon';
import { FormScroll, KeyboardModalShell } from './keyboard';
import { Reveal } from './motion';
import { colors, shadow } from './theme';
import { fs, useLargeText } from './textScale';

/** Blocs de saisie des maquettes : liste déroulante, compteur, choix, dates. */

/**
 * Page défilante. Le bouton d'action fait partie du contenu : rien ne flotte
 * au-dessus de la barre d'onglets.
 */
export function FormPage({
  children,
  footer,
  action,
  busy = false,
  onRefresh,
}: {
  children: React.ReactNode;
  /** Bouton d'enregistrement, à la fin du formulaire. */
  footer?: React.ReactNode;
  /** Bouton de création, en haut d'une liste. */
  action?: React.ReactNode;
  busy?: boolean;
  /** Tirer vers le bas pour recharger. */
  onRefresh?: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Dans un onglet, la barre couvre déjà la zone de gestes du téléphone.
  const inTab = useContext(BottomTabBarHeightContext) !== undefined;
  return (
    <FormScroll
      style={styles.page}
      contentContainerStyle={[
        blockStyles.content,
        !inTab && { paddingBottom: insets.bottom + 36 },
      ]}
      refreshControl={
        onRefresh && (
          <RefreshControl
            refreshing={busy}
            onRefresh={onRefresh}
            colors={[colors.accent]}
            tintColor={colors.accent}
          />
        )
      }
    >
      <Reveal style={styles.body}>
        {action}
        {children}
        {!!footer && <View style={styles.footer}>{footer}</View>}
      </Reveal>
    </FormScroll>
  );
}

export function Label({ text }: { text: string }) {
  const big = useLargeText();
  return <Text style={[styles.label, { fontSize: fs(13, big) }]}>{text}</Text>;
}

/** Deux champs côte à côte. */
export function Pair({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.pair}>
      {React.Children.map(children, (c) => (
        <View style={styles.flex}>{c}</View>
      ))}
    </View>
  );
}

export function TextBox({
  label,
  multiline,
  ...props
}: TextInputProps & { label?: string }) {
  const big = useLargeText();
  return (
    <View>
      {!!label && <Label text={label} />}
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.muted}
        multiline={multiline}
        {...props}
        style={[styles.input, multiline && styles.multiline, big && { fontSize: fs(15, big) }]}
      />
    </View>
  );
}

export type Option = { key: string; label: string; hint?: string };

/** Liste déroulante avec recherche dès que la liste est longue. */
export function SelectField({
  label,
  value,
  options,
  onChange,
  placeholder = 'Choisir…',
  empty = 'Rien à choisir. Synchronisez d’abord.',
  clearLabel,
}: {
  label?: string;
  value: string;
  options: Option[];
  onChange: (key: string) => void;
  placeholder?: string;
  empty?: string;
  /** Ajoute une première ligne qui vide le choix. */
  clearLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const current = options.find((o) => o.key === value);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hits = q
      ? options.filter((o) =>
          `${o.label} ${o.hint || ''}`.toLowerCase().includes(q)
        )
      : options;
    return hits.slice(0, 60);
  }, [options, query]);

  const pick = (key: string) => {
    onChange(key);
    setOpen(false);
    setQuery('');
  };
  const rows = clearLabel ? [{ key: '', label: clearLabel } as Option, ...shown] : shown;

  return (
    <View>
      {!!label && <Label text={label} />}
      <Pressable
        style={[styles.input, styles.select]}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label || 'Choix'} : ${current?.label || clearLabel || placeholder}`}
      >
        <Text
          style={[styles.selectText, !current && { color: colors.muted }]}
          numberOfLines={1}
        >
          {current?.label || clearLabel || placeholder}
        </Text>
        <View style={styles.chevron}>
          <Icon name="back" size={18} color={colors.iconMuted} />
        </View>
      </Pressable>
      <KeyboardModalShell visible={open} onClose={() => setOpen(false)}>
        <Text style={styles.sheetTitle}>{label || 'Choisir'}</Text>
        {options.length > 8 && (
          <TextInput
            style={[styles.input, { marginBottom: 8 }]}
            placeholder="Rechercher…"
            placeholderTextColor={colors.muted}
            value={query}
            onChangeText={setQuery}
            autoCapitalize="none"
          />
        )}
        {rows.length === 0 && (
          <Text style={styles.hint}>{options.length ? 'Aucun résultat.' : empty}</Text>
        )}
        {rows.map((o) => (
          <Pressable
            key={o.key || 'vide'}
            style={styles.option}
            onPress={() => pick(o.key)}
            accessibilityRole="button"
          >
            <View style={styles.flex}>
              <Text style={styles.optionText}>{o.label}</Text>
              {!!o.hint && <Text style={styles.hint}>{o.hint}</Text>}
            </View>
            {o.key === value && <Icon name="check" color={colors.accent} />}
          </Pressable>
        ))}
        {options.length > shown.length && !query && (
          <Text style={styles.hint}>
            {options.length - shown.length} autres : utilisez la recherche.
          </Text>
        )}
      </KeyboardModalShell>
    </View>
  );
}

/** Compteur à gros boutons ; le nombre reste modifiable au clavier. */
export function Stepper({
  label,
  value,
  onChange,
  unit,
  min = 0,
}: {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  unit?: string;
  min?: number;
}) {
  const n = Number(value.replace(',', '.')) || 0;
  const set = (next: number) =>
    onChange(String(Math.max(min, Math.round(next * 1000) / 1000)));
  return (
    <View>
      {!!label && <Label text={label} />}
      <View style={styles.stepper}>
        <Pressable
          style={styles.stepBtn}
          onPress={() => set(n - 1)}
          accessibilityRole="button"
          accessibilityLabel={`Diminuer ${label || ''}`}
        >
          <Text style={styles.stepText}>−</Text>
        </Pressable>
        <View style={styles.stepMid}>
          <TextInput
            style={styles.stepInput}
            value={value}
            onChangeText={(t) => onChange(t.replace(/[^0-9.,]/g, ''))}
            keyboardType="decimal-pad"
            selectTextOnFocus
            placeholder="0"
            placeholderTextColor={colors.muted}
            accessibilityLabel={label}
          />
          {!!unit && <Text style={styles.stepUnit}>{unit}</Text>}
        </View>
        <Pressable
          style={styles.stepBtn}
          onPress={() => set(n + 1)}
          accessibilityRole="button"
          accessibilityLabel={`Augmenter ${label || ''}`}
        >
          <Text style={styles.stepText}>+</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Pastilles à choix unique. */
export function ChipRow({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: { key: string; label: string }[];
  value: string;
  onChange: (key: string) => void;
}) {
  return (
    <View>
      {!!label && <Label text={label} />}
      <View style={styles.chips}>
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable
              key={o.key || 'vide'}
              style={[styles.chip, on && styles.chipOn]}
              onPress={() => onChange(o.key)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
            >
              <Text style={[styles.chipText, on && { color: '#fff' }]}>
                {o.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Date locale AAAA-MM-JJ, décalée de `days` jours. */
export function isoDay(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** « 2026-12-17 » devient « 17/12/2026 ». */
export function frDay(iso?: string | null) {
  const [y, m, d] = (iso || '').slice(0, 10).split('-');
  return d ? `${d}/${m}/${y}` : '';
}

/** Choix d'une échéance en nombre de jours. Vide = pas de date. */
export function DayPicker({
  label,
  value,
  onChange,
  days,
}: {
  label: string;
  value: string;
  onChange: (iso: string) => void;
  days: number[];
}) {
  const name = (n: number) =>
    n === 0 ? 'Aujourd’hui' : n === 1 ? 'Demain' : `Dans ${n} j`;
  return (
    <ChipRow
      label={value ? `${label} : ${frDay(value)}` : label}
      value={value}
      onChange={onChange}
      options={[
        { key: '', label: 'Sans date' },
        ...days.map((n) => ({ key: isoDay(n), label: name(n) })),
      ]}
    />
  );
}

/** Lignes « libellé / valeur » d'une fiche. */
export function InfoCard({
  rows,
}: {
  rows: [label: string, value: string | undefined | null, color?: string][];
}) {
  const shown = rows.filter(([, v]) => !!v);
  return (
    <View style={styles.info}>
      {shown.map(([l, v, color], i) => (
        <View key={l} style={[styles.infoRow, i > 0 && styles.infoLine]}>
          <Text style={styles.infoLabel}>{l}</Text>
          <Text style={[styles.infoValue, !!color && { color }]}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

/** Message après une saisie rangée dans la file d'envoi. */
export async function confirmQueued(title: string, after?: string) {
  const net = await NetInfo.fetch();
  Alert.alert(
    title,
    [
      net.isConnected
        ? 'La saisie part au serveur.'
        : 'Pas de réseau : la saisie partira automatiquement à son retour.',
      after,
    ]
      .filter(Boolean)
      .join('\n')
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  flex: { flex: 1, minWidth: 0 },
  body: { gap: 14 },
  footer: { gap: 10, marginTop: 6 },
  label: {
    color: colors.inkSoft,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 6,
  },
  pair: { flexDirection: 'row', gap: 10 },
  input: {
    minHeight: 54,
    backgroundColor: colors.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.inputLine,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 15,
  },
  multiline: { minHeight: 84, textAlignVertical: 'top' },
  select: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  selectText: { flex: 1, color: colors.ink, fontSize: 15 },
  chevron: { transform: [{ rotate: '-90deg' }] },
  sheetTitle: {
    color: colors.ink,
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 12,
  },
  option: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  optionText: { color: colors.ink, fontSize: 15, fontWeight: '600' },
  hint: { color: colors.muted, fontSize: 13, marginTop: 2 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.inputLine,
    padding: 7,
  },
  stepBtn: {
    width: 52,
    height: 52,
    borderRadius: 15,
    backgroundColor: colors.sand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: { color: colors.ink, fontSize: 26, fontWeight: '700' },
  stepMid: { flex: 1, alignItems: 'center' },
  stepInput: {
    minWidth: 90,
    padding: 0,
    textAlign: 'center',
    color: colors.charcoal,
    fontSize: 26,
    fontWeight: '800',
  },
  stepUnit: { color: colors.muted, fontSize: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.inputLine,
    backgroundColor: colors.surface,
  },
  chipOn: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  chipText: { color: colors.ink, fontSize: 13, fontWeight: '600' },
  info: {
    backgroundColor: colors.surface,
    borderRadius: 22,
    paddingHorizontal: 15,
    paddingVertical: 4,
    ...shadow.soft,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 11,
  },
  infoLine: { borderTopWidth: 1, borderTopColor: colors.lineSoft },
  infoLabel: { color: colors.muted, fontSize: 13 },
  infoValue: {
    flexShrink: 1,
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'right',
  },
});
