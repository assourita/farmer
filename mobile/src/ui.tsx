import React from 'react';
import {
  View,
  Text,
  Pressable,
  StyleSheet,
  ViewStyle,
  TextStyle,
  ActivityIndicator,
  TextInput,
  TextInputProps,
} from 'react-native';
import { KeyboardSafe } from './keyboard';
import { fs, useLargeText } from './textScale';
import { colors, radius, shadow, spacing, typography } from './theme';

export function Screen({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <KeyboardSafe style={[styles.screen, style]}>{children}</KeyboardSafe>
  );
}

export function Card({
  children,
  onPress,
  style,
}: {
  children: React.ReactNode;
  onPress?: () => void;
  style?: ViewStyle;
}) {
  if (onPress) {
    return (
      <Pressable style={[styles.card, style]} onPress={onPress}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const big = useLargeText();
  return (
    <Pressable
      style={[styles.btn, (disabled || busy) && styles.btnDisabled, big && { minHeight: 60 }]}
      onPress={onPress}
      disabled={disabled || busy}
    >
      {busy ? (
        <ActivityIndicator color="#fff" />
      ) : (
        <Text style={[styles.btnText, { fontSize: fs(16, big) }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function GhostButton({
  label,
  onPress,
  disabled,
  tone = 'default',
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  tone?: 'default' | 'danger';
}) {
  const danger = tone === 'danger';
  return (
    <Pressable
      style={[
        styles.ghostBtn,
        danger && styles.ghostBtnDanger,
        disabled && styles.btnDisabled,
      ]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text
        style={[styles.ghostBtnText, danger && styles.ghostBtnDangerText]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function Field({
  label,
  error,
  ...props
}: TextInputProps & { label?: string; error?: string }) {
  return (
    <View style={styles.field}>
      {!!label && <Text style={styles.fieldLabel}>{label}</Text>}
      <TextInput
        {...props}
        placeholderTextColor={colors.muted}
        style={[styles.input, props.style, !!error && styles.inputError]}
      />
      {!!error && <Text style={styles.fieldError}>{error}</Text>}
    </View>
  );
}

export function StepRail({ step, total }: { step: number; total: number }) {
  return (
    <View style={styles.rail}>
      {Array.from({ length: total }, (_, i) => {
        const n = i + 1;
        const done = n < step;
        const active = n === step;
        return (
          <View
            key={n}
            style={[
              styles.railDot,
              done && styles.railDone,
              active && styles.railActive,
            ]}
          >
            <Text
              style={[
                styles.railDotText,
                (done || active) && styles.railDotTextOn,
              ]}
            >
              {n}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  hint,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  hint?: string;
}) {
  return (
    <Pressable
      style={[styles.chip, selected && styles.chipOn]}
      onPress={onPress}
    >
      <Text style={[styles.chipText, selected && styles.chipTextOn]}>
        {label}
      </Text>
      {!!hint && (
        <Text style={[styles.chipHint, selected && styles.chipTextOn]}>
          {hint}
        </Text>
      )}
    </Pressable>
  );
}

export function Badge({
  label,
  tone = 'ok',
}: {
  label: string;
  tone?: 'ok' | 'off' | 'warn' | 'danger';
}) {
  const map: Record<string, ViewStyle> = {
    ok: styles.badgeOk,
    off: styles.badgeOff,
    warn: styles.badgeWarn,
    danger: styles.badgeDanger,
  };
  const textMap: Record<string, TextStyle> = {
    ok: { color: colors.greenDeep },
    off: { color: colors.muted },
    warn: { color: '#92400E' },
    danger: { color: colors.danger },
  };
  return (
    <View style={[styles.badge, map[tone]]}>
      <Text style={[styles.badgeText, textMap[tone]]}>{label}</Text>
    </View>
  );
}

export function StatTile({
  label,
  value,
  warn,
  onPress,
}: {
  label: string;
  value: string | number;
  warn?: boolean;
  onPress?: () => void;
}) {
  const body = (
    <>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
    </>
  );
  if (onPress) {
    return (
      <Pressable
        style={[styles.stat, warn && styles.statWarn]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${value}`}
      >
        {body}
      </Pressable>
    );
  }
  return (
    <View style={[styles.stat, warn && styles.statWarn]}>{body}</View>
  );
}

export function HeroBlock({
  title,
  subtitle,
  eyebrow,
  accent,
  children,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  accent?: string;
  children?: React.ReactNode;
}) {
  return (
    <View style={[styles.hero, accent ? { backgroundColor: accent } : null]}>
      <View style={styles.heroGlow} />
      {!!eyebrow && <Text style={styles.heroEyebrow}>{eyebrow}</Text>}
      <Text style={styles.heroTitle}>{title}</Text>
      {!!subtitle && <Text style={styles.heroSub}>{subtitle}</Text>}
      {children}
    </View>
  );
}

export function PageHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle?: string;
}) {
  return (
    <View style={styles.pageHead}>
      <Text style={styles.pageTitle}>{title}</Text>
      {!!subtitle && <Text style={styles.pageSub}>{subtitle}</Text>}
    </View>
  );
}

export function RoleBanner({
  eyebrow,
  title,
  subtitle,
  accent,
}: {
  eyebrow: string;
  title: string;
  subtitle?: string;
  accent: string;
}) {
  return (
    <View style={[styles.roleBanner, { backgroundColor: accent }]}>
      <View style={styles.roleBannerGlow} />
      <Text style={styles.roleBannerEyebrow}>{eyebrow}</Text>
      <Text style={styles.roleBannerTitle}>{title}</Text>
      {!!subtitle && <Text style={styles.roleBannerSub}>{subtitle}</Text>}
    </View>
  );
}

export function Panel({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.panel, style]}>{children}</View>;
}

export function SectionLabel({ label }: { label: string }) {
  return <Text style={styles.sectionLabel}>{label}</Text>;
}

export function QuickLink({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
}) {
  return (
    <Card onPress={onPress} style={styles.quick}>
      <View style={styles.quickRow}>
        <View style={styles.quickMeta}>
          <Text style={styles.quickTitle}>{title}</Text>
          {!!subtitle && <Text style={styles.quickSub}>{subtitle}</Text>}
        </View>
        <Text style={styles.quickChevron}>›</Text>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    padding: spacing.lg,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadow.soft,
  },
  btn: {
    backgroundColor: colors.greenPrimary,
    borderRadius: 14,
    minHeight: 54,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  btnDisabled: { opacity: 0.5 },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  ghostBtn: {
    borderRadius: 14,
    minHeight: 54,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: colors.inputLine,
    backgroundColor: colors.surface,
  },
  ghostBtnText: {
    color: colors.greenDeep,
    fontWeight: '700',
    fontSize: 15,
  },
  ghostBtnDanger: {
    borderColor: '#FECACA',
    backgroundColor: colors.dangerSoft,
  },
  ghostBtnDangerText: {
    color: colors.danger,
  },
  field: { marginBottom: 12 },
  fieldLabel: {
    ...typography.label,
    color: colors.inkSoft,
    marginBottom: 6,
  },
  input: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: colors.inputLine,
    minHeight: 50,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: colors.ink,
    fontSize: 15,
  },
  inputError: { borderColor: colors.danger },
  fieldError: {
    color: colors.danger,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  rail: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 6,
    marginBottom: 16,
  },
  railDot: {
    flex: 1,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.lineSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railDone: { backgroundColor: colors.greenSecondary },
  railActive: { backgroundColor: colors.greenPrimary },
  railDotText: { fontWeight: '800', fontSize: 12, color: colors.muted },
  railDotTextOn: { color: '#fff' },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
    backgroundColor: colors.surface,
  },
  chipOn: {
    borderColor: colors.greenPrimary,
    backgroundColor: colors.greenSoft,
  },
  chipText: { fontWeight: '700', color: colors.ink, fontSize: 14 },
  chipTextOn: { color: colors.greenDeep },
  chipHint: { color: colors.muted, fontSize: 11, marginTop: 2 },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  badgeOk: { backgroundColor: colors.greenSoft },
  badgeOff: { backgroundColor: colors.lineSoft },
  badgeWarn: { backgroundColor: colors.warnSoft },
  badgeDanger: { backgroundColor: colors.dangerSoft },
  badgeText: { fontWeight: '700', fontSize: 12 },
  stat: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: spacing.md,
    marginBottom: spacing.sm,
    ...shadow.soft,
  },
  statWarn: {
    borderColor: '#fde68a',
    backgroundColor: '#fffaf3',
  },
  statLabel: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  statValue: {
    color: colors.ink,
    fontSize: 22,
    fontWeight: '800',
    marginTop: 4,
    letterSpacing: -0.3,
  },
  hero: {
    backgroundColor: colors.greenDeep,
    borderRadius: radius.xl,
    padding: 18,
    marginBottom: 14,
    overflow: 'hidden',
    ...shadow.card,
  },
  heroGlow: {
    position: 'absolute',
    right: -30,
    top: -40,
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: 'rgba(45, 159, 111, 0.35)',
  },
  heroEyebrow: {
    color: 'rgba(255,255,255,0.72)',
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 1.2,
    marginBottom: 8,
  },
  heroTitle: {
    ...typography.title,
    color: '#fff',
    fontSize: 24,
  },
  heroSub: {
    color: 'rgba(255,255,255,0.78)',
    marginTop: 6,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
  },
  sectionLabel: {
    marginTop: 18,
    marginBottom: 8,
    fontWeight: '800',
    color: colors.ink,
    fontSize: 15,
    letterSpacing: -0.2,
  },
  quick: { paddingVertical: 14 },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  quickMeta: { flex: 1 },
  quickTitle: { fontSize: 15, fontWeight: '700', color: colors.ink },
  quickSub: { color: colors.muted, marginTop: 3, fontSize: 13 },
  quickChevron: {
    color: colors.greenSecondary,
    fontSize: 26,
    fontWeight: '300',
    lineHeight: 28,
  },
  pageHead: { marginBottom: 14 },
  pageTitle: {
    ...typography.title,
    color: colors.ink,
    fontSize: 24,
  },
  pageSub: {
    color: colors.muted,
    marginTop: 4,
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 20,
  },
  roleBanner: {
    borderRadius: radius.xl,
    padding: 16,
    marginBottom: 14,
    overflow: 'hidden',
    ...shadow.card,
  },
  roleBannerGlow: {
    position: 'absolute',
    right: -28,
    top: -36,
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  roleBannerEyebrow: {
    color: 'rgba(255,255,255,0.72)',
    fontWeight: '800',
    fontSize: 11,
    letterSpacing: 1.1,
    marginBottom: 6,
  },
  roleBannerTitle: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 20,
    letterSpacing: -0.3,
  },
  roleBannerSub: {
    color: 'rgba(255,255,255,0.82)',
    marginTop: 6,
    fontSize: 13,
    lineHeight: 18,
  },
  panel: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    padding: 16,
    marginBottom: 14,
    ...shadow.soft,
  },
});
