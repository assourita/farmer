import type { Tone } from './blocks';

type Label = { label: string; tone: Tone };

/** Statuts du serveur en français, pour les devis, commandes et factures. */
const DOC_STATUS: Record<string, Label> = {
  DRAFT: { label: 'Brouillon', tone: 'neutral' },
  SENT: { label: 'Envoyé', tone: 'info' },
  ACCEPTED: { label: 'Accepté', tone: 'ok' },
  EXPIRED: { label: 'Expiré', tone: 'neutral' },
  CONVERTED: { label: 'Commandé', tone: 'ok' },
  CONFIRMED: { label: 'À livrer', tone: 'warn' },
  PARTIALLY_DELIVERED: { label: 'Partielle', tone: 'warn' },
  DELIVERED: { label: 'Livrée', tone: 'ok' },
  PARTIALLY_RECEIVED: { label: 'Partielle', tone: 'warn' },
  RECEIVED: { label: 'Reçue', tone: 'ok' },
  PENDING_APPROVAL: { label: 'Attente', tone: 'warn' },
  APPROVED: { label: 'Approuvée', tone: 'ok' },
  ORDERED: { label: 'Commandée', tone: 'ok' },
  REJECTED: { label: 'Rejeté', tone: 'danger' },
  CANCELLED: { label: 'Annulée', tone: 'neutral' },
  ISSUED: { label: 'Non payée', tone: 'danger' },
  PARTIALLY_PAID: { label: 'Partielle', tone: 'warn' },
  PAID: { label: 'Payée', tone: 'ok' },
};

export function docStatus(status?: string): Label {
  return DOC_STATUS[status || ''] || { label: status || '—', tone: 'neutral' };
}

export const PAY_METHODS = [
  { key: 'CASH', label: 'Espèces' },
  { key: 'MOBILE_MONEY', label: 'Mobile Money' },
  { key: 'BANK_TRANSFER', label: 'Virement' },
  { key: 'CHECK', label: 'Chèque' },
];

export function payMethod(code?: string) {
  return PAY_METHODS.find((m) => m.key === code)?.label || code || '';
}

/** Facture encore à payer, au moins en partie. */
export function isUnpaid(i: any) {
  return (
    i.status !== 'PAID' &&
    i.status !== 'CANCELLED' &&
    Number(i.balance_due_xof || 0) > 0
  );
}

export const SPECIES: Record<string, string> = {
  POULTRY: 'Volailles',
  SHEEP: 'Ovins',
  GOAT: 'Caprins',
  CATTLE: 'Bovins',
};

/** « 12.50 » devient « 12,5 ». */
export function litersText(v: unknown): string {
  return (Number(v) || 0).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
}
