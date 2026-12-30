import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Icon, IconName } from './components/Icon';
import { colors } from './theme';
import { fs, useLargeText } from './textScale';

/** Blocs communs des maquettes : bandeaux, chiffres clés, listes, filtres. */

export type Tone = 'ok' | 'warn' | 'danger' | 'info' | 'neutral';

const TONES: Record<Tone, { bg: string; fg: string; icon: string }> = {
  ok: { bg: colors.greenSoft, fg: colors.greenHeader, icon: colors.greenPrimary },
  warn: { bg: colors.warnSoft, fg: '#92400E', icon: '#B45309' },
  danger: { bg: colors.dangerSoft, fg: '#991B1B', icon: colors.danger },
  info: { bg: colors.infoSoft, fg: '#1E40AF', icon: colors.info },
  neutral: { bg: '#EEF1EE', fg: '#4B5563', icon: '#334155' },
};

export function Pill({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const t = TONES[tone];
  return (
    <View style={[styles.pill, { backgroundColor: t.bg }]}>
      <Text style={[styles.pillText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

export function Banner({
  icon,
  text,
  tone = 'info',
  action,
  onPress,
}: {
  icon: IconName;
  text: string;
  tone?: Tone;
  action?: string;
  onPress?: () => void;
}) {
  const t = TONES[tone];
  return (
    <Pressable
      style={[styles.banner, { backgroundColor: t.bg }]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
    >
      <Icon name={icon} size={18} color={t.fg} />
      <Text style={[styles.bannerText, { color: t.fg }]}>{text}</Text>
      {!!action && (
        <Text style={[styles.bannerAction, { color: t.fg }]}>{action}</Text>
      )}
    </Pressable>
  );
}

/** État réseau + file d'envoi, en tête de chaque accueil. */
export function SyncBanner({
  online,
  pending,
  busy,
  onPress,
}: {
  online: boolean;
  pending: number;
  busy?: boolean;
  onPress?: () => void;
}) {
  const waiting = `${pending} saisie${pending > 1 ? 's' : ''} en attente`;
  if (busy) return <Banner icon="sync" tone="info" text="Synchronisation…" />;
  if (!online) {
    return (
      <Banner
        icon="wifiOff"
        tone="warn"
        text={pending > 0 ? `Hors ligne · ${waiting}` : 'Hors ligne'}
        action={pending > 0 ? 'Voir' : undefined}
        onPress={pending > 0 ? onPress : undefined}
      />
    );
  }
  if (pending > 0) {
    return (
      <Banner icon="sync" tone="warn" text={waiting} action="Voir" onPress={onPress} />
    );
  }
  return <Banner icon="check" tone="ok" text="Synchronisé" />;
}

export function Greeting({ name, subtitle }: { name?: string; subtitle: string }) {
  return (
    <View>
      <Text style={styles.greetSub}>{subtitle}</Text>
      <Text style={styles.greetName}>{name ? `Bonjour ${name.split(' ')[0]}` : 'Bonjour'}</Text>
    </View>
  );
}

export type Kpi = {
  label: string;
  value: string | number;
  hint?: string;
  hintTone?: 'ok' | 'danger' | 'neutral';
  onPress?: () => void;
};

export function KpiGrid({ items }: { items: Kpi[] }) {
  const big = useLargeText();
  return (
    <View style={styles.grid}>
      {items.map((k) => (
        <Pressable
          key={k.label}
          style={styles.kpi}
          onPress={k.onPress}
          disabled={!k.onPress}
          accessibilityLabel={`${k.label} : ${k.value}${k.hint ? `, ${k.hint}` : ''}`}
        >
          <Text style={[styles.kpiLabel, { fontSize: fs(12, big) }]}>{k.label}</Text>
          <Text style={[styles.kpiValue, { fontSize: fs(20, big) }]} numberOfLines={1} adjustsFontSizeToFit>
            {k.value}
          </Text>
          {!!k.hint && (
            <Text
              style={[
                styles.kpiHint,
                k.hintTone === 'ok' && { color: colors.greenSecondary },
                k.hintTone === 'danger' && { color: colors.danger },
              ]}
            >
              {k.hint}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

export type QuickAction = {
  label: string;
  hint?: string;
  icon: IconName;
  onPress: () => void;
};

/** Quatre raccourcis : le premier en vert, le second en ocre, les autres en blanc. */
export function ActionGrid({ actions }: { actions: QuickAction[] }) {
  const big = useLargeText();
  return (
    <View style={styles.grid}>
      {actions.map((a, i) => {
        const fg = i < 2 ? '#fff' : colors.greenHeader;
        return (
          <Pressable
            key={a.label}
            style={({ pressed }) => [
              styles.action,
              i === 0 && { backgroundColor: colors.greenPrimary, borderWidth: 0 },
              i === 1 && { backgroundColor: colors.ochreFill, borderWidth: 0 },
              pressed && { opacity: 0.85 },
            ]}
            onPress={a.onPress}
            accessibilityRole="button"
          >
            <Icon name={a.icon} size={big ? 30 : 20} color={fg} />
            <View style={styles.flex}>
              <Text style={[styles.actionText, { color: fg, fontSize: fs(14, big) }]}>{a.label}</Text>
              {!!a.hint && (
                <Text style={[styles.actionHint, { color: fg }]}>{a.hint}</Text>
              )}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export function SectionHead({
  title,
  action,
  onAction,
}: {
  title: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHead}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {!!action && (
        <Pressable onPress={onAction} hitSlop={12} accessibilityRole="button">
          <Text style={styles.sectionAction}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Carte blanche qui regroupe des ListRow séparées par un trait. */
export function ListCard({
  children,
  empty,
}: {
  children?: React.ReactNode;
  empty?: string;
}) {
  const rows = React.Children.toArray(children);
  return (
    <View style={styles.listCard}>
      {rows.length === 0 ? (
        <Text style={styles.empty}>{empty || 'Rien à afficher.'}</Text>
      ) : (
        rows.map((row, i) => (
          <View key={i} style={i > 0 && styles.rowLine}>
            {row}
          </View>
        ))
      )}
    </View>
  );
}

export function ListRow({
  icon,
  tone = 'ok',
  title,
  subtitle,
  lines = 2,
  pill,
  pillTone,
  value,
  valueColor,
  onPress,
}: {
  icon: IconName;
  tone?: Tone;
  title: string;
  subtitle?: string;
  /** Nombre de lignes du sous-titre avant coupure. */
  lines?: number;
  pill?: string;
  pillTone?: Tone;
  value?: string;
  valueColor?: string;
  onPress?: () => void;
}) {
  const t = TONES[tone];
  const big = useLargeText();
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
    >
      <View style={[styles.rowIcon, { backgroundColor: t.bg }, big && { width: 52, height: 52 }]}>
        <Icon name={icon} size={big ? 28 : 20} color={t.icon} />
      </View>
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, { fontSize: fs(14, big) }]} numberOfLines={big ? 3 : 2}>
          {title}
        </Text>
        {!!subtitle && (
          <Text style={[styles.rowSub, { fontSize: fs(12, big) }]} numberOfLines={lines}>
            {subtitle}
          </Text>
        )}
      </View>
      {!!value && (
        <Text style={[styles.rowValue, !!valueColor && { color: valueColor }]}>
          {value}
        </Text>
      )}
      {!!pill && <Pill label={pill} tone={pillTone || tone} />}
    </Pressable>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
}) {
  return (
    <View style={styles.seg} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            style={[styles.segItem, on && styles.segOn]}
            onPress={() => onChange(o.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Text
              style={[styles.segText, on && styles.segTextOn]}
              numberOfLines={1}
            >
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Grand montant sur fond vert. */
export function TotalCard({
  label,
  amount,
  note,
}: {
  label: string;
  amount: number;
  note?: string;
}) {
  return (
    <View style={styles.total}>
      <Text style={styles.totalLabel}>{label}</Text>
      <Text style={styles.totalAmount} numberOfLines={1} adjustsFontSizeToFit>
        {formatFcfa(amount)} FCFA
      </Text>
      {!!note && <Text style={styles.totalLabel}>{note}</Text>}
    </View>
  );
}

/** Barres horizontales comparées à la plus grande valeur. */
export function BarList({
  items,
}: {
  items: { label: string; value: number; text: string; color?: string }[];
}) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <View style={[styles.listCard, styles.bars]}>
      {items.map((i, n) => (
        <View key={`${i.label}-${n}`}>
          <View style={styles.barHead}>
            <Text style={styles.barLabel}>{i.label}</Text>
            <Text style={styles.barText}>{i.text}</Text>
          </View>
          <View style={styles.barTrack}>
            <View
              style={[
                styles.barFill,
                { width: `${Math.max(0, (i.value / max) * 100)}%` },
                !!i.color && { backgroundColor: i.color },
              ]}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

/** Pied d'écran fixe, au-dessus de la zone de gestes du téléphone. */
export function BottomBar({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 14) }]}>
      {children}
    </View>
  );
}

export function formatFcfa(raw?: string | number | null) {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n)) return '—';
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Montant abrégé pour les tuiles : 3 800 000 devient « 3,8 M ». */
export function shortFcfa(raw?: string | number | null) {
  const n = Number(raw ?? 0);
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) < 1_000_000) return formatFcfa(n);
  return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '').replace('.', ',')} M`;
}

export const blockStyles = StyleSheet.create({
  /** Contenu défilant standard d'un écran. */
  content: {
    padding: 14,
    paddingBottom: 32,
    gap: 12,
    backgroundColor: colors.bg,
    flexGrow: 1,
  },
});

const styles = StyleSheet.create({
  total: {
    backgroundColor: colors.greenDeep,
    borderRadius: 16,
    padding: 16,
    gap: 2,
  },
  totalLabel: { color: colors.onHeaderMuted, fontSize: 13 },
  totalAmount: { color: '#fff', fontSize: 24, fontWeight: '800' },
  bars: { paddingVertical: 14, gap: 12 },
  barHead: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  barLabel: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '600' },
  barText: { color: colors.muted, fontSize: 13 },
  barTrack: {
    height: 8,
    marginTop: 5,
    borderRadius: 4,
    backgroundColor: '#E5EAE6',
    overflow: 'hidden',
  },
  barFill: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.greenPrimary,
  },
  flex: { flex: 1, minWidth: 0 },
  pill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: 'center',
  },
  pillText: { fontSize: 11, fontWeight: '700' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 42,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  bannerText: { flex: 1, fontSize: 13, fontWeight: '600' },
  bannerAction: {
    fontSize: 13,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  greetSub: { color: colors.muted, fontSize: 13 },
  greetName: {
    color: colors.greenDeep,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.2,
    marginTop: 2,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  kpi: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    padding: 12,
  },
  kpiLabel: { color: colors.muted, fontSize: 12 },
  kpiValue: {
    color: colors.greenDeep,
    fontSize: 20,
    fontWeight: '700',
    marginTop: 2,
  },
  kpiHint: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 2 },
  action: {
    flexGrow: 1,
    flexBasis: '45%',
    minHeight: 58,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 13,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  actionText: { fontSize: 14, fontWeight: '700' },
  actionHint: { fontSize: 12, marginTop: 2 },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  sectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '700' },
  sectionAction: { color: colors.greenPrimary, fontSize: 13, fontWeight: '600' },
  listCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  empty: { color: colors.muted, fontSize: 14, paddingVertical: 16 },
  rowLine: { borderTopWidth: 1, borderTopColor: '#EEF1EE' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
  },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  rowSub: { color: colors.muted, fontSize: 12, marginTop: 2 },
  rowValue: { color: colors.ink, fontSize: 14, fontWeight: '700' },
  seg: {
    flexDirection: 'row',
    backgroundColor: '#E7ECE8',
    borderRadius: 12,
    padding: 4,
  },
  segItem: {
    flex: 1,
    minHeight: 38,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segOn: { backgroundColor: colors.surface, elevation: 1 },
  segText: { color: '#55615A', fontSize: 13, fontWeight: '600' },
  segTextOn: { color: colors.greenHeader },
  bottom: {
    gap: 10,
    paddingTop: 12,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
