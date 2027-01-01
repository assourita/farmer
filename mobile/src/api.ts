import { API_URL } from './config';
import { getMeta, setMeta } from './db';

type RefreshResult = 'ok' | 'refused' | 'unavailable';

let refreshInFlight: Promise<RefreshResult> | null = null;
let onSessionExpired: (() => void) | null = null;

/** Appelé quand le serveur refuse définitivement la session (mot de passe changé…). */
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

async function refreshAccessToken(): Promise<RefreshResult> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const refresh = await getMeta('refresh_token');
    if (!refresh) return 'refused';
    try {
      const res = await fetch(`${API_URL}/auth/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh }),
      });
      if (res.status === 400 || res.status === 401) return 'refused';
      if (!res.ok) return 'unavailable';
      const data = (await res.json()) as { access?: string; refresh?: string };
      if (!data.access) return 'unavailable';
      await setMeta('access_token', data.access);
      if (data.refresh) await setMeta('refresh_token', data.refresh);
      return 'ok';
    } catch {
      return 'unavailable';
    }
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

/** Réponses du serveur quand il redémarre ou se réveille. */
const WAKING_UP = [502, 503, 504];
const RETRY_DELAYS_MS = [1500, 4000, 8000];

/**
 * Une lecture qui tombe pendant le réveil du serveur est relancée toute seule.
 * Un envoi ne l'est jamais : il pourrait être enregistré deux fois.
 */
async function fetchPatiently(url: string, options: RequestInit): Promise<Response> {
  const delays = (options.method || 'GET') === 'GET' ? RETRY_DELAYS_MS : [];
  for (const delay of delays) {
    const res = await fetch(url, options);
    if (!WAKING_UP.includes(res.status)) return res;
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return fetch(url, options);
}

export async function apiFetch(
  path: string,
  options: RequestInit = {},
  retried = false
): Promise<Response> {
  const token = await getMeta('access_token');
  const farmId = await getMeta('farm_id');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (farmId && !path.includes('/auth/')) headers['X-Farm-Id'] = farmId;

  let res: Response;
  try {
    res = await fetchPatiently(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new Error(
      __DEV__
        ? `Serveur injoignable (${API_URL}). Vérifiez runserver 0.0.0.0:8000 et EXPO_PUBLIC_API_HOST.`
        : 'Serveur injoignable. Vérifiez votre connexion, puis réessayez.'
    );
  }

  if (res.status === 401 && token && !path.includes('/auth/')) {
    const result = retried ? 'refused' : await refreshAccessToken();
    if (result === 'ok') return apiFetch(path, options, true);
    if (result === 'refused') onSessionExpired?.();
  }
  return res;
}

export async function login(username: string, password: string) {
  const res = await apiFetch('/auth/login/', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
  if (res.status === 401) throw new Error('Identifiant ou mot de passe incorrect.');
  if (res.status === 429) {
    throw new Error('Trop de tentatives. Patientez quelques minutes.');
  }
  if (!res.ok) throw new Error('Serveur indisponible. Réessayez dans un instant.');
  return res.json() as Promise<LoginResult | TwoFactorChallenge>;
}

export type LoginResult = {
  access: string;
  refresh: string;
  must_change_password?: boolean;
};

/** Connexion protégée : un code a été envoyé par SMS ou WhatsApp. */
export type TwoFactorChallenge = {
  two_factor_required: true;
  challenge: string;
  channel: 'SMS' | 'WHATSAPP';
  phone_hint: string;
  sent: boolean;
  expires_in: number;
};

export function isTwoFactorChallenge(
  res: LoginResult | TwoFactorChallenge
): res is TwoFactorChallenge {
  return (res as TwoFactorChallenge).two_factor_required === true;
}

async function errorDetail(res: Response, fallback: string) {
  try {
    const body = await res.json();
    const d = body?.detail ?? body?.code?.[0] ?? body?.non_field_errors?.[0];
    return typeof d === 'string' && d ? d : fallback;
  } catch {
    return fallback;
  }
}

export async function verifyTwoFactor(challenge: string, code: string) {
  const res = await apiFetch('/auth/login/verify/', {
    method: 'POST',
    body: JSON.stringify({ challenge, code }),
  });
  if (res.status === 429) throw new Error('Trop de tentatives. Patientez quelques minutes.');
  if (!res.ok) throw new Error(await errorDetail(res, 'Code incorrect.'));
  return res.json() as Promise<LoginResult>;
}

export async function resendTwoFactor(challenge: string) {
  const res = await apiFetch('/auth/login/resend/', {
    method: 'POST',
    body: JSON.stringify({ challenge }),
  });
  if (!res.ok) throw new Error(await errorDetail(res, 'Renvoi impossible pour le moment.'));
  return res.json() as Promise<TwoFactorChallenge>;
}

/** Remplace le mot de passe ; renvoie une session neuve. */
export async function changePassword(
  accessToken: string,
  currentPassword: string,
  password: string
): Promise<LoginResult> {
  const res = await fetch(`${API_URL}/auth/password/change/`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ current_password: currentPassword, password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const reason = data.detail || data.password;
    throw new Error(
      Array.isArray(reason) ? reason.join(' ') : reason || 'Modification impossible.'
    );
  }
  return data;
}

export async function fetchMe() {
  const res = await apiFetch('/auth/me/');
  if (!res.ok) throw new Error('Session invalide');
  return res.json();
}

export async function fetchMyFarms() {
  const res = await apiFetch('/farms/mine/');
  if (!res.ok) throw new Error('Fermes indisponibles');
  const data = await res.json();
  return Array.isArray(data) ? data : data.results ?? [];
}

export async function setActiveFarm(farmId: string) {
  const res = await apiFetch('/farms/active/', {
    method: 'POST',
    body: JSON.stringify({ farm_id: farmId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Changement de ferme impossible');
  }
  return res.json() as Promise<{ farm: any; membership: any }>;
}

export async function fetchOwnerConsolidation() {
  const res = await apiFetch('/reports/consolidation/');
  if (!res.ok) throw new Error('Consolidation multi-fermes indisponible');
  return res.json() as Promise<{
    generated_at: string;
    farms: Array<{
      farm_id: string;
      farm_name: string;
      is_default?: boolean;
      animals_total: number;
      poultry_total?: number;
      animals_sick: number;
      treasury_xof: string;
      receivable_xof: string;
      payable_xof: string;
      low_stock_count: number;
      overdue_tasks: number;
      month_in_xof?: string;
      month_out_xof?: string;
      month_result_xof?: string;
      city?: string;
      region?: string;
    }>;
    totals: {
      farms_count: number;
      animals_total: number;
      poultry_total?: number;
      animals_sick: number;
      treasury_xof: string;
      receivable_xof: string;
      payable_xof: string;
      low_stock_count: number;
      overdue_tasks: number;
    };
  }>;
}

/** Indicateurs d'élevage (ponte, mortalité, coût par plateau) et alertes. */
export async function fetchBreedingKpis(): Promise<{
  summary: {
    laying_rate_pct: number | null;
    mortality_pct_month: number | null;
    cost_per_tray_xof: number | null;
    eggs: number;
    eggs_net: number;
    deaths: number;
    headcount: number;
  };
  alerts: Array<{ level: 'critical' | 'warning'; message: string }>;
} | null> {
  const res = await apiFetch('/reports/kpis/');
  return res.ok ? res.json() : null;
}

/** Traites, part gardée, lait à vendre et meilleures laitières. */
export async function fetchMilkKpi(from: string, to: string): Promise<{
  liters: string;
  home_l: string;
  lost_l: string;
  net_l: string;
  liters_per_day: string;
  stock_on_hand: string;
  price_xof: string;
  value_xof: string;
  top_animals: Array<{ animal_id: string; internal_id: string; name: string; liters: string; liters_per_day: string }>;
} | null> {
  const res = await apiFetch(`/milk/kpi/?from=${from}&to=${to}`);
  return res.ok ? res.json() : null;
}

/** Le gérant fixe le prix du litre de lait de sa ferme. */
export const saveMilkPrice = (price: number) =>
  send('/milk/price/', 'POST', { price_xof: price }, 'Enregistrement du prix impossible.');

/** Collectes d’œufs sur une période. */
export async function fetchEggKpi(from: string, to: string): Promise<{
  eggs_per_tray: number;
  eggs_net: number;
  eggs_broken: number;
  lay_rate_percent_avg: number | null;
  stock_on_hand: string;
  cost_per_egg_xof?: string | null;
} | null> {
  const res = await apiFetch(`/eggs/kpi/?from=${from}&to=${to}`);
  return res.ok ? res.json() : null;
}

export type Flock = {
  id: string;
  code: string;
  name: string;
  age_weeks: number | null;
  current_count: number;
  deaths: number;
  eggs_today: number;
  collected_today: boolean;
  lay_rate_pct: number | null;
};
/** Type d'enclos : jeunes, pondeuses, chair, ou ajouté par la ferme. */
export type PoultryType = { id: string; name: string; lays_eggs: boolean };
export type FlockBuilding = {
  id: string;
  name: string;
  type_id: string | null;
  type_name: string;
  lays_eggs: boolean;
  capacity: number | null;
  heads: number;
  batches: Flock[];
};

/** Poules et œufs : chaque bâtiment avec ses lots, leur effectif et leur ponte. */
export async function fetchFlocks(days: string): Promise<{
  heads: number;
  deaths: number;
  types: (PoultryType & { heads: number })[];
  buildings: FlockBuilding[];
  unplaced: Flock[];
} | null> {
  const res = await apiFetch(`/eggs/flocks/?days=${days}`);
  return res.ok ? res.json() : null;
}

export async function fetchPoultryTypes(): Promise<PoultryType[]> {
  return fetchList('/facilities/poultry-types/', 'Types d’enclos indisponibles');
}

export async function createPoultryType(payload: { name: string; lays_eggs: boolean }) {
  return send('/facilities/poultry-types/', 'POST', payload, 'Type refusé. Il existe peut-être déjà.');
}

export async function updateBuilding(id: string, payload: Record<string, unknown>) {
  return send(`/facilities/buildings/${id}/`, 'PATCH', payload, 'Enclos refusé');
}

export async function createBatch(payload: Record<string, unknown>) {
  return send('/batches/', 'POST', payload, 'Lot refusé. Vérifiez le code.');
}

/** Plan d'élevage : actions en retard, du jour et de la semaine. */
export async function fetchPlanSummary(): Promise<{ overdue: number; today: number; week: number } | null> {
  const res = await apiFetch('/breeding/plan/summary/');
  return res.ok ? res.json() : null;
}

export async function fetchOwnerPeriod(from: string, to: string) {
  const q = `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const res = await apiFetch(`/reports/owner-period/${q}`);
  if (!res.ok) throw new Error('Résultats période indisponibles');
  return res.json();
}

export async function fetchOwnerReports() {
  const res = await apiFetch('/reports/owner-reports/');
  if (!res.ok) throw new Error('Rapports propriétaire indisponibles');
  const data = await res.json();
  return Array.isArray(data) ? data : data.results ?? [];
}

export async function createOwnerReport(payload: {
  title: string;
  period_start: string;
  period_end: string;
  difficulties?: string;
  recommendations?: string;
  notes?: string;
}) {
  const res = await apiFetch('/reports/owner-reports/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Création rapport impossible');
  }
  return res.json();
}

