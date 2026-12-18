import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../environments/environment';
import { Paginated } from './models';

export type PlanKind = 'VACCINE' | 'TREATMENT' | 'WEIGHING' | 'CULL' | 'OTHER';
export type PlanStatus = 'PENDING' | 'DONE' | 'SKIPPED';

export interface PlannedAction {
  id: string;
  batch: string;
  batch_code: string;
  batch_name: string;
  kind: PlanKind;
  kind_label: string;
  label: string;
  due_date: string;
  status: PlanStatus;
  status_label: string;
  source: string;
  done_at: string | null;
  done_by_name: string;
  notes: string;
}

export interface BatchCost {
  batch: string;
  code: string;
  name: string;
  species: string;
  species_code: string;
  heads: number;
  costs: { acquisition_xof: number; feed_xof: number; health_xof: number; other_xof: number; total_xof: number };
  feed_kg: number;
  target_margin_pct: number;
  cost_per_head_xof: number | null;
  min_price_per_head_xof: number | null;
  net_eggs: number;
  cost_per_egg_xof: number | null;
  min_price_per_tray_xof: number | null;
  has_acquisition_cost: boolean;
}

export interface TabaskiReservation {
  id: string;
  ram: string;
  ram_label: string;
  customer_name: string;
  customer_phone: string;
  agreed_price_xof: string;
  deposit_xof: string;
  balance_xof: string;
  pickup_date: string | null;
  status: 'RESERVED' | 'PAID' | 'DELIVERED' | 'CANCELLED';
  status_label: string;
  notes: string;
}

export interface TabaskiRam {
  id: string;
  animal: string;
  internal_id: string;
  name: string;
  tag_number: string;
  current_weight_kg: string | null;
  target_weight_kg: string | null;
  target_date: string | null;
  asking_price_xof: string;
  progress_pct: number | null;
  reservation: TabaskiReservation | null;
  notes: string;
}

export interface TabaskiSummary {
  rams: number;
  reserved: number;
  at_target_weight: number;
  agreed_total_xof: number;
  deposits_xof: number;
  balance_xof: number;
  delivered: number;
}

export interface MarketListing {
  id: string;
  batch: string | null;
  batch_code: string;
  title: string;
  description: string;
  quantity: number;
  unit: string;
  unit_price_xof: string;
  average_weight_kg: string | null;
  region: string;
  available_from: string | null;
  status: 'OPEN' | 'RESERVED' | 'CLOSED';
  status_label: string;
  new_offers: number;
  best_offer_xof: number | null;
  created_at: string;
}

export interface PublicListing {
  id: string;
  title: string;
  description: string;
  farm_name: string;
  species_name: string;
  quantity: number;
  unit: string;
  unit_price_xof: string;
  average_weight_kg: string | null;
  region: string;
  available_from: string | null;
}

export interface MarketOffer {
  id: string;
  buyer_name: string;
  buyer_phone: string;
  quantity: number;
  unit_price_xof: string;
  total_xof: string;
  message: string;
  status: 'NEW' | 'ACCEPTED' | 'REJECTED';
  status_label: string;
  created_at: string;
}

export interface ReceiptDraft {
  supplier: string;
  number: string;
  date: string | null;
  total_xof: number | null;
  category: 'FEED' | 'HEALTH' | 'OTHER';
  lines: Array<{ description: string; quantity: number; unit_price_xof: number; total_xof: number }>;
  description: string;
  confidence: number;
}

/** API des fonctions du lot B : plan d'élevage, coûts, Tabaski, marché, reçus. */
@Injectable({ providedIn: 'root' })
export class PremiumApiService {
  private readonly http = inject(HttpClient);
  private readonly api = environment.apiUrl;

  // Plan d'élevage
  listPlan(query: Record<string, string | number> = {}) {
    return this.http.get<Paginated<PlannedAction>>(`${this.api}/breeding/plan/`, {
      params: { page_size: 300, ...query },
    });
  }
  planSummary() {
    return this.http.get<{ overdue: number; today: number; week: number }>(`${this.api}/breeding/plan/summary/`);
  }
  setPlanStatus(id: string, status: PlanStatus) {
    return this.http.patch<PlannedAction>(`${this.api}/breeding/plan/${id}/`, { status });
  }
  regeneratePlan(batchId: string) {
    return this.http.post<{ created: number }>(`${this.api}/breeding/batches/${batchId}/plan/`, {});
  }

  // Prix de revient
  listCosts() {
    return this.http.get<{ results: BatchCost[] }>(`${this.api}/breeding/costs/`);
  }
  updateEconomics(batchId: string, payload: { acquisition_cost_xof?: number; other_costs_xof?: number; target_margin_pct?: number }) {
    return this.http.patch<BatchCost>(`${this.api}/breeding/batches/${batchId}/economics/`, payload);
  }

  // Tabaski
  tabaskiSummary() {
    return this.http.get<TabaskiSummary>(`${this.api}/breeding/tabaski/summary/`);
  }
  listRams() {
    return this.http.get<Paginated<TabaskiRam>>(`${this.api}/breeding/tabaski/rams/`, { params: { page_size: 300 } });
  }
  addRam(payload: Record<string, unknown>) {
    return this.http.post<TabaskiRam>(`${this.api}/breeding/tabaski/rams/`, payload);
  }
  updateRam(id: string, payload: Record<string, unknown>) {
    return this.http.patch<TabaskiRam>(`${this.api}/breeding/tabaski/rams/${id}/`, payload);
  }
  reserveRam(payload: Record<string, unknown>) {
    return this.http.post<TabaskiReservation>(`${this.api}/breeding/tabaski/reservations/`, payload);
  }
  updateReservation(id: string, payload: Record<string, unknown>) {
    return this.http.patch<TabaskiReservation>(`${this.api}/breeding/tabaski/reservations/${id}/`, payload);
  }

  // Marché
  publicListings(search = '') {
    return this.http.get<Paginated<PublicListing>>(`${this.api}/market/`, { params: search ? { search } : {} });
  }
  publicListing(id: string) {
    return this.http.get<PublicListing>(`${this.api}/market/listings/${id}/`);
  }
  sendOffer(id: string, payload: Record<string, unknown>) {
    return this.http.post<{ detail: string }>(`${this.api}/market/listings/${id}/offers/`, payload);
  }
  myListings() {
    return this.http.get<Paginated<MarketListing>>(`${this.api}/market/mine/`, { params: { page_size: 200 } });
  }
  publishListing(payload: Record<string, unknown>) {
    return this.http.post<MarketListing>(`${this.api}/market/mine/`, payload);
  }
  updateListing(id: string, payload: Record<string, unknown>) {
    return this.http.patch<MarketListing>(`${this.api}/market/mine/${id}/`, payload);
  }
  listingOffers(id: string) {
    return this.http.get<MarketOffer[]>(`${this.api}/market/mine/${id}/offers/`);
  }
  decideOffer(id: string, decision: 'accept' | 'reject') {
    return this.http.post<MarketOffer>(`${this.api}/market/offers/${id}/decision/`, { decision });
  }

  // Reçus
  readReceipt(file: File) {
    const form = new FormData();
    form.append('image', file);
    return this.http.post<{ backend: string; sandbox: boolean; text: string; draft: ReceiptDraft }>(
      `${this.api}/assist/receipt/`,
      form
    );
  }
}
