import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  ModalProps,
  Platform,
  Pressable,
  ScrollView,
  ScrollViewProps,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from './theme';

type SafeProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Offset sous un header custom (iOS). */
  offset?: number;
};

/**
 * Conteneur écran : remonte le contenu au-dessus du clavier.
 * Android s’appuie surtout sur softwareKeyboardLayoutMode=resize (app.json).
 */
export function KeyboardSafe({ children, style, offset = 0 }: SafeProps) {
  if (Platform.OS === 'android') {
    return <View style={[{ flex: 1 }, style]}>{children}</View>;
  }
  return (
    <KeyboardAvoidingView
      style={[{ flex: 1 }, style]}
      behavior="padding"
      keyboardVerticalOffset={offset}
    >
      {children}
    </KeyboardAvoidingView>
  );
}

/** ScrollView formulaires : insets clavier + taps persistants. */
export function FormScroll({
  children,
  contentContainerStyle,
  style,
  ...rest
}: ScrollViewProps) {
  return (
    <ScrollView
      style={style}
      contentContainerStyle={contentContainerStyle}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      contentInsetAdjustmentBehavior="automatic"
      showsVerticalScrollIndicator={false}
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

type ModalShellProps = {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  /** Style de la carte (sheet). */
  cardStyle?: ViewStyle;
  animationType?: ModalProps['animationType'];
};

/**
 * Modale formulaire : clavier ne masque plus les champs.
 * Remplace le motif Modal + modalBg + modalCard + ScrollView.
 */
export function KeyboardModalShell({
  visible,
  onClose,
  children,
  cardStyle,
  animationType = 'slide',
}: ModalShellProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      animationType={animationType}
      transparent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
      >
        <Pressable style={styles.backdrop} onPress={onClose} />
        <View
          style={[
            styles.card,
            { paddingBottom: Math.max(insets.bottom, spacing.md) },
            cardStyle,
          ]}
        >
          <FormScroll
            contentContainerStyle={styles.cardScroll}
            bounces={false}
          >
            {children}
          </FormScroll>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalRoot: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 20, 0.45)',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  card: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    maxHeight: '92%',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
    borderWidth: 1,
    borderColor: colors.lineSoft,
  },
  cardScroll: {
    paddingBottom: spacing.xl,
    flexGrow: 1,
  },
});