export async function submitOwnerReport(id: string) {
  const res = await apiFetch(`/reports/owner-reports/${id}/submit/`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Soumission rapport impossible');
  }
  return res.json();
}

/** PDF binaire d’un rapport propriétaire. */
export async function downloadOwnerReportPdf(
  id: string
): Promise<{ filename: string; base64: string }> {
  const res = await apiFetch(`/reports/owner-reports/${id}/pdf/`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'PDF rapport indisponible');
  }
  const buffer = await res.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 = globalThis.btoa(binary);
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  return {
    filename: match?.[1] || `rapport-proprietaire-${id}.pdf`,
    base64,
  };
}

export async function syncPull() {
  const res = await apiFetch('/sync/pull/');
  if (!res.ok) throw new Error('Pull sync échoué');
  return res.json() as Promise<{
    farm_id: string;
    animals: any[];
    tasks: any[];
    batches?: any[];
    inventory_items?: any[];
    feed_items?: any[];
    buildings?: any[];
    purchase_requests?: any[];
    settings?: { eggs_per_tray?: number };
  }>;
}

export async function fetchPurchaseRequests(status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  return fetchList(`/purchasing/requests/${q}`, 'Demandes d’achat indisponibles');
}

export async function submitPurchaseRequest(id: string) {
  const res = await apiFetch(`/purchasing/requests/${id}/submit/`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Soumission impossible');
  }
  return res.json();
}

