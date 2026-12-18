/**
 * Adresse du serveur.
 *
 * - Application installée : serveur en ligne (HTTPS).
 * - Développement (Expo Go) : PC sur le même Wi‑Fi, `python manage.py runserver
 *   0.0.0.0:8000`. IP à indiquer dans `mobile/.env` → EXPO_PUBLIC_API_HOST=…
 * - EXPO_PUBLIC_API_URL=https://…/api remplace les deux.
 *
 * Redémarrer Expo après un changement (`npx expo start -c`).
 */
const PRODUCTION_API_URL = 'https://farmer-api-556r.onrender.com/api';
const LAN_HOST = process.env.EXPO_PUBLIC_API_HOST || '172.20.10.4';

export const API_URL = (
  process.env.EXPO_PUBLIC_API_URL ||
  (__DEV__ ? `http://${LAN_HOST}:8000/api` : PRODUCTION_API_URL)
).replace(/\/+$/, '');

/** Site web, pour « Mot de passe oublié ». */
export const WEB_URL = (
  process.env.EXPO_PUBLIC_WEB_URL || 'https://farmer-web.onrender.com'
).replace(/\/+$/, '');
