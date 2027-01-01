import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { resolveAnimalQr } from '../api';
import { getCachedAnimals } from '../sync';
import { colors } from '../theme';
import { PrimaryButton } from '../ui';

/**
 * Scan du QR d'un animal (ou du code de sa boucle) pour ouvrir sa fiche.
 * En ligne, le serveur vérifie le jeton signé ; hors ligne, on cherche la
 * boucle ou l'identifiant parmi les animaux gardés sur le téléphone.
 */
export function ScanScreen({ navigation }: any) {
  const [permission, requestPermission] = useCameraPermissions();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const lock = useRef(false);

  const handle = async (code: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      let id = '';
      try {
        id = (await resolveAnimalQr(code)).animal_id;
      } catch (e: any) {
        const cached = (await getCachedAnimals()) as any[];
        const raw = code.trim().toLowerCase();
        const hit = cached.find(
          (a: any) => String(a.tag_number || '').toLowerCase() === raw || String(a.internal_id || '').toLowerCase() === raw
        );
        if (!hit) throw e;
        id = hit.id;
      }
      navigation.replace('AnimalDetail', { id });
    } catch (e: any) {
      setMessage(e?.message || 'Code non reconnu.');
      setTimeout(() => {
        lock.current = false;
      }, 1500);
    } finally {
      setBusy(false);
    }
  };

  if (!permission) return <View style={styles.center}><ActivityIndicator /></View>;
  if (!permission.granted) {
    return (
      <View style={styles.center}>
        <Text style={styles.text}>L’appareil photo sert à lire le QR code collé près de la boucle de l’animal.</Text>
        <PrimaryButton label="Autoriser l’appareil photo" onPress={() => void requestPermission()} />
      </View>
    );
  }

  return (
    <View style={styles.flex}>
      <CameraView
        style={styles.flex}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr', 'code128', 'ean13'] }}
        onBarcodeScanned={busy ? undefined : ({ data }) => void handle(data)}
      />
      <View style={styles.frame} pointerEvents="none" />
      <View style={styles.bottom}>
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.hint}>{message || 'Visez le QR code de l’animal'}</Text>
        )}
        <Pressable onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={styles.cancel}>Annuler</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, padding: 24, justifyContent: 'center', gap: 16, backgroundColor: colors.bg },
  text: { color: colors.ink, fontSize: 16, textAlign: 'center' },
  frame: {
    position: 'absolute',
    alignSelf: 'center',
    top: '28%',
    width: 240,
    height: 240,
    borderRadius: 24,
    borderWidth: 4,
    borderColor: colors.gold,
  },
  bottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: 24,
    paddingBottom: 40,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    gap: 12,
  },
  hint: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  cancel: { color: colors.gold, fontSize: 15, fontWeight: '700' },
});