export async function approvePurchaseRequest(id: string) {
  const res = await apiFetch(`/purchasing/requests/${id}/approve/`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Approbation refusée');
  }
  return res.json();
}

export async function rejectPurchaseRequest(id: string, reason = '') {
  const res = await apiFetch(`/purchasing/requests/${id}/reject/`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Rejet impossible');
  }
  return res.json();
}

export async function createPurchaseRequestOnline(payload: {
  category?: string;
  supplier?: string | null;
  notes?: string;
  items: Array<{
    description: string;
    quantity: string;
    unit_price_xof?: string;
    unit?: string;
  }>;
}) {
  const res = await apiFetch('/purchasing/requests/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Création demande impossible');
  }
  return res.json();
}

export async function createOrderFromPurchaseRequest(id: string) {
  const res = await apiFetch(`/purchasing/requests/${id}/create-order/`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Création commande d’achat refusée');
  }
  return res.json();
}

export async function createInvoiceFromPurchaseOrder(
  orderId: string,
  payload: { tax_xof?: string } = {}
) {
  const res = await apiFetch(
    `/purchasing/orders/${orderId}/create-invoice/`,
    {
      method: 'POST',
      body: JSON.stringify({ tax_xof: payload.tax_xof ?? '0' }),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Facture fournisseur impossible');
  }
  return res.json();
}

function unwrapList(data: any): any[] {
  return Array.isArray(data) ? data : data.results ?? [];
}

/** Lit toutes les pages d'une liste (le serveur en renvoie 25 lignes à la fois). */
export async function fetchList(path: string, failure: string): Promise<any[]> {
  const rows: any[] = [];
  const glue = path.includes('?') ? '&' : '?';
  for (let page = 1; page <= 10; page += 1) {
    const res = await apiFetch(`${path}${glue}page_size=200&page=${page}`);
    if (!res.ok) throw new Error(failure);
    const data = await res.json();
    rows.push(...unwrapList(data));
    if (Array.isArray(data) || !data.next) break;
  }
  return rows;
}

/** Envoie une écriture et remonte le message d'erreur du serveur. */
export async function send(
  path: string,
  method: 'POST' | 'PATCH',
  payload: unknown,
  failure: string
) {
  const res = await apiFetch(path, { method, body: JSON.stringify(payload) });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const first = err.detail || Object.values(err).flat()[0];
    throw new Error(typeof first === 'string' ? first : failure);
  }
  return res.json();
}

