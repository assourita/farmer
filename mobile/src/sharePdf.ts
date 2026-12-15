import { Alert } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';

/** Écrit un PDF base64 en cache et ouvre le partage système. */
export async function sharePdfBase64(opts: {
  base64: string;
  filename: string;
  dialogTitle?: string;
}) {
  const safe = (opts.filename || 'document.pdf').replace(/[^\w.-]+/g, '_');
  const path = `${FileSystem.cacheDirectory || ''}${safe}`;
  await FileSystem.writeAsStringAsync(path, opts.base64, {
    encoding: FileSystem.EncodingType.Base64,
  });
  if (!(await Sharing.isAvailableAsync())) {
    Alert.alert(
      'PDF enregistré',
      `Fichier prêt : ${path}\nLe partage n’est pas disponible sur cet appareil.`
    );
    return path;
  }
  await Sharing.shareAsync(path, {
    mimeType: 'application/pdf',
    dialogTitle: opts.dialogTitle || safe,
    UTI: 'com.adobe.pdf',
  });
  return path;
}
