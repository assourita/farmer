import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Paginated } from './models';

export type MissionStatus = 'ASSIGNED' | 'PICKED_UP' | 'DELIVERED' | 'CLOSED' | 'CANCELLED';

export interface MissionLine {
  id: string;
  product: string;
  product_type: string;
  label: string;
  unit: string;
  unit_price_xof: string;
  quantity_planned: string;
  quantity_picked_up: string;
  quantity_delivered: string;
  quantity_returned: string;
  quantity_lost: string;
  loss_reason: string;
}

export interface MissionEvent {
  id: string;
  kind: string;
  kind_label: string;
  happened_at: string;
  user_name: string;
  note: string;
  photo: string | null;
}

export interface Mission {
  id: string;
  number: string;
  status: MissionStatus;
  status_label: string;
  courier: string;
  courier_name: string;
  customer: string;
  customer_name: string;
  order_number: string | null;
  invoice: string | null;
  invoice_number: string | null;
  scheduled_for: string;
  address: string;
  contact_phone: string;
  instructions: string;
  assigned_by_name: string;
  picked_up_at: string | null;
  delivered_at: string | null;
  receiver_name: string;
  cash_collected_xof: string;
  closed_at: string | null;
  closed_by_name: string;
  has_incident: boolean;
  lines: MissionLine[];
  events: MissionEvent[];
}

export interface Courier {
  id: string;
  name: string;
  phone: string;
}

export interface MissionSummary {
  missions: number;
  delivered_xof: string;
  returned_xof: string;
  lost_xof: string;
  couriers: Array<{
    courier_id: string;
    name: string;
    missions: number;
    open: number;
    delivered_xof: string;
    returned_xof: string;
    lost_xof: string;
  }>;
}

export interface ReportItem {
  code: string;
  label: string;
  activity: string;
  quantity: string | number;
  unit: string;
  text: string;
  recorded?: boolean;
}

export type ReportStatus = 'TO_CHECK' | 'VALIDATED' | 'CORRECTED';

export interface DailyReport {
  id: string;
  reported_at: string;
  activity: string;
  activity_label: string;
  source: string;
  source_label: string;
  reporter_name: string;
  employee: string | null;
  content: string;
  photo: string | null;
  status: ReportStatus;
  status_label: string;
  items: ReportItem[];
  entered_by_name: string;
  checked_by_name: string;
  checked_at: string | null;
  changes: Array<{
    id: string;
    status_label: string;
    user_name: string;
    previous_content: string;
    note: string;
    created_at: string;
  }>;
  created_at: string;
}

export interface SpendingRequest {
  id: string;
  kind: 'EXPENSE' | 'ADVANCE' | 'SALARY';
  kind_label: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';
  status_label: string;
  label: string;
  category: string;
  amount_xof: string;
  account_name: string;
  account_balance_xof: string;
  employee_name: string;
  notes: string;
  requested_by_name: string;
  decided_by_name: string;
  decided_at: string | null;
  decision_note: string;
  created_at: string;
}

/** Réponse 202 : la dépense attend l’accord du propriétaire. */
export interface PendingApproval {
  pending_approval: true;
  detail: string;
}

export function pendingApproval(res: unknown): PendingApproval | null {
  const body = res as Partial<PendingApproval> | null;
  return body?.pending_approval ? (body as PendingApproval) : null;
}

export interface OwnerSubscription {
  farm_name: string;
  farm_status: string;
  has_access: boolean;
  lifetime: boolean;
  license: { type_label: string; status_label: string; ends_at: string | null } | null;
  subscription: {
    id: string;
    plan: SaasPlan;
    status: string;
    starts_at: string | null;
    ends_at: string | null;
    grace_ends_at: string | null;
  } | null;
  plans: SaasPlan[];
  payments: SaasPayment[];
}

export interface SaasPlan {
  id: string;
  code: string;
  name: string;
  description: string;
  billing_period: string;
  price_xof: string;
  max_users: number | null;
  max_animals: number | null;
  is_active: boolean;
}

export interface SaasPayment {
  id: string;
  farm: string;
  farm_name: string;
  plan_name: string | null;
  duration_days: number | null;
  amount_xof: string;
  method: string;
  method_label: string;
  status: string;
  status_label: string;
  paid_at: string | null;
  reference: string;
  notes: string;
  created_at: string;
}

type Query = Record<string, string | number>;

