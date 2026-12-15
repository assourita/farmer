/**
 * Connexion API terrain (Expo SDK 58)
 *
 * Sur téléphone / Expo Go : IP Wi‑Fi du PC (pas 127.0.0.1).
 * Surcharge : `mobile/.env` → EXPO_PUBLIC_API_HOST=…
 * Redémarrer Expo après changement d’IP (`npx expo start -c`).
 *
 * Backend :
 *   cd backend && python manage.py runserver 0.0.0.0:8000
 *
 * Même réseau que le téléphone (Wi‑Fi / partage de connexion).
 */
const LAN_HOST = process.env.EXPO_PUBLIC_API_HOST || '172.20.10.4';

export const API_HOST = LAN_HOST;
export const API_URL = `http://${API_HOST}:8000/api`;