export async function fetchPartners(partnerType?: string) {
  const q = partnerType
    ? `?partner_type=${encodeURIComponent(partnerType)}`
    : '';
  return fetchList(`/partners/${q}`, 'Partenaires indisponibles');
}

export async function createPartner(payload: {
  name: string;
  partner_type?: string;
  phone?: string;
  city?: string;
  contact_person?: string;
  observations?: string;
}) {
  const res = await apiFetch('/partners/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || err.name?.[0] || 'Création partenaire impossible');
  }
  return res.json();
}

export type PartnerBalance = {
  partner_id: string;
  receivable_xof: string;
  payable_xof: string;
  customer_invoiced_xof?: string;
  customer_paid_xof?: string;
  supplier_invoiced_xof?: string;
  supplier_paid_xof?: string;
};

export async function fetchPartnerBalance(
  partnerId: string
): Promise<PartnerBalance> {
  const res = await apiFetch(`/payments/partners/${partnerId}/balance/`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Solde partenaire indisponible');
  }
  return res.json();
}

export async function fetchSalesOrders() {
  return fetchList('/sales/orders/', 'Commandes indisponibles');
}

export async function deliverSalesOrder(
  orderId: string,
  payload: { auto_confirm?: boolean } = {}
) {
  const res = await apiFetch(`/sales/orders/${orderId}/deliver/`, {
    method: 'POST',
    body: JSON.stringify({ auto_confirm: payload.auto_confirm ?? true }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Livraison impossible');
  }
  return res.json();
}

export async function createInvoiceFromSalesOrder(
  orderId: string,
  payload: { tax_xof?: string } = {}
) {
  const res = await apiFetch(`/sales/orders/${orderId}/create-invoice/`, {
    method: 'POST',
    body: JSON.stringify({ tax_xof: payload.tax_xof ?? '0' }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Facturation impossible');
  }
  return res.json();
}

export async function fetchPurchaseOrders(status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  return fetchList(`/purchasing/orders/${q}`, 'Commandes d’achat indisponibles');
}

export async function receivePurchaseOrder(
  orderId: string,
  payload: { auto_validate?: boolean } = {}
) {
  const res = await apiFetch(`/purchasing/orders/${orderId}/receive/`, {
    method: 'POST',
    body: JSON.stringify({ auto_validate: payload.auto_validate ?? true }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Réception commande impossible');
  }
  return res.json();
}

export async function fetchSalesQuotes() {
  return fetchList('/sales/quotes/', 'Devis indisponibles');
}

export async function createSalesQuote(payload: {
  customer: string;
  quoted_at: string;
  status?: string;
  notes?: string;
  items: Array<{
    description: string;
    quantity: string;
    unit?: string;
    unit_price_xof: string;
    product?: string | null;
    animal?: string | null;
    batch?: string | null;
  }>;
}) {
  const res = await apiFetch('/sales/quotes/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Création devis impossible');
  }
  return res.json();
}

export async function createSalesOrderFromQuote(payload: {
  customer: string;
  quote: string;
  ordered_at: string;
  notes?: string;
}) {
  const res = await apiFetch('/sales/orders/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Création commande impossible');
  }
  return res.json();
}

export async function fetchDeliveries(salesOrderId?: string) {
  const q = salesOrderId
    ? `?sales_order=${encodeURIComponent(salesOrderId)}`
    : '';
  const res = await apiFetch(`/deliveries/${q}`);
  if (!res.ok) throw new Error('Livraisons indisponibles');
  return unwrapList(await res.json());
}

export async function fetchCatalogProducts() {
  const rows = await fetchList(
    '/catalog/products/',
    'Catalogue produits indisponible'
  );
  return rows.filter((p) => p.is_active !== false);
}

export async function fetchInvoices(invoiceType?: string) {
  const q = invoiceType
    ? `?invoice_type=${encodeURIComponent(invoiceType)}`
    : '';
  return fetchList(`/invoices/${q}`, 'Factures indisponibles');
}

export async function fetchCashAccounts() {
  const res = await apiFetch('/treasury/accounts/?is_active=true');
  if (!res.ok) throw new Error('Comptes de trésorerie indisponibles');
  return unwrapList(await res.json());
}

export async function fetchPayments() {
  const res = await apiFetch('/payments/');
  if (!res.ok) throw new Error('Paiements indisponibles');
  return unwrapList(await res.json());
}

export async function payInvoice(
  invoiceId: string,
  payload: {
    amount_xof: string;
    method?: string;
    cash_account_id?: string;
    notes?: string;
  }
) {
  const res = await apiFetch(`/payments/invoices/${invoiceId}/pay/`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Paiement impossible');
  }
  return res.json();
}

export async function syncPush(operations: any[]) {
  const res = await apiFetch('/sync/push/', {
    method: 'POST',
    body: JSON.stringify({ operations }),
  });
  if (!res.ok) throw new Error('Push sync échoué');
  return res.json() as Promise<{ results: any[] }>;
}

export async function fetchDashboard() {
  const res = await apiFetch('/reports/dashboard/');
  if (!res.ok) throw new Error('Tableau de bord indisponible');
  return res.json() as Promise<{
    livestock: { total_animals: number; poultry_count: number; by_species: Array<{ species__name: string; count: number }> };
    inventory: { low_stock_count: number; estimated_stock_value_xof: string };
    commercial: {
      purchase_requests_pending: number;
      sales_total_xof: string;
      customer_receivable_xof: string;
      supplier_payable_xof: string;
    };
    finance: { treasury_total_xof: string; overdue_tasks: number };
  }>;
}

export async function fetchFarmMembers() {
  return fetchList('/farms/members/', 'Équipe indisponible');
}

export async function fetchFarmRoles() {
  const res = await apiFetch('/farms/roles/');
  if (!res.ok) throw new Error('Rôles indisponibles');
  const data = await res.json();
  return Array.isArray(data) ? data : data.results ?? [];
}

/** Compte neuf ; le mot de passe provisoire n’est renvoyé qu’une fois. */
export function createFarmAccount(payload: Record<string, unknown>) {
  return send('/farms/members/', 'POST', { ...payload, create_account: true }, 'Compte non créé');
}

export async function patchFarmMember(
  id: string,
  payload: { role_code?: string; is_active?: boolean }
) {
  const res = await apiFetch(`/farms/members/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Mise à jour membre impossible');
  }
  return res.json();
}

export async function fetchFarmSettings() {
  const res = await apiFetch('/farms/settings/');
  if (!res.ok) throw new Error('Paramètres ferme indisponibles');
  return res.json() as Promise<{
    currency: string;
    language: string;
    country: string;
    timezone: string;
    date_format: string;
    payment_methods: string[];
    invoice_numbering_auto: boolean;
    quote_numbering_auto: boolean;
    eggs_per_tray: number;
  }>;
}

export async function patchFarmSettings(payload: Record<string, unknown>) {
  const res = await apiFetch('/farms/settings/', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const detail =
      err.detail ||
      (typeof err === 'object'
        ? Object.values(err)
            .flat()
            .filter(Boolean)
            .join(' ')
        : '') ||
      'Enregistrement impossible';
    throw new Error(String(detail));
  }
  return res.json();
}

export async function fetchSpecies() {
  const res = await apiFetch('/species/');
  if (!res.ok) throw new Error('Especes indisponibles');
  return unwrapList(await res.json());
}

export async function fetchAnimalsOnline(params?: { status?: string }) {
  const q = params?.status
    ? `?status=${encodeURIComponent(params.status)}`
    : '';
  return fetchList(`/animals/${q}`, 'Animaux indisponibles');
}

export async function fetchAnimal(id: string) {
  const res = await apiFetch(`/animals/${id}/`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Fiche animal indisponible');
  }
  return res.json();
}

export async function createAnimal(payload: Record<string, unknown>) {
  const res = await apiFetch('/animals/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.detail || err.internal_id?.[0] || err.species?.[0] || 'Creation animal impossible'
    );
  }
  return res.json();
}

export async function updateAnimal(id: string, payload: Record<string, unknown>) {
  const res = await apiFetch(`/animals/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Mise a jour animal impossible');
  }
  return res.json();
}

export async function archiveAnimal(id: string) {
  const res = await apiFetch(`/animals/${id}/archive/`, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Archivage impossible');
  }
  return res.json();
}

export async function fetchAnimalWeights(animalId: string) {
  const res = await apiFetch(
    `/animals/weights/?animal=${encodeURIComponent(animalId)}`
  );
  if (!res.ok) throw new Error('Poids indisponibles');
  return unwrapList(await res.json());
}

export async function createAnimalWeight(payload: {
  animal: string;
  weight_kg: string | number;
  recorded_at: string;
  notes?: string;
}) {
  const res = await apiFetch('/animals/weights/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Enregistrement poids impossible');
  }
  return res.json();
}

export async function fetchAnimalMovements(animalId: string) {
  const res = await apiFetch(
    `/movements/?animal=${encodeURIComponent(animalId)}`
  );
  if (!res.ok) throw new Error('Mouvements indisponibles');
  return unwrapList(await res.json());
}

export async function createAnimalMovement(payload: Record<string, unknown>) {
  const res = await apiFetch('/movements/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Mouvement refusé');
  }
  return res.json();
}

export async function fetchHealthRecords(animalId?: string) {
  const q = animalId ? `?animal=${encodeURIComponent(animalId)}` : '';
  const res = await apiFetch(`/health/${q}`);
  if (!res.ok) throw new Error('Actes sanitaires indisponibles');
  return unwrapList(await res.json());
}

export async function fetchPendingHealthRecords() {
  return fetchList('/health/?validation_status=PENDING', 'Signalements indisponibles');
}

export async function createHealthRecordOnline(
  payload: Record<string, unknown>
) {
  const res = await apiFetch('/health/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Enregistrement sanitaire impossible');
  }
  return res.json();
}

/** Envoie les photos d'un acte ; renvoie le nombre d'échecs. */
export async function uploadHealthPhotos(recordId: string, photos: string[]) {
  let failed = 0;
  for (const photo_base64 of photos) {
    const res = await apiFetch(`/health/${recordId}/photos/`, {
      method: 'POST',
      body: JSON.stringify({ photo_base64 }),
    }).catch(() => null);
    if (!res?.ok) failed += 1;
  }
  return failed;
}

/** Scan : lien ou jeton du QR d'un animal → son identifiant dans la ferme active. */
export async function resolveAnimalQr(code: string): Promise<{ animal_id: string; internal_id: string; name: string }> {
  const res = await apiFetch(`/traceability/resolve/?code=${encodeURIComponent(code)}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.detail || 'QR inconnu dans cette ferme.');
  return data;
}

export async function fetchHealthCalendar(from?: string, to?: string) {
  const params = new URLSearchParams();
  if (from) params.set('from', from);
  if (to) params.set('to', to);
  const q = params.toString() ? `?${params.toString()}` : '';
  const res = await apiFetch(`/health/calendar/${q}`);
  if (!res.ok) throw new Error('Calendrier sanitaire indisponible');
  return res.json() as Promise<{
    period_start: string;
    period_end: string;
    results: any[];
    count: number;
  }>;
}

export async function fetchHealthReminders(days = 30) {
  const res = await apiFetch(`/health/reminders/?days=${days}`);
  if (!res.ok) throw new Error('Rappels sante indisponibles');
  return unwrapList(await res.json());
}

export async function fetchSupportTickets() {
  const res = await apiFetch('/support/tickets/');
  if (!res.ok) throw new Error('Tickets support indisponibles');
  const data = await res.json();
  return Array.isArray(data) ? data : data.results ?? [];
}

export async function createSupportTicket(payload: {
  subject: string;
  body: string;
  category?: string;
}) {
  const res = await apiFetch('/support/tickets/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Creation ticket impossible');
  }
  return res.json();
}

export async function fetchInAppNotifications(unreadOnly = false) {
  const q = unreadOnly ? '?unread=1' : '';
  const res = await apiFetch(`/support/notifications/${q}`);
  if (!res.ok) throw new Error('Notifications indisponibles');
  const data = await res.json();
  return {
    results: Array.isArray(data) ? data : data.results ?? [],
    unread_count: data.unread_count ?? 0,
  };
}

export async function markNotificationsRead(id?: string) {
  const path = id
    ? `/support/notifications/${id}/read/`
    : '/support/notifications/read/';
  const res = await apiFetch(path, { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Marquage lecture impossible');
  }
  return res.json();
}

export async function syncInAppNotifications() {
  const res = await apiFetch('/support/notifications/sync/', { method: 'POST' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Sync notifications impossible');
  }
  return res.json() as Promise<{ created: number }>;
}

export async function registerPushDevice(payload: {
  token: string;
  platform?: string;
  device_name?: string;
}) {
  const res = await apiFetch('/support/devices/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Enregistrement push impossible');
  }
  return res.json();
}

export async function transferTreasury(payload: {
  from_account_id: string;
  to_account_id: string;
  amount_xof: string;
  notes?: string;
}) {
  const res = await apiFetch('/treasury/transfer/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Virement impossible');
  }
  return res.json();
}

export async function authorizeInvoicePayment(invoiceId: string) {
  const res = await apiFetch(`/payments/invoices/${invoiceId}/authorize/`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Autorisation paiement impossible');
  }
  return res.json();
}

/** Export CSV compta (texte) pour partage mobile. */
export async function fetchAccountingCsv(from: string, to: string) {
  const q = `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const res = await apiFetch(`/reports/accounting-export/${q}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Export CSV impossible');
  }
  const text = await res.text();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  return {
    filename: match?.[1] || `export-compta-${from}-${to}.csv`,
    csv: text,
  };
}

/* —— Traçabilité —— */

export type TraceEvent = {
  date: string;
  kind: string;
  title: string;
  detail: string;
  ref?: string;
};

export type TraceDossier = {
  subject_type: 'ANIMAL' | 'BATCH' | string;
  animal_id?: string | null;
  batch_id?: string | null;
  label: string;
  origin?: string;
  species?: string;
  status?: string;
  events: TraceEvent[];
  internal_id?: string;
  tag_number?: string;
  code?: string;
  name?: string;
  birth_date?: string | null;
  formed_at?: string | null;
};

export type TraceLookupResult = {
  animals: Array<{
    id: string;
    label: string;
    internal_id: string;
    species: string;
    origin: string;
    status: string;
  }>;
  batches: Array<{
    id: string;
    label: string;
    code: string;
    species: string;
    origin: string;
    status: string;
  }>;
};

export type TraceCertificate = {
  id: string;
  number: string;
  animal?: string | null;
  animal_label?: string | null;
  batch?: string | null;
  batch_label?: string | null;
  subject_label?: string | null;
  customer?: string | null;
  customer_name?: string | null;
  sales_order?: string | null;
  sales_order_number?: string | null;
  issued_at: string;
  notes?: string;
};

export async function traceLookup(q: string): Promise<TraceLookupResult> {
  const query = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  const res = await apiFetch(`/traceability/lookup/${query}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Recherche traçabilité impossible');
  }
  return res.json();
}

export async function traceDossier(params: {
  animal?: string;
  batch?: string;
}): Promise<TraceDossier> {
  const qs = new URLSearchParams();
  if (params.animal) qs.set('animal', params.animal);
  if (params.batch) qs.set('batch', params.batch);
  const res = await apiFetch(`/traceability/dossier/?${qs.toString()}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Dossier de traçabilité introuvable');
  }
  return res.json();
}

export async function listTraceCertificates(params?: {
  animal?: string;
  batch?: string;
}): Promise<TraceCertificate[]> {
  const qs = new URLSearchParams();
  if (params?.animal) qs.set('animal', params.animal);
  if (params?.batch) qs.set('batch', params.batch);
  const q = qs.toString() ? `?${qs.toString()}` : '';
  const res = await apiFetch(`/traceability/certificates/${q}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Certificats introuvables');
  }
  const data = await res.json();
  return data.results || [];
}

export async function issueTraceCertificate(payload: {
  animal_id?: string;
  batch_id?: string;
  customer_id?: string;
  sales_order_id?: string;
  notes?: string;
}): Promise<TraceCertificate> {
  const res = await apiFetch('/traceability/certificates/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Émission certificat impossible');
  }
  return res.json();
}

/** Télécharge le PDF binaire d’un certificat. */
export async function downloadTraceCertificatePdf(
  id: string
): Promise<{ filename: string; base64: string }> {
  const res = await apiFetch(`/traceability/certificates/${id}/pdf/`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Téléchargement PDF impossible');
  }
  const buffer = await res.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  // btoa disponible dans Hermes / RN
  const base64 = globalThis.btoa(binary);
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  return {
    filename: match?.[1] || `tracabilite-${id}.pdf`,
    base64,
  };
}

/* ─── Personnel (RH) ─── */

export async function fetchEmployees(status?: string) {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  return fetchList(`/employees/${q}`, 'Personnel indisponible');
}

export async function createEmployee(payload: Record<string, unknown>) {
  const res = await apiFetch('/employees/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.detail ||
        err.role_codes?.[0] ||
        err.first_name?.[0] ||
        err.last_name?.[0] ||
        'Création fiche impossible'
    );
  }
  return res.json();
}

