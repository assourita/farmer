import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { environment } from '../../environments/environment';
import { Farm, Paginated } from './models';

export interface PlatformFarm extends Farm {
  license_type: string | null;
  license_status: string | null;
  has_saas_access: boolean;
  created_at?: string;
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
