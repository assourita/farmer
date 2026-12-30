import { fetchMe, fetchMyFarms } from './api';
import { getMeta, setMeta } from './db';
import { activeRoleCodes, labelForRole } from './nav/roleNav';
import { pullAndCache } from './sync';
import { setupPushNotifications } from './push';
import { resetToLogin } from './navigationRef';

export const NO_ACCESS =
  'FarmManager est réservé au propriétaire et au gérant de la ferme. Ce compte n’a plus accès : adressez-vous à votre gérant.';

async function clearSession() {
  await setMeta('access_token', '');
  await setMeta('refresh_token', '');
  await setMeta('role_code', '');
  await setMeta('role_codes', '');
  await setMeta('role_label', '');
}

/** Efface la session locale puis redirige vers Login (stack racine). */
export async function logoutSession(onLoggedOut?: () => void) {
  await clearSession();
  onLoggedOut?.();
  // Laisse React appliquer setAuthed(false) puis reset le stack racine.
  requestAnimationFrame(() => {
    resetToLogin();
  });
}

function parseCodes(raw: string | null): string[] {
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/**
 * Session gardée par le téléphone. Après une mise à jour, un compte dont le
 * rôle n’existe plus repasse par la connexion ; ses saisies restent en attente.
 */
export async function restoreSession(): Promise<boolean> {
  if (!(await getMeta('access_token'))) return false;
  const current = (await getMeta('role_code')) || '';
  const codes = activeRoleCodes([current, ...parseCodes(await getMeta('role_codes'))]);
  if (!codes.length) {
    await clearSession();
    return false;
  }
  if (codes[0] !== current) {
    await setMeta('role_code', codes[0]);
    await setMeta('role_label', labelForRole(codes[0]));
  }
  return true;
}

export async function persistMembership(membership: any) {
  const farm = membership.farm || {};
  const roleCodes: string[] =
    Array.isArray(membership.role_codes) && membership.role_codes.length
      ? membership.role_codes
      : Array.isArray(membership.roles)
        ? membership.roles.map((r: any) => r.code).filter(Boolean)
        : [membership.role_code || 'OWNER'];
  const codes = activeRoleCodes([membership.role_code, ...roleCodes]);
  if (!codes.length) throw new Error(NO_ACCESS);
  await setMeta('farm_id', farm.id || membership.farm_id || '');
  await setMeta('farm_name', farm.name || '');
  await setMeta('role_codes', JSON.stringify(codes));
  await setMeta('role_code', codes[0]);
  await setMeta('role_label', labelForRole(codes[0]));
}

export async function persistSession(tokens: {
  access: string;
  refresh: string;
}) {
  await setMeta('access_token', tokens.access);
  await setMeta('refresh_token', tokens.refresh);
  const me = await fetchMe();
  await setMeta('user_id', me.id);
  await setMeta('username', me.username);
  const farms = await fetchMyFarms();
  if (!farms.length) throw new Error('Aucune ferme associée.');
  const membership = farms.find((f: any) => f.is_default) ?? farms[0];
  await persistMembership(membership);
  try {
    await pullAndCache();
  } catch {
    /* cache optionnel */
  }
  try {
    await setupPushNotifications();
  } catch {
    /* push optionnel */
  }
  return { me, membership };
}

export async function persistOnboardResult(result: {
  access: string;
  refresh: string;
  user: any;
  membership: any;
  farm: any;
}) {
  await setMeta('access_token', result.access);
  await setMeta('refresh_token', result.refresh);
  await setMeta('user_id', result.user?.id || '');
  await setMeta('username', result.user?.username || '');
  const membership = {
    ...result.membership,
    farm: result.farm || result.membership?.farm,
  };
  await persistMembership(membership);
  try {
    await pullAndCache();
  } catch {
    /* cache optionnel */
  }
  try {
    await setupPushNotifications();
  } catch {
    /* push optionnel */
  }
}
