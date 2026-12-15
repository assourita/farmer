/**
 * Kit visuel gérant — graphiques légers (Views) + scènes illustratives.
 * Sans dépendance externe (offline-first).
 */
import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ViewStyle,
  Image,
} from 'react-native';
import { colors, radius, shadow, spacing, typography } from './theme';

export type ChartDatum = {
  label: string;
  value: number;
  color?: string;
};

const CHART_PALETTE = [
  colors.greenPrimary,
  colors.warn,
  colors.info,
  colors.danger,
  '#7C3AED',
  '#0F766E',
];

/** Barres horizontales proportionnelles. */
export function HBarChart({
  data,
  maxValue,
  height = 14,
}: {
  data: ChartDatum[];
  maxValue?: number;
  height?: number;
}) {
  const peak =
    maxValue ??
    Math.max(1, ...data.map((d) => (Number.isFinite(d.value) ? d.value : 0)));
  return (
    <View style={viz.hbarWrap}>
      {data.map((d, i) => {
        const pct = Math.min(100, Math.max(0, (d.value / peak) * 100));
        const color = d.color || CHART_PALETTE[i % CHART_PALETTE.length];
        return (
          <View key={`${d.label}-${i}`} style={viz.hbarRow}>
            <Text style={viz.hbarLabel} numberOfLines={1}>
              {d.label}
            </Text>
            <View style={[viz.hbarTrack, { height }]}>
              <View
                style={[
                  viz.hbarFill,
                  { width: `${pct}%` as any, backgroundColor: color, height },
                ]}
              />
            </View>
            <Text style={viz.hbarValue}>{formatShort(d.value)}</Text>
          </View>
        );
      })}
    </View>
  );
}