/** Livraisons du coursier, journal de la ferme, dépenses à approuver, abonnement. */
@Injectable({ providedIn: 'root' })
export class OperationsApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  // Livraisons
  missions(query: Query = {}): Observable<Paginated<Mission>> {
    return this.http.get<Paginated<Mission>>(`${this.api}/missions/`, {
      params: { page_size: 200, ...query },
    });
  }

  couriers(): Observable<Courier[]> {
    return this.http.get<Courier[]>(`${this.api}/missions/couriers/`);
  }

  missionSummary(from: string, to: string): Observable<MissionSummary> {
    return this.http.get<MissionSummary>(`${this.api}/missions/summary/`, { params: { from, to } });
  }

  createMission(payload: Record<string, unknown>): Observable<Mission> {
    return this.http.post<Mission>(`${this.api}/missions/`, payload);
  }

  missionAction(
    id: string,
    action: 'pickup' | 'deliver' | 'incident' | 'close' | 'cancel',
    payload: Record<string, unknown> = {},
    photo: File | null = null
  ): Observable<Mission> {
    return this.http.post<Mission>(`${this.api}/missions/${id}/${action}/`, body(payload, photo));
  }

  // Journal de la ferme
  reports(query: Query = {}): Observable<Paginated<DailyReport>> {
    return this.http.get<Paginated<DailyReport>>(`${this.api}/journal/`, {
      params: { page_size: 100, ...query },
    });
  }

  previewReport(content: string): Observable<{ items: ReportItem[]; activity: string }> {
    return this.http.post<{ items: ReportItem[]; activity: string }>(
      `${this.api}/journal/preview/`,
      { content }
    );
  }

  createReport(payload: Record<string, unknown>, photo: File | null): Observable<DailyReport> {
    return this.http.post<DailyReport>(`${this.api}/journal/`, body(payload, photo));
  }

  checkReport(id: string, payload: { content?: string; note?: string }): Observable<DailyReport> {
    return this.http.post<DailyReport>(`${this.api}/journal/${id}/check/`, payload);
  }

  /** Coche une ou plusieurs lignes du rapport ; les codes absents sont ignorés s’il y en a plusieurs. */
  markRecorded(id: string, ...codes: string[]): Observable<DailyReport> {
    return this.http.post<DailyReport>(`${this.api}/journal/${id}/recorded/`, { codes });
  }

  // Dépenses, avances et salaires soumis au propriétaire
  spending(query: Query = {}): Observable<Paginated<SpendingRequest>> {
    return this.http.get<Paginated<SpendingRequest>>(`${this.api}/spending/`, {
      params: { page_size: 200, ...query },
    });
  }

  decideSpending(
    id: string,
    action: 'approve' | 'reject' | 'cancel',
    note = ''
  ): Observable<SpendingRequest> {
    return this.http.post<SpendingRequest>(`${this.api}/spending/${id}/${action}/`, { note });
  }

  // Abonnement de la ferme
  subscription(): Observable<OwnerSubscription> {
    return this.http.get<OwnerSubscription>(`${this.api}/saas/mine/`);
  }

  renew(payload: {
    plan: string;
    periods: number;
    method: string;
    reference: string;
  }): Observable<SaasPayment> {
    return this.http.post<SaasPayment>(`${this.api}/saas/mine/`, payload);
  }
}

/** Formulaire avec photo : les listes partent en JSON, le reste tel quel. */
function body(payload: Record<string, unknown>, photo: File | null): FormData | Record<string, unknown> {
  if (!photo) return payload;
  const form = new FormData();
  for (const [key, value] of Object.entries(payload)) {
    if (value === null || value === undefined || value === '') continue;
    form.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value));
  }
  form.append('photo', photo);
  return form;
}

/** Quantité lisible : les œufs se comptent en plateaux, le reste dans son unité. */
export function quantityLabel(
  value: string | number,
  line: { product_type: string; unit: string },
  perTray: number
): string {
  const n = Number(value) || 0;
  const fr = (x: number) => x.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  if (line.product_type === 'EGGS' && n >= perTray) {
    const trays = Math.floor(n / perTray);
    const rest = n - trays * perTray;
    return `${fr(trays)} plateau${trays > 1 ? 'x' : ''}${rest ? ` + ${fr(rest)} œufs` : ''}`;
  }
  const unit = line.product_type === 'EGGS' ? (n > 1 ? 'œufs' : 'œuf') : line.unit;
  return `${fr(n)} ${unit}`.trim();
}

/** « 145 œufs », « 3 sacs », « 9 kg ». */
export function unitLabel(quantity: string | number, unit: string): string {
  if (Number(quantity) < 2 || !unit || unit === 'kg') return unit;
  return unit === 'plateau' ? 'plateaux' : `${unit}s`;
}

export function toNumber(v: unknown): number {
  return Number(String(v ?? '').replace(/\s/g, '').replace(',', '.')) || 0;
}
