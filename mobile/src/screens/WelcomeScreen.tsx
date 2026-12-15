import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  FlatList,
  Pressable,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography, shadow } from '../theme';
import {
  GhostButton,
  PrimaryButton,
} from '../ui';
import { setMeta } from '../db';

const { width } = Dimensions.get('window');

const SLIDES = [
  {
    key: '1',
    eyebrow: 'Terrain',
    title: 'Pilotez la ferme\nau quotidien',
    body: 'Tâches, lots, santé et stocks — même hors ligne, synchronisés dès que le réseau revient.',
    accent: '#1B6B4A',
    mark: '01',
  },
  {
    key: '2',
    eyebrow: 'Équipes',
    title: 'Chaque rôle\na son espace',
    body: 'Éleveur, magasinier, commercial, comptable ou gérant : menus adaptés, sans friction.',
    accent: '#0E7490',
    mark: '02',
  },
  {
    key: '3',
    eyebrow: 'Pilotage',
    title: 'Multi-sites\net résultats',
    body: 'Consolidez les KPI, basculez de site et suivez les rapports — en FCFA, pour le Mali.',
    accent: '#166534',
    mark: '03',
  },
  {
    key: '4',
    eyebrow: 'Démarrer',
    title: 'Créez votre\nexploitation',
    body: 'Inscription guidée en 6 étapes, comme sur le web : ferme, propriétaire, localisation, comptes.',
    accent: '#14532D',
    mark: '04',
  },
];

export function WelcomeScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList<(typeof SLIDES)[number]>>(null);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / width);
    if (i !== index) setIndex(i);
  };

  const goLogin = async () => {
    await setMeta('welcome_seen', '1');
    navigation.replace('Login');
  };

  const goOnboard = async () => {
    await setMeta('welcome_seen', '1');
    navigation.navigate('Onboard');
  };

  const next = () => {
    if (index < SLIDES.length - 1) {
      listRef.current?.scrollToIndex({ index: index + 1, animated: true });
      return;
    }
    void goLogin();
  };

  const slide = SLIDES[index];

  return (
    <View style={[styles.root, { paddingTop: insets.top + 12 }]}>
      <View style={styles.top}>
        <Text style={styles.brand}>FARM MANAGER</Text>
        <Pressable onPress={goLogin} hitSlop={12}>
          <Text style={styles.skip}>Passer</Text>
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(s) => s.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScroll={onScroll}
        scrollEventThrottle={16}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width }]}>
            <View style={[styles.heroStage, { backgroundColor: item.accent }]}>
              <View style={styles.ringOuter} />
              <View style={styles.ringInner} />
              <Text style={styles.heroMark}>{item.mark}</Text>
            </View>
            <Text style={styles.eyebrow}>{item.eyebrow}</Text>
            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.body}</Text>
          </View>
        )}
      />

      <View style={[styles.bottom, { paddingBottom: insets.bottom + 20 }]}>
        <View style={styles.dots}>
          {SLIDES.map((s, i) => (
            <View
              key={s.key}
              style={[
                styles.dot,
                i === index && [styles.dotOn, { backgroundColor: slide.accent }],
              ]}
            />
          ))}
        </View>
        <PrimaryButton
          label={index === SLIDES.length - 1 ? 'Se connecter' : 'Continuer'}
          onPress={next}
        />
        <View style={{ height: 10 }} />
        <GhostButton label="Créer une exploitation" onPress={goOnboard} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  top: {
    paddingHorizontal: spacing.xxl,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  brand: { ...typography.brand, color: colors.greenDeep },
  skip: { color: colors.muted, fontWeight: '700', fontSize: 14 },
  slide: {
    paddingHorizontal: spacing.xxl,
    paddingTop: 24,
  },
  heroStage: {
    width: '100%',
    height: 180,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 28,
    overflow: 'hidden',
    ...shadow.card,
  },
  ringOuter: {
    position: 'absolute',
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 18,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  ringInner: {
    position: 'absolute',
    width: 90,
    height: 90,
    borderRadius: 45,
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  heroMark: {
    color: '#fff',
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: 2,
  },
  eyebrow: {
    color: colors.greenSecondary,
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.4,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  title: {
    ...typography.hero,
    color: colors.ink,
    marginBottom: 12,
  },
  body: {
    ...typography.subtitle,
    color: colors.muted,
    maxWidth: 340,
  },
  bottom: {
    paddingHorizontal: spacing.xxl,
    paddingTop: 8,
  },
  dots: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 18,
    justifyContent: 'center',
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.line,
  },
  dotOn: {
    width: 22,
    backgroundColor: colors.greenPrimary,
  },
});
