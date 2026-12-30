import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { Farm, FarmSettings, Paginated } from './models';
import { SaasPayment } from './operations-api.service';

export interface PlatformFarm extends Farm {
  license_type: string | null;
  license_status: string | null;
  has_saas_access: boolean;
  phone?: string;
  owner_full_name?: string;
  created_at?: string;
}

/** Fiche complète : identité, réglages et comptes de la ferme. */
export interface PlatformFarmSheet extends PlatformFarm {
  profile: Farm & Record<string, unknown>;
  settings: FarmSettings;
  members: Array<{
    id: string;
    username: string;
    name: string;
    phone: string;
    roles: string[];
    is_active: boolean;
    last_login: string | null;
  }>;
}

export interface PlatformTicket {
  id: string;
  farm_name: string;
  subject: string;
  body: string;
  category: string;
  status: string;
  created_by_label: string;
  reply: string;
  replied_at: string | null;
  created_at: string;
}

export interface PlatformPlan {
  id: string;
  code: string;
  name: string;
  description: string;
  billing_period: string;
  price_xof: string;
  currency: string;
  is_active: boolean;
  max_users: number | null;
  max_animals: number | null;
}

export interface PlatformLicense {
  id: string;
  farm: Farm;
  license_type: string;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
  notes: string;
  created_at: string;
}

export interface PlatformSubscription {
  id: string;
  farm_id: string;
  farm_name: string;
  plan: PlatformPlan;
  status: string;
  starts_at: string | null;
  ends_at: string | null;
  grace_ends_at: string | null;
  auto_renew: boolean;
  notes: string;
}

function unwrapList<T>(response: Paginated<T> | T[]): T[] {
  return Array.isArray(response) ? response : response.results ?? [];
}

@Injectable({ providedIn: 'root' })
export class PlatformApiService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiUrl}/saas/admin`;

  listFarms(): Observable<PlatformFarm[]> {
    return this.http
      .get<Paginated<PlatformFarm> | PlatformFarm[]>(`${this.base}/farms/`)
      .pipe(map(unwrapList));
  }

  patchFarmStatus(id: string, status: string): Observable<PlatformFarm> {
    return this.http.patch<PlatformFarm>(`${this.base}/farms/${id}/status/`, {
      status,
    });
  }

  getFarm(id: string): Observable<PlatformFarmSheet> {
    return this.http.get<PlatformFarmSheet>(`${this.base}/farms/${id}/`);
  }

  updateFarm(
    id: string,
    payload: { profile?: Record<string, unknown>; settings?: Partial<FarmSettings> }
  ): Observable<PlatformFarmSheet> {
    return this.http.patch<PlatformFarmSheet>(`${this.base}/farms/${id}/`, payload);
  }

  resetPassword(farmId: string, memberId: string) {
    return this.http.post<{ username: string; temporary_password: string }>(
      `${this.base}/farms/${farmId}/members/${memberId}/reset-password/`,
      {}
    );
  }

  listPayments(): Observable<SaasPayment[]> {
    return this.http
      .get<Paginated<SaasPayment> | SaasPayment[]>(`${this.base}/payments/`)
      .pipe(map(unwrapList));
  }

  decidePayment(id: string, accept: boolean, note = ''): Observable<SaasPayment> {
    return this.http.post<SaasPayment>(
      `${this.base}/payments/${id}/${accept ? 'confirm' : 'reject'}/`,
      { note }
    );
  }

  savePlan(plan: Partial<PlatformPlan>): Observable<PlatformPlan> {
    return plan.id
      ? this.http.patch<PlatformPlan>(`${this.base}/plans/${plan.id}/`, plan)
      : this.http.post<PlatformPlan>(`${this.base}/plans/`, plan);
  }

  listTickets(): Observable<PlatformTicket[]> {
    return this.http.get<PlatformTicket[]>(`${this.base}/tickets/`);
  }

  replyTicket(id: string, reply: string): Observable<PlatformTicket> {
    return this.http.post<PlatformTicket>(`${this.base}/tickets/${id}/reply/`, { reply });
  }

  listLicenses(): Observable<PlatformLicense[]> {
    return this.http
      .get<Paginated<PlatformLicense> | PlatformLicense[]>(`${this.base}/licenses/`)
      .pipe(map(unwrapList));
  }

  grantLifetime(farmId: string, notes = ''): Observable<PlatformLicense> {
    return this.http.post<PlatformLicense>(`${this.base}/licenses/lifetime/`, {
      farm_id: farmId,
      notes,
    });
  }

  listSubscriptions(): Observable<PlatformSubscription[]> {
    return this.http
      .get<Paginated<PlatformSubscription> | PlatformSubscription[]>(
        `${this.base}/subscriptions/`
      )
      .pipe(map(unwrapList));
  }

  listPlans(): Observable<PlatformPlan[]> {
    return this.http
      .get<Paginated<PlatformPlan> | PlatformPlan[]>(`${this.base}/plans/`)
      .pipe(map(unwrapList));
  }

  createSubscription(
    farmId: string,
    planId: string,
    durationDays?: number
  ): Observable<PlatformSubscription> {
    const body: Record<string, string | number> = {
      farm_id: farmId,
      plan_id: planId,
    };
    if (durationDays != null) {
      body['duration_days'] = durationDays;
    }
    return this.http.post<PlatformSubscription>(
      `${this.base}/subscriptions/create/`,
      body
    );
  }
}
