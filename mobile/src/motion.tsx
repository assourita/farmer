import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Platform,
  Pressable,
  PressableProps,
  StyleProp,
  ViewStyle,
} from 'react-native';

/** Mouvements de l'application : courts, et coupés si le téléphone le demande. */

// Le rendu web n'a pas de pilote natif.
const NATIVE = Platform.OS !== 'web';

let reduced = false;
void AccessibilityInfo.isReduceMotionEnabled()
  .then((on) => {
    reduced = on;
  })
  .catch(() => undefined);
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => {
  reduced = on;
});

/** Bouton ou carte qui s'enfonce légèrement sous le doigt. */
export function Tap({
  style,
  outerStyle,
  children,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  /** Place dans la grille : largeur, flex. */
  outerStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const to = (value: number) => {
    if (reduced) return;
    Animated.spring(scale, {
      toValue: value,
      speed: 40,
      bounciness: value === 1 ? 7 : 0,
      useNativeDriver: NATIVE,
    }).start();
  };
  return (
    <Animated.View style={[outerStyle, { transform: [{ scale }] }]}>
      <Pressable
        {...props}
        style={style}
        onPressIn={() => to(0.97)}
        onPressOut={() => to(1)}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

/** Le contenu monte doucement en place ; `order` décale les blocs successifs. */
export function Reveal({
  children,
  order = 0,
  style,
}: {
  children: React.ReactNode;
  order?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const [progress] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: 380,
      delay: Math.min(order, 6) * 55,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    });
    anim.start();
    return () => anim.stop();
  }, [order, progress]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [
            {
              translateY: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [14, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Remplissage d'une jauge, qui grandit depuis la gauche. */
export function GrowBar({ style }: { style?: StyleProp<ViewStyle> }) {
  const [scaleX] = useState(() => new Animated.Value(reduced ? 1 : 0));
  useEffect(() => {
    const anim = Animated.timing(scaleX, {
      toValue: 1,
      duration: 700,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: NATIVE,
    });
    anim.start();
    return () => anim.stop();
  }, [scaleX]);
  return (
    <Animated.View
      style={[style, { transformOrigin: 'left', transform: [{ scaleX }] }]}
    />
  );
}
