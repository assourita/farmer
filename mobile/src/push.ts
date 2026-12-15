import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { registerPushDevice } from './api';
import { setMeta } from './db';

Notifications.setNotificationHandler({
  handleNotification: async () =>
    ({
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: true,
    }) as Notifications.NotificationBehavior,
});

function projectId(): string | undefined {
  const id =
    Constants.easConfig?.projectId ||
    (Constants.expoConfig as any)?.extra?.eas?.projectId;
  return id && String(id).trim() ? String(id) : undefined;
}

/** Demande permission + enregistre le jeton Expo auprès du backend. */
export async function setupPushNotifications(): Promise<string | null> {
  if (!Device.isDevice) {
    return null;
  }

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Farm Manager',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const pid = projectId();
  let token: string | null = null;
  try {
    if (pid) {
      const res = await Notifications.getExpoPushTokenAsync({ projectId: pid });
      token = res.data;
    } else {
      // Expo Go / sans EAS : tente sans projectId (SDK peut accepter selon build).
      const res = await Notifications.getExpoPushTokenAsync();
      token = res.data;
    }
  } catch {
    token = null;
  }

  if (!token) return null;

  await setMeta('push_token', token);
  try {
    await registerPushDevice({
      token,
      platform: Platform.OS,
      device_name: Device.modelName || Device.deviceName || '',
    });
  } catch {
    // Backend optionnel si hors ligne
  }
  return token;
}

/** Notification locale (ex. après sync in-app). */
export async function presentLocalNotification(title: string, body: string) {
  await Notifications.scheduleNotificationAsync({
    content: { title, body, sound: false },
    trigger: null,
  });
}
