import React from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { colors } from '../theme';
import { Icon } from './Icon';

export type PickedPhoto = { uri: string; base64: string };

const MAX = 3;

/** Photos jointes à un acte (appareil photo ou galerie), compressées pour la file hors ligne. */
export function PhotoPicker({
  photos,
  onChange,
}: {
  photos: PickedPhoto[];
  onChange: (p: PickedPhoto[]) => void;
}) {
  const add = async (fromCamera: boolean) => {
    if (photos.length >= MAX) {
      Alert.alert('Photos', `${MAX} photos au plus par acte.`);
      return;
    }
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Autorisation', 'Autorisez l’accès dans les réglages du téléphone pour joindre une photo.');
      return;
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.35, base64: true };
    const res = fromCamera
      ? await ImagePicker.launchCameraAsync(options)
      : await ImagePicker.launchImageLibraryAsync(options);
    const asset = res.canceled ? null : res.assets?.[0];
    if (asset?.base64) onChange([...photos, { uri: asset.uri, base64: asset.base64 }]);
  };

  return (
    <View>
      <Text style={styles.label}>Photos (facultatif)</Text>
      <View style={styles.row}>
        {photos.map((p, i) => (
          <Pressable
            key={p.uri}
            onLongPress={() => onChange(photos.filter((_, n) => n !== i))}
            accessibilityLabel="Photo jointe, appui long pour retirer"
          >
            <Image source={{ uri: p.uri }} style={styles.thumb} />
          </Pressable>
        ))}
        {photos.length < MAX && (
          <>
            <Pressable style={styles.add} onPress={() => void add(true)} accessibilityRole="button" accessibilityLabel="Prendre une photo">
              <Icon name="plus" size={22} color={colors.greenPrimary} />
              <Text style={styles.addText}>Photo</Text>
            </Pressable>
            <Pressable style={styles.add} onPress={() => void add(false)} accessibilityRole="button" accessibilityLabel="Choisir dans la galerie">
              <Icon name="file" size={22} color={colors.greenPrimary} />
              <Text style={styles.addText}>Galerie</Text>
            </Pressable>
          </>
        )}
      </View>
      {photos.length > 0 && <Text style={styles.hint}>Appui long sur une photo pour la retirer.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: colors.inkSoft, fontSize: 13, fontWeight: '600', marginBottom: 6 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 72, height: 72, borderRadius: 12, backgroundColor: colors.line },
  add: {
    width: 72,
    height: 72,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.greenSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { color: colors.greenPrimary, fontSize: 12, fontWeight: '700', marginTop: 2 },
  hint: { color: colors.muted, fontSize: 12, marginTop: 4 },
});
