import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { tap } from 'rxjs/operators';
import { environment } from '../../environments/environment';
import {
  Farm,
  FarmMembership,
  FarmOnboardPayload,
  FarmOnboardResponse,
  TokenResponse,
  User,
} from './models';

const ACCESS_KEY = 'fm_access';
const REFRESH_KEY = 'fm_refresh';
const FARM_KEY = 'fm_farm_id';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = environment.apiUrl;
  readonly user = signal<User | null>(null);
  readonly memberships = signal<FarmMembership[]>([]);
  readonly activeFarmId = signal<string | null>(localStorage.getItem(FARM_KEY));

  readonly activeMembership = computed(() => {
    const id = this.activeFarmId();
    return this.memberships().find((m) => m.farm.id === id) ?? this.memberships()[0] ?? null;
  });

  readonly activeFarm = computed(() => this.activeMembership()?.farm ?? null);
  readonly canApproveFinancial = computed(() => {
    const m = this.activeMembership();
    if (!m) return false;
    if (m.can_approve_financial === true) return true;
    const codes = m.role_codes || [m.role_code];
    return codes.includes('FARM_MANAGER');
  });
  readonly permissions = computed(
    () => new Set(this.activeMembership()?.permissions ?? [])
  );
  readonly isAuthenticated = computed(() => !!this.getAccessToken());

  hasPermission(code: string): boolean {
    if (!code) return true;
    if (code === 'purchases.approve' || code === 'finance.approve') {
      return this.canApproveFinancial();
    }
    return this.permissions().has(code);
  }

  hasAnyPermission(...codes: string[]): boolean {
    if (!codes.length) return true;
    return codes.some((c) => this.hasPermission(c));
  }

  constructor(
    private readonly http: HttpClient,
    private readonly router: Router
  ) {}

  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_KEY);
  }

  login(username: string, password: string) {
    return this.http
      .post<TokenResponse>(`${this.api}/auth/login/`, { username, password })
      .pipe(
        tap((tokens) => {
          localStorage.setItem(ACCESS_KEY, tokens.access);
          localStorage.setItem(REFRESH_KEY, tokens.refresh);
        })
      );
  }

  register(payload: Record<string, string>) {
    return this.http.post(`${this.api}/auth/register/`, payload);
  }

  logout(): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(FARM_KEY);
    this.user.set(null);
    this.memberships.set([]);
    this.activeFarmId.set(null);
    void this.router.navigate(['/login']);
  }

  loadSession() {
    return this.http.get<User>(`${this.api}/auth/me/`).pipe(
      tap((user) => this.user.set(user))
    );
  }

  updateProfile(payload: Partial<User>) {
    return this.http.patch<User>(`${this.api}/auth/me/`, payload).pipe(
      tap((user) => this.user.set(user))
    );
  }

  loadFarms() {
    return this.http.get<{ results?: FarmMembership[] } | FarmMembership[]>(
      `${this.api}/farms/mine/`
    ).pipe(
      tap((response) => {
        const list = Array.isArray(response) ? response : response.results ?? [];
        this.memberships.set(list);
        const current = this.activeFarmId();
        const stillValid = list.some((m) => m.farm.id === current);
        if (!stillValid && list.length) {
          const preferred = list.find((m) => m.is_default) ?? list[0];
          this.setActiveFarm(preferred.farm.id);
        }
      })
    );
  }

  setActiveFarm(farmId: string): void {
    localStorage.setItem(FARM_KEY, farmId);
    this.activeFarmId.set(farmId);
  }

  /** Bascule ferme + marque défaut côté serveur, puis recharge les memberships. */
  switchFarm(farmId: string) {
    return this.http
      .post<{ farm: Farm; membership: FarmMembership }>(
        `${this.api}/farms/active/`,
        { farm_id: farmId }
      )
      .pipe(
        tap(() => {
          this.setActiveFarm(farmId);
        })
      );
  }

  createFarm(payload: Partial<Farm> & { name: string }) {
    return this.http.post<{ farm: Farm; membership: FarmMembership }>(
      `${this.api}/farms/`,
      payload
    );
  }

  onboardFarm(payload: FarmOnboardPayload) {
    return this.http
      .post<FarmOnboardResponse>(`${this.api}/farms/onboard/`, payload)
      .pipe(
        tap((res) => {
          localStorage.setItem(ACCESS_KEY, res.access);
          localStorage.setItem(REFRESH_KEY, res.refresh);
          this.user.set(res.user);
          this.setActiveFarm(res.farm.id);
          if (res.membership) {
            this.memberships.set([res.membership]);
          }
        })
      );
  }
}