export async function updateEmployee(
  id: string,
  payload: Record<string, unknown>
) {
  const res = await apiFetch(`/employees/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.detail || err.role_codes?.[0] || 'Mise à jour fiche impossible'
    );
  }
  return res.json();
}

export async function fetchAttendance(params?: {
  date?: string;
  from?: string;
  to?: string;
  employee?: string;
}) {
  const sp = new URLSearchParams();
  if (params?.date) sp.set('date', params.date);
  if (params?.from) sp.set('from', params.from);
  if (params?.to) sp.set('to', params.to);
  if (params?.employee) sp.set('employee', params.employee);
  const q = sp.toString() ? `?${sp}` : '';
  const res = await apiFetch(`/employees/attendance/${q}`);
  if (!res.ok) throw new Error('Présences indisponibles');
  const data = await res.json();
  return unwrapList(data);
}

export async function saveAttendanceBulk(payload: {
  date: string;
  items: Array<{ employee_id: string; status: string; notes?: string }>;
}) {
  const res = await apiFetch('/employees/attendance/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Enregistrement présences impossible');
  }
  return res.json();
}

export async function fetchPayroll(params?: {
  kind?: string;
  employee?: string;
}) {
  const sp = new URLSearchParams();
  if (params?.kind) sp.set('kind', params.kind);
  if (params?.employee) sp.set('employee', params.employee);
  const q = sp.toString() ? `?${sp}` : '';
  const res = await apiFetch(`/employees/payroll/${q}`);
  if (!res.ok) throw new Error('Paie indisponible');
  const data = await res.json();
  return unwrapList(data);
}

export async function createPayroll(payload: {
  kind: 'ADVANCE' | 'SALARY';
  employee_id: string;
  cash_account_id: string;
  amount_xof?: string | number;
  period_start?: string;
  period_end?: string;
  notes?: string;
}) {
  const res = await apiFetch('/employees/payroll/', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(
      err.detail || err.amount_xof || 'Paiement paie impossible'
    );
  }
  return res.json();
}

/* ─── Audit ─── */

export async function fetchAuditLogs(params?: {
  action?: string;
  entity_type?: string;
}) {
  const sp = new URLSearchParams();
  if (params?.action) sp.set('action', params.action);
  if (params?.entity_type) sp.set('entity_type', params.entity_type);
  const q = sp.toString() ? `?${sp}` : '';
  const res = await apiFetch(`/audit/logs/${q}`);
  if (!res.ok) throw new Error('Journal d’audit indisponible');
  return unwrapList(await res.json());
}

/* ─── Backups ferme ─── */

export async function fetchFarmBackups() {
  const res = await apiFetch('/support/backups/');
  if (!res.ok) throw new Error('Liste des backups indisponible');
  return unwrapList(await res.json());
}

export async function createFarmBackup(label = '') {
  const res = await apiFetch('/support/backups/', {
    method: 'POST',
    body: JSON.stringify({ label }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Création backup impossible');
  }
  return res.json();
}

export async function fetchFarmBackupDownload(id: string) {
  const res = await apiFetch(`/support/backups/${id}/download/`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Téléchargement backup impossible');
  }
  const cd = res.headers.get('Content-Disposition') || '';
  const match = /filename="?([^"]+)"?/i.exec(cd);
  const json = await res.text();
  return {
    filename: match?.[1] || `backup-${id}.json`,
    json,
  };
}

export async function restoreFarmBackup(id: string) {
  const res = await apiFetch(`/support/backups/${id}/restore/`, {
    method: 'POST',
    body: JSON.stringify({}),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Restauration impossible');
  }
  return res.json() as Promise<{ report?: unknown; backup?: unknown }>;
}

export async function patchHealthRecord(
  id: string,
  payload: Record<string, unknown>
) {
  return send(`/health/${id}/`, 'PATCH', payload, 'Acte non modifié');
}

export async function decideHealthRecord(
  id: string,
  decision: 'validate' | 'reject',
  note = ''
) {
  return send(`/health/${id}/${decision}/`, 'POST', { note }, 'Décision refusée');
}

export async function fetchVaccinationProtocols() {
  return fetchList('/health/protocols/', 'Protocoles indisponibles');
}

export async function createVaccinationProtocol(
  payload: Record<string, unknown>
) {
  return send('/health/protocols/', 'POST', payload, 'Protocole refusé');
}

export async function fetchHealthNotifyLogs() {
  const res = await apiFetch('/health/notify/');
  if (!res.ok) throw new Error('Messages indisponibles');
  return unwrapList(await res.json());
}

export async function prepareHealthNotify(payload: Record<string, unknown>) {
  return send('/health/notify/prepare/', 'POST', payload, 'Message refusé');
}

export async function createTaskOnline(payload: Record<string, unknown>) {
  return send('/tasks/', 'POST', payload, 'Tâche refusée');
}

export async function fetchInventoryItem(id: string) {
  const res = await apiFetch(`/inventory/items/${id}/`);
  if (!res.ok) throw new Error('Article indisponible');
  return res.json();
}

/** Derniers mouvements de stock, du plus récent au plus ancien. */
export async function fetchStockMovements(params: { item?: string } = {}) {
  const q = params.item ? `?item=${params.item}&page_size=100` : '?page_size=100';
  const res = await apiFetch(`/inventory/movements/${q}`);
  if (!res.ok) throw new Error('Mouvements indisponibles');
  return unwrapList(await res.json());
}

export async function submitPhysicalCount(item: string, counted: string) {
  return send(
    '/inventory/physical-inventory/',
    'POST',
    { item, counted_quantity: counted },
    'Comptage refusé'
  );
}

export async function fetchFacilities(
  kind: 'zones' | 'buildings' | 'enclosures'
) {
  return fetchList(`/facilities/${kind}/`, 'Installations indisponibles');
}

export async function createFacility(
  kind: 'zones' | 'buildings' | 'enclosures',
  payload: Record<string, unknown>
) {
  return send(`/facilities/${kind}/`, 'POST', payload, 'Installation refusée');
}

export async function fetchBreeds() {
  return fetchList('/species/breeds/', 'Races indisponibles');
}

export async function createBreed(payload: Record<string, unknown>) {
  return send('/species/breeds/', 'POST', payload, 'Race refusée');
}
