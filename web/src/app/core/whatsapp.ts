/** Liens d'appel et WhatsApp, numéros maliens par défaut (+223). */

export function phoneDigits(phone: string | null | undefined): string {
  let d = (phone || '').replace(/[^0-9+]/g, '');
  if (d.startsWith('+')) return d.slice(1);
  if (d.startsWith('00')) return d.slice(2);
  // Numéro local à 8 chiffres : indicatif du Mali.
  if (d.length === 8) return '223' + d;
  return d;
}

/** Ouvre WhatsApp avec le message prérempli ; l'utilisateur choisit d'envoyer. */
export function whatsappLink(phone: string | null | undefined, text: string): string {
  const d = phoneDigits(phone);
  const msg = encodeURIComponent(text);
  return d ? `https://wa.me/${d}?text=${msg}` : `https://wa.me/?text=${msg}`;
}

export function telLink(phone: string | null | undefined): string {
  const d = phoneDigits(phone);
  return d ? `tel:+${d}` : '';
}

export function fcfa(value: string | number | null | undefined): string {
  const n = Math.round(Number(value || 0));
  return n.toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' FCFA';
}

/** Message de relance ou d'envoi d'une facture client. */
export function invoiceMessage(
  inv: { number: string; balance_due_xof: string; total_xof: string; due_at?: string | null; days_overdue?: number },
  farmName: string
): string {
  const due = inv.due_at ? new Date(inv.due_at).toLocaleDateString('fr-FR') : '';
  const lines = [
    inv.days_overdue
      ? `Bonjour, ${farmName} vous rappelle la facture ${inv.number}.`
      : `Bonjour, voici la facture ${inv.number} de ${farmName}.`,
    `Montant : ${fcfa(inv.total_xof)}, reste à payer : ${fcfa(inv.balance_due_xof)}.`,
  ];
  if (inv.days_overdue) lines.push(`Échéance dépassée depuis le ${due}.`);
  else if (due) lines.push(`Échéance : ${due}.`);
  lines.push('Merci.');
  return lines.join('\n');
}
