import { apiFetch, fetchList, send } from './api';
import type { Tone } from './blocks';

/** Livraisons, journal, dépenses à approuver et abonnement. */

export type Step = 'pickup' | 'deliver' | 'incident';

export const missionTone: Record<string, Tone> = {
  ASSIGNED: 'neutral',
  PICKED_UP: 'info',
  DELIVERED: 'warn',
  CLOSED: 'ok',
  CANCELLED: 'danger',
};

/** Quantité lisible : les œufs en plateaux, le reste dans son unité. */
export function qty(value: unknown, line: any, perTray = 30): string {
  const n = Number(value) || 0;
  const fr = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  if (line.product_type !== 'EGGS') return `${fr(n)} ${line.unit || ''}`.trim();
  if (n < perTray) return `${fr(n)} œuf${n > 1 ? 's' : ''}`;
  const trays = Math.floor(n / perTray);
  const rest = n - trays * perTray;
  return `${fr(trays)} plateau${trays > 1 ? 'x' : ''}${rest ? ` + ${fr(rest)} œufs` : ''}`;
}

export function toNumber(v: unknown): number {
  return Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0;
}

/** Valeur d’une mission : livrée si le coursier a confirmé, sinon prévue. */
export function missionAmount(m: any): number {
  const done = m.status === 'DELIVERED' || m.status === 'CLOSED';
  return m.lines.reduce(
    (s: number, l: any) =>
      s + Number(done ? l.quantity_delivered : l.quantity_planned) * Number(l.unit_price_xof),
    0
  );
}

async function get(path: string, failure: string) {
  const res = await apiFetch(path);
  if (!res.ok) throw new Error(failure);
  return res.json();
}

// Livraisons
export const fetchMissions = () => fetchList('/missions/', 'Livraisons indisponibles');
export const fetchCouriers = () => get('/missions/couriers/', 'Coursiers indisponibles');
export const createMission = (payload: Record<string, unknown>) =>
  send('/missions/', 'POST', payload, 'Livraison non créée');
export const missionAction = (
  id: string,
  action: 'close' | 'cancel',
  payload: Record<string, unknown>
) => send(`/missions/${id}/${action}/`, 'POST', payload, 'Opération refusée');

// Journal
export const fetchReports = (query = '') => fetchList(`/journal/${query}`, 'Journal indisponible');
export const previewReport = (content: string) =>
  send('/journal/preview/', 'POST', { content }, 'Lecture impossible');
export const checkReport = (id: string, payload: Record<string, unknown>) =>
  send(`/journal/${id}/check/`, 'POST', payload, 'Vérification refusée');
export const markRecorded = (id: string, codes: string[]) =>
  send(`/journal/${id}/recorded/`, 'POST', { codes }, 'Opération refusée');

// Dépenses, avances et salaires soumis au propriétaire
export const fetchSpending = () => fetchList('/spending/', 'Dépenses indisponibles');
export const decideSpending = (id: string, action: 'approve' | 'reject' | 'cancel', note = '') =>
  send(`/spending/${id}/${action}/`, 'POST', { note }, 'Décision refusée');
export const createMovement = (payload: Record<string, unknown>) =>
  send('/treasury/movements/', 'POST', payload, 'Opération refusée');

// Abonnement
export const fetchSubscription = () => get('/saas/mine/', 'Abonnement indisponible');
export const declarePayment = (payload: Record<string, unknown>) =>
  send('/saas/mine/', 'POST', payload, 'Paiement non déclaré');

/** Une dépense du gérant répond « en attente de l’accord du propriétaire ». */
export function pendingDetail(res: any): string {
  return res?.pending_approval ? String(res.detail) : '';
}