/** Colonnes verticales (spark / mini histogramme). */
export function VBarChart({
  data,
  maxHeight = 88,
  showValues,
}: {
  data: ChartDatum[];
  maxHeight?: number;
  showValues?: boolean;
}) {
  const peak = Math.max(
    1,
    ...data.map((d) => (Number.isFinite(d.value) ? d.value : 0))
  );
  return (
    <View style={viz.vbarWrap}>
      {data.map((d, i) => {
        const h = Math.max(4, (d.value / peak) * maxHeight);
        const color = d.color || CHART_PALETTE[i % CHART_PALETTE.length];
        return (
          <View key={`${d.label}-${i}`} style={viz.vbarCol}>
            {showValues ? (
              <Text style={viz.vbarVal}>{formatShort(d.value)}</Text>
            ) : (
              <View style={{ height: 14 }} />
            )}
            <View
              style={[
                viz.vbarBar,
                { height: h, backgroundColor: color },
              ]}
            />
            <Text style={viz.vbarLabel} numberOfLines={1}>
              {d.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** Anneau de progression (score / charge). */
export function ProgressRing({
  value,
  max = 100,
  size = 72,
  stroke = 8,
  color = colors.greenPrimary,
  label,
  caption,
}: {
  value: number;
  max?: number;
  size?: number;
  stroke?: number;
  color?: string;
  label?: string;
  caption?: string;
}) {
  const pct = max <= 0 ? 0 : Math.min(1, Math.max(0, value / max));
  const deg = Math.round(pct * 360);
  return (
    <View style={viz.ringWrap}>
      <View
        style={[
          viz.ringOuter,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: stroke,
            borderColor: colors.lineSoft,
          },
        ]}
      >
        <View
          style={[
            viz.ringSweep,
            {
              width: size,
              height: size,
              borderRadius: size / 2,
              borderWidth: stroke,
              borderColor: 'transparent',
              borderTopColor: color,
              borderRightColor: deg > 90 ? color : 'transparent',
              borderBottomColor: deg > 180 ? color : 'transparent',
              borderLeftColor: deg > 270 ? color : 'transparent',
              transform: [{ rotate: `${-90 + deg * 0.15}deg` }],
            },
          ]}
        />
        <View style={viz.ringCenter}>
          <Text style={[viz.ringLabel, { color }]}>
            {label ?? `${Math.round(pct * 100)}%`}
          </Text>
        </View>
      </View>
      {!!caption && <Text style={viz.ringCaption}>{caption}</Text>}
    </View>
  );
}

/** Légende pastilles. */
export function ChartLegend({ items }: { items: ChartDatum[] }) {
  return (
    <View style={viz.legend}>
      {items.map((d, i) => (
        <View key={`${d.label}-${i}`} style={viz.legendItem}>
          <View
            style={[
              viz.legendDot,
              {
                backgroundColor:
                  d.color || CHART_PALETTE[i % CHART_PALETTE.length],
              },
            ]}
          />
          <Text style={viz.legendText}>
            {d.label} · {formatShort(d.value)}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** Carte graphique avec titre. */
export function ChartCard({
  title,
  subtitle,
  children,
  style,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return (
    <View style={[viz.chartCard, style]}>
      <Text style={viz.chartTitle}>{title}</Text>
      {!!subtitle && <Text style={viz.chartSub}>{subtitle}</Text>}
      <View style={viz.chartBody}>{children}</View>
    </View>
  );
}

type SceneId =
  | 'pilotage'
  | 'approvals'
  | 'personnel'
  | 'finance'
  | 'sales'
  | 'purchasing'
  | 'stocks'
  | 'trace'
  | 'reports'
  | 'health'
  | 'livestock';

const SCENE_META: Record<
  SceneId,
  { mark: string; tint: string; soft: string; title: string; blurb: string }
> = {
  pilotage: {
    mark: '◆',
    tint: '#1B6B4A',
    soft: '#E8F6EF',
    title: 'Pilotage ferme',
    blurb: 'Alertes, décisions et vue consolidée',
  },
  approvals: {
    mark: '✓',
    tint: '#B45309',
    soft: '#FFF7ED',
    title: 'Approbations',
    blurb: 'DA et factures fournisseur à valider',
  },
  personnel: {
    mark: '◎',
    tint: '#0F766E',
    soft: '#ECFDF5',
    title: 'Personnel',
    blurb: 'Fiches, présences et avances paie',
  },
  finance: {
    mark: '◈',
    tint: '#6D28D9',
    soft: '#F5F3FF',
    title: 'Finance',
    blurb: 'Trésorerie, créances et encaissements',
  },
  sales: {
    mark: '↗',
    tint: '#C2410C',
    soft: '#FFF7ED',
    title: 'Commercial',
    blurb: 'Devis, commandes et livraisons',
  },
  purchasing: {
    mark: '⇄',
    tint: '#1D4ED8',
    soft: '#EFF6FF',
    title: 'Achats',
    blurb: 'DA → commande → réception → FF',
  },
  stocks: {
    mark: '▣',
    tint: '#0E7490',
    soft: '#ECFEFF',
    title: 'Stocks',
    blurb: 'Seuils, mouvements et couverture',
  },
  trace: {
    mark: '⟶',
    tint: '#334155',
    soft: '#F1F5F9',
    title: 'Traçabilité',
    blurb: 'Origine, parcours et certificats',
  },
  reports: {
    mark: '▤',
    tint: '#0F3D2E',
    soft: '#F0FAF5',
    title: 'Rapports',
    blurb: 'Synthèses et exports CSV',
  },
  health: {
    mark: '✚',
    tint: '#BE123C',
    soft: '#FFF1F2',
    title: 'Sanitaire',
    blurb: 'Actes, rappels et calendrier',
  },
  livestock: {
    mark: '☰',
    tint: '#B45309',
    soft: '#FFF7ED',
    title: 'Élevage',
    blurb: 'Lots, effectifs et performances',
  },
};

/** Bandeau illustratif thématique (formes + photo optionnelle). */
export function SceneBand({
  scene,
  accent,
  title,
  subtitle,
  imageUri,
}: {
  scene: SceneId;
  accent?: string;
  title?: string;
  subtitle?: string;
  imageUri?: string;
}) {
  const meta = SCENE_META[scene];
  const tint = accent || meta.tint;
  return (
    <View style={[viz.scene, { backgroundColor: meta.soft }]}>
      <View style={viz.sceneArt}>
        <View style={[viz.sceneBlob, { backgroundColor: tint + '33' }]} />
        <View
          style={[
            viz.sceneBlobSm,
            { backgroundColor: tint + '55', top: 18, right: 8 },
          ]}
        />
        <View style={[viz.sceneMarkWrap, { backgroundColor: tint }]}>
          <Text style={viz.sceneMark}>{meta.mark}</Text>
        </View>
        {!!imageUri && (
          <Image
            source={{ uri: imageUri }}
            style={viz.scenePhoto}
            resizeMode="cover"
          />
        )}
      </View>
      <View style={viz.sceneCopy}>
        <Text style={[viz.sceneEyebrow, { color: tint }]}>
          {meta.title.toUpperCase()}
        </Text>
        <Text style={viz.sceneTitle}>{title || meta.title}</Text>
        <Text style={viz.sceneSub}>{subtitle || meta.blurb}</Text>
      </View>
    </View>
  );
}

/** Tuile module illustrée (accueil gérant). */
export function FeatureTile({
  scene,
  title,
  subtitle,
  metric,
  metricWarn,
  wide,
  onPress,
}: {
  scene: SceneId;
  title: string;
  subtitle?: string;
  metric?: string | number;
  metricWarn?: boolean;
  wide?: boolean;
  onPress: () => void;
}) {
  const meta = SCENE_META[scene];
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        viz.featureTile,
        wide && viz.featureTileWide,
        { borderColor: meta.soft, opacity: pressed ? 0.92 : 1 },
      ]}
    >
      <View
        style={[
          viz.featureIcon,
          { backgroundColor: meta.soft },
          wide && { marginBottom: 0 },
        ]}
      >
        <Text style={[viz.featureMark, { color: meta.tint }]}>{meta.mark}</Text>
      </View>
      <View style={[viz.featureMeta, wide && { minHeight: 0, flex: 1 }]}>
        <Text style={viz.featureTitle}>{title}</Text>
        {!!subtitle && (
          <Text style={viz.featureSub} numberOfLines={2}>
            {subtitle}
          </Text>
        )}
      </View>
      {metric !== undefined && metric !== null && (
        <View
          style={[
            viz.featureMetric,
            wide && { marginTop: 0 },
            metricWarn && { backgroundColor: colors.warnSoft },
          ]}
        >
          <Text
            style={[
              viz.featureMetricText,
              metricWarn && { color: colors.warn },
            ]}
          >
            {metric}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** Grille 2 colonnes de features. */
export function FeatureGrid({
  children,
}: {
  children: React.ReactNode;
}) {
  return <View style={viz.featureGrid}>{children}</View>;
}

/** KPI moderne avec barre de tendance. */
export function InsightStat({
  label,
  value,
  hint,
  tone = 'neutral',
  barPct,
  onPress,
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger';
  barPct?: number;
  onPress?: () => void;
}) {
  const accent =
    tone === 'ok'
      ? colors.greenPrimary
      : tone === 'warn'
        ? colors.warn
        : tone === 'danger'
          ? colors.danger
          : colors.inkSoft;
  const body = (
    <>
      <Text style={viz.insightLabel}>{label}</Text>
      <Text style={[viz.insightValue, { color: accent }]}>{value}</Text>
      {!!hint && <Text style={viz.insightHint}>{hint}</Text>}
      {barPct !== undefined && (
        <View style={viz.insightTrack}>
          <View
            style={[
              viz.insightFill,
              {
                width: `${Math.min(100, Math.max(0, barPct))}%` as any,
                backgroundColor: accent,
              },
            ]}
          />
        </View>
      )}
    </>
  );
  if (onPress) {
    return (
      <Pressable
        style={viz.insight}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label} : ${value}`}
      >
        {body}
      </Pressable>
    );
  }
  return (
    <View style={viz.insight}>
      {body}
    </View>
  );
}

function formatShort(n: number) {
  if (!Number.isFinite(n)) return '—';
  if (Math.abs(n) >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return `${Math.round(n)}`;
}

const viz = StyleSheet.create({
  hbarWrap: { gap: 10 },
  hbarRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  hbarLabel: {
    width: 78,
    fontSize: 11,
    fontWeight: '700',
    color: colors.inkSoft,
  },
  hbarTrack: {
    flex: 1,
    backgroundColor: colors.lineSoft,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  hbarFill: { borderRadius: radius.pill },
  hbarValue: {
    width: 40,
    textAlign: 'right',
    fontSize: 11,
    fontWeight: '800',
    color: colors.ink,
  },
  vbarWrap: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 6,
    minHeight: 110,
  },
  vbarCol: { flex: 1, alignItems: 'center', gap: 4 },
  vbarBar: {
    width: '70%',
    maxWidth: 36,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    minHeight: 4,
  },
  vbarLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.muted,
    textAlign: 'center',
  },
  vbarVal: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.inkSoft,
  },
  ringWrap: { alignItems: 'center', gap: 6 },
  ringOuter: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ringSweep: {
    position: 'absolute',
  },
  ringCenter: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringLabel: { fontSize: 14, fontWeight: '800' },
  ringCaption: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.muted,
    textAlign: 'center',
  },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontSize: 11, fontWeight: '600', color: colors.inkSoft },
  chartCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadow.soft,
  },
  chartTitle: {
    ...typography.label,
    color: colors.ink,
    fontSize: 14,
  },
  chartSub: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
    marginBottom: 4,
  },
  chartBody: { marginTop: 12 },
  scene: {
    flexDirection: 'row',
    borderRadius: radius.xl,
    overflow: 'hidden',
    marginBottom: spacing.md,
    minHeight: 108,
    borderWidth: 1,
    borderColor: colors.lineSoft,
  },
  sceneArt: {
    width: 108,
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sceneBlob: {
    position: 'absolute',
    width: 72,
    height: 72,
    borderRadius: 36,
    left: 12,
    top: 18,
  },
  sceneBlobSm: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
  },
  sceneMarkWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  sceneMark: { color: '#fff', fontSize: 22, fontWeight: '800' },
  scenePhoto: {
    ...StyleSheet.absoluteFill,
    opacity: 0.35,
  },
  sceneCopy: {
    flex: 1,
    paddingVertical: spacing.lg,
    paddingRight: spacing.lg,
    paddingLeft: spacing.sm,
    justifyContent: 'center',
  },
  sceneEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  sceneTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.2,
  },
  sceneSub: {
    marginTop: 4,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
  },
  featureGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: spacing.md,
  },
  featureTile: {
    width: '47%',
    flexGrow: 1,
    minWidth: 148,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadow.soft,
  },
  featureTileWide: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: '100%',
  },
  featureIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  featureMark: { fontSize: 18, fontWeight: '800' },
  featureMeta: { flex: 1, minHeight: 44 },
  featureTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.ink,
  },
  featureSub: {
    marginTop: 3,
    fontSize: 11,
    color: colors.muted,
    fontWeight: '500',
    lineHeight: 15,
  },
  featureMetric: {
    alignSelf: 'flex-start',
    marginTop: 10,
    backgroundColor: colors.greenSoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  featureMetricText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.greenDeep,
  },
  insight: {
    flex: 1,
    minWidth: 140,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.lineSoft,
    ...shadow.soft,
  },
  insightLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  insightValue: {
    marginTop: 6,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  insightHint: {
    marginTop: 2,
    fontSize: 11,
    color: colors.muted,
    fontWeight: '500',
  },
  insightTrack: {
    marginTop: 10,
    height: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.lineSoft,
    overflow: 'hidden',
  },
  insightFill: { height: 5, borderRadius: radius.pill },
});
