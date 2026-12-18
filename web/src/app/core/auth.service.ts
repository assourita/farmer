import { Injectable, signal, computed } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Router, UrlTree } from '@angular/router';
import { Observable, of, throwError, timer } from 'rxjs';
import {
  catchError,
  finalize,
  map,
  retry,
  shareReplay,
  switchMap,
  tap,
} from 'rxjs/operators';
import { environment } from '../../environments/environment';
import {
  Farm,
  FarmMembership,
  FarmOnboardPayload,
  FarmOnboardResponse,
  TokenResponse,
  TwoFactorChallenge,
  User,
} from './models';

const ACCESS_KEY = 'fm_access';
const REFRESH_KEY = 'fm_refresh';
const FARM_KEY = 'fm_farm_id';

/** Serveur éteint ou en cours de réveil (et non une session refusée). */
export function isServerUnavailable(err: unknown): boolean {
  return (
    err instanceof HttpErrorResponse && [0, 502, 503, 504].includes(err.status)
  );
}

/** Page interne demandée avant la connexion ; toute autre adresse est ignorée. */
export function safeNextUrl(next: string | null): string | null {
  return next && /^\/(app|platform)(\/|\?|$)/.test(next) ? next : null;
}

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
  private readonly accessToken = signal<string | null>(
    localStorage.getItem(ACCESS_KEY)
  );
  private readonly farmsLoaded = signal(false);
  readonly isAuthenticated = computed(() => !!this.accessToken());
  readonly sessionReady = computed(() => !!this.user() && this.farmsLoaded());
  /** Session en cours de restauration après un rechargement de page. */
  readonly restoring = signal(false);
  readonly serverUnreachable = signal(false);
  private refreshing$: Observable<string> | null = null;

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
    return this.accessToken();
  }

  private storeTokens(access: string, refresh?: string): void {
    localStorage.setItem(ACCESS_KEY, access);
    if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
    this.accessToken.set(access);
  }

  /** Prolonge la session ; un seul appel même si plusieurs requêtes expirent. */
  refreshAccess(): Observable<string> {
    const refresh = localStorage.getItem(REFRESH_KEY);
    if (!refresh) return throwError(() => new HttpErrorResponse({ status: 401 }));
    this.refreshing$ ??= this.http
      .post<{ access: string; refresh?: string }>(`${this.api}/auth/refresh/`, {
        refresh,
      })
      .pipe(
        tap((t) => this.storeTokens(t.access, t.refresh)),
        map((t) => t.access),
        finalize(() => (this.refreshing$ = null)),
        shareReplay(1)
      );
    return this.refreshing$;
  }

  /**
   * Charge utilisateur, fermes et droits avant d'ouvrir une page. Les contrôles
   * d'accès des pages s'appuient dessus : ils ne doivent pas s'exécuter avant.
   */
  ensureSession(url: string): Observable<boolean | UrlTree> {
    if (this.sessionReady()) return of(true);
    this.restoring.set(true);
    this.serverUnreachable.set(false);
    return this.loadSession().pipe(
      switchMap(() => this.loadFarms()),
      retry({
        count: 24,
        delay: (err) =>
          isServerUnavailable(err) ? timer(5000) : throwError(() => err),
      }),
      map(() => true as boolean | UrlTree),
      tap(() => this.restoring.set(false)),
      catchError((err) => {
        if (isServerUnavailable(err)) {
          // On garde la session : l'écran propose de réessayer.
          this.serverUnreachable.set(true);
          return of(false);
        }
        this.clearSession();
        this.restoring.set(false);
        return of(this.loginUrl(url));
      })
    );
  }

  loginUrl(next: string): UrlTree {
    const safe = safeNextUrl(next);
    return this.router.createUrlTree(['/login'], {
      queryParams: safe && safe !== '/app' ? { next: safe } : {},
    });
  }

  /** Session définitivement expirée pendant l'utilisation. */
  expireSession(): void {
    this.clearSession();
    if (!this.restoring()) {
      void this.router.navigateByUrl(this.loginUrl(this.router.url));
    }
  }

  /**
   * Premier temps de la connexion. Si la double authentification est active,
   * aucun jeton n'est stocké : la réponse contient le défi à valider par code.
   */
  login(username: string, password: string) {
    return this.http
      .post<TokenResponse | TwoFactorChallenge>(`${this.api}/auth/login/`, { username, password })
      .pipe(
        tap((res) => {
          if ('access' in res) this.storeTokens(res.access, res.refresh);
        })
      );
  }

  verifyTwoFactor(challenge: string, code: string) {
    return this.http
      .post<TokenResponse>(`${this.api}/auth/login/verify/`, { challenge, code })
      .pipe(tap((t) => this.storeTokens(t.access, t.refresh)));
  }

  resendTwoFactor(challenge: string) {
    return this.http.post<TwoFactorChallenge>(`${this.api}/auth/login/resend/`, { challenge });
  }

  setupTwoFactor(phone: string, channel: 'SMS' | 'WHATSAPP') {
    return this.http.post<TwoFactorChallenge>(`${this.api}/auth/2fa/setup/`, { phone, channel });
  }

  confirmTwoFactor(challenge: string, code: string) {
    return this.http
      .post<User>(`${this.api}/auth/2fa/confirm/`, { challenge, code })
      .pipe(tap((u) => this.user.set(u)));
  }

  disableTwoFactor(password: string) {
    return this.http
      .post<User>(`${this.api}/auth/2fa/disable/`, { password })
      .pipe(tap((u) => this.user.set(u)));
  }

  register(payload: Record<string, string>) {
    return this.http.post(`${this.api}/auth/register/`, payload);
  }

  forgotPassword(identifier: string) {
    return this.http.post<{ email_enabled: boolean }>(
      `${this.api}/auth/password/forgot/`,
      { identifier }
    );
  }

  resetPassword(payload: { uid: string; token: string; password: string }) {
    return this.http.post<{ username: string }>(
      `${this.api}/auth/password/reset/`,
      payload
    );
  }

  changePassword(current_password: string, password: string) {
    return this.http
      .post<TokenResponse>(`${this.api}/auth/password/change/`, {
        current_password,
        password,
      })
      .pipe(
        tap((tokens) => {
          this.storeTokens(tokens.access, tokens.refresh);
          this.user.update((u) => u && { ...u, must_change_password: false });
        })
      );
  }

  logout(): void {
    this.clearSession();
    void this.router.navigate(['/login']);
  }

  private clearSession(): void {
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(FARM_KEY);
    this.accessToken.set(null);
    this.user.set(null);
    this.memberships.set([]);
    this.farmsLoaded.set(false);
    this.activeFarmId.set(null);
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
        this.farmsLoaded.set(true);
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
          this.storeTokens(res.access, res.refresh);
          this.user.set(res.user);
          this.setActiveFarm(res.farm.id);
          if (res.membership) {
            this.memberships.set([res.membership]);
          }
        })
      );
  }
}
