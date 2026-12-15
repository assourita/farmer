import { fetchMe, fetchMyFarms } from './api';
import { setMeta } from './db';
import { labelForRole } from './nav/roleNav';
import { pullAndCache } from './sync';
import { setupPushNotifications } from './push';
import { resetToLogin } from './navigationRef';

/** Efface la session locale puis redirige vers Login (stack racine). */
export async function logoutSession(onLoggedOut?: () => void) {
  await setMeta('access_token', '');
  await setMeta('refresh_token', '');
  await setMeta('role_code', '');
  await setMeta('role_codes', '');
  await setMeta('role_label', '');
  onLoggedOut?.();
  // Laisse React appliquer setAuthed(false) puis reset le stack racine.
  requestAnimationFrame(() => {
    resetToLogin();
  });
}

export async function persistMembership(membership: any) {
  const farm = membership.farm || {};
  await setMeta('farm_id', farm.id || membership.farm_id || '');
  await setMeta('farm_name', farm.name || '');
  const roleCodes: string[] =
    Array.isArray(membership.role_codes) && membership.role_codes.length
      ? membership.role_codes
      : Array.isArray(membership.roles)
        ? membership.roles.map((r: any) => r.code).filter(Boolean)
        : [membership.role_code || 'OWNER'];
  const roleCode = membership.role_code || roleCodes[0] || 'OWNER';
  await setMeta('role_codes', JSON.stringify(roleCodes));
  await setMeta('role_code', roleCode);
  await setMeta(
    'role_label',
    membership.role_name || labelForRole(roleCode)
  );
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
