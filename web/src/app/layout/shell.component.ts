import {
  Component,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { NgFor, NgIf } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { FarmApiService } from '../core/farm-api.service';
import { InAppNotification } from '../core/models';
import {
  navGroupsForRoles,
  navModeOptions,
  primaryRoleCode,
  resolveHomeSpace,
  roleCodesFromMembership,
} from '../core/role-space';
import { IconComponent, SearchInputComponent } from '../shared';

type SearchHit = {
  kind: 'animal' | 'partner' | 'stock';
  id: string;
  title: string;
  subtitle: string;
  link: string;
};

@Component({
  selector: 'app-shell',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgFor,
    NgIf,
    IconComponent,
    SearchInputComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly router = inject(Router);
  readonly auth = inject(AuthService);

  readonly collapsed = signal(false);
  readonly mobileOpen = signal(false);
  readonly searchOpen = signal(false);
  readonly searchQuery = signal('');
  readonly searchHits = signal<SearchHit[]>([]);
  readonly searchBusy = signal(false);
  readonly notifOpen = signal(false);
  readonly userMenuOpen = signal(false);
  readonly apiOnline = signal(true);
  readonly reminderCount = signal(0);
  readonly pendingPurchaseCount = signal(0);
  readonly inAppUnread = signal(0);
  readonly inAppNotifications = signal<InAppNotification[]>([]);
  /** Mode sidebar actif (un rôle à la fois si cumul). */
  readonly navMode = signal<string>('');

  readonly user = computed(() => this.auth.user());
  readonly farm = computed(() => this.auth.activeFarm());
  readonly memberships = computed(() => this.auth.memberships());
  readonly canApprove = computed(() => this.auth.canApproveFinancial());

  readonly roleCodes = computed(() =>
    roleCodesFromMembership(this.auth.activeMembership())
  );
  readonly primaryRole = computed(() => primaryRoleCode(this.roleCodes()));
  readonly homePath = computed(() => resolveHomeSpace(this.roleCodes()).path);
  readonly navModes = computed(() => navModeOptions(this.roleCodes()));
  readonly isMultiRole = computed(() => this.navModes().length > 1);
  readonly activeNavMode = computed(() => {
    const mode = this.navMode();
    const codes = this.roleCodes();
    if (mode && codes.includes(mode)) return mode;
    return this.primaryRole();
  });
  readonly navGroups = computed(() =>
    navGroupsForRoles(this.roleCodes(), this.activeNavMode())
  );
  readonly roleLabel = computed(() => {
    const active = this.navModes().find((m) => m.code === this.activeNavMode());
    if (active) return active.label;
    return this.auth.activeMembership()?.role_name || 'Utilisateur';
  });
  readonly modeHint = computed(
    () => this.navModes().find((m) => m.code === this.activeNavMode())?.hint || ''
  );

  private readonly syncNavMode = effect(() => {
    const primary = this.primaryRole();
    const current = this.navMode();
    const codes = this.roleCodes();
    if (!current || !codes.includes(current)) {
      this.navMode.set(primary);
    }
  });
  readonly initials = computed(() => {
    const u = this.user();
    if (!u) return '??';
    const a = (u.first_name || u.username || '?').charAt(0);
    const b = (u.last_name || '').charAt(0);
    return (a + b).toUpperCase();
  });
  readonly notifTotal = computed(
    () =>
      this.inAppUnread() +
      this.reminderCount() +
      (this.canApprove() ? this.pendingPurchaseCount() : 0)
  );

  ngOnInit(): void {
    if (!this.auth.isAuthenticated()) {
      return;
    }
    this.auth
      .loadSession()
      .pipe(switchMap(() => this.auth.loadFarms()))
      .subscribe({
        next: () => this.refreshChrome(),
        error: () => this.auth.logout(),
      });
  }

  refreshChrome(): void {
    if (!this.auth.activeFarmId()) return;
    const canHealth = this.auth.hasAnyPermission(
      'health.view',
      'health.manage',
      'health.report'
    );
    const canPurchases = this.auth.hasAnyPermission(
      'purchases.view',
      'purchases.approve',
      'purchases.request'
    );
    forkJoin({
      reminders: canHealth
        ? this.api.listHealthReminders().pipe(catchError(() => of({ count: 0, results: [] })))
        : of({ count: 0, results: [] }),
      requests: canPurchases
        ? this.api
            .listPurchaseRequests()
            .pipe(catchError(() => of({ count: 0, results: [] as any[] })))
        : of({ count: 0, results: [] as any[] }),
      notifications: this.api.syncNotifications().pipe(
        catchError(() => of(null)),
        switchMap(() =>
          this.api.listNotifications().pipe(
            catchError(() => of({ results: [] as InAppNotification[], unread_count: 0 }))
          )
        )
      ),
      ping: this.api.reportsDashboard().pipe(catchError(() => of(null))),
    }).subscribe({
      next: (res) => {
        this.apiOnline.set(res.ping != null);
        this.reminderCount.set(res.reminders.count ?? res.reminders.results?.length ?? 0);
        this.pendingPurchaseCount.set(
          (res.requests.results || []).filter((r: any) => r.status === 'PENDING_APPROVAL')
            .length
        );
        this.inAppNotifications.set((res.notifications.results || []).slice(0, 8));
        this.inAppUnread.set(res.notifications.unread_count || 0);
      },
      error: () => this.apiOnline.set(false),
    });
  }

  toggleCollapse(): void {
    this.collapsed.update((v) => !v);
  }

  toggleMobile(): void {
    this.mobileOpen.update((v) => !v);
  }

  closeOverlays(): void {
    this.searchOpen.set(false);
    this.notifOpen.set(false);
    this.userMenuOpen.set(false);
    this.mobileOpen.set(false);
  }

  onFarmChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (!value || value === this.auth.activeFarmId()) return;
    this.auth.switchFarm(value).subscribe({
      next: () => location.reload(),
      error: () => {
        this.auth.setActiveFarm(value);
        location.reload();
      },
    });
  }

  onSearch(q: string): void {
    this.searchQuery.set(q);
    const term = q.trim();
    if (term.length < 2) {
      this.searchHits.set([]);
      this.searchOpen.set(!!term);
      return;
    }
    this.searchBusy.set(true);
    this.searchOpen.set(true);
    const canAnimals = this.auth.hasPermission('animals.view');
    const canPartners = this.auth.hasAnyPermission('partners.view', 'partners.manage');
    const canStock = this.auth.hasPermission('inventory.view');
    forkJoin({
      animals: canAnimals
        ? this.api.listAnimals(term).pipe(catchError(() => of({ results: [] as any[] })))
        : of({ results: [] as any[] }),
      partners: canPartners
        ? this.api.listPartners(term).pipe(catchError(() => of({ results: [] as any[] })))
        : of({ results: [] as any[] }),
      stock: canStock
        ? this.api.listInventory(term).pipe(catchError(() => of({ results: [] as any[] })))
        : of({ results: [] as any[] }),
    }).subscribe({
      next: (res) => {
        const hits: SearchHit[] = [
          ...res.animals.results.slice(0, 5).map((a: any) => ({
            kind: 'animal' as const,
            id: a.id,
            title: a.internal_id + (a.name ? ` · ${a.name}` : ''),
            subtitle: a.species_name || 'Animal',
            link: `/app/animals/${a.id}`,
          })),
          ...res.partners.results.slice(0, 5).map((p: any) => ({
            kind: 'partner' as const,
            id: p.id,
            title: p.name,
            subtitle: p.partner_type || 'Partenaire',
            link: '/app/partners',
          })),
          ...res.stock.results.slice(0, 5).map((i: any) => ({
            kind: 'stock' as const,
            id: i.id,
            title: `${i.code} · ${i.name}`,
            subtitle: `${i.quantity_on_hand} ${i.unit}`,
            link: '/app/inventory',
          })),
        ];
        this.searchHits.set(hits);
        this.searchBusy.set(false);
      },
      error: () => {
        this.searchBusy.set(false);
        this.apiOnline.set(false);
      },
    });
  }

  goHit(hit: SearchHit): void {
    this.closeOverlays();
    void this.router.navigateByUrl(hit.link);
  }

  setNavMode(code: string): void {
    this.navMode.set(code);
    this.closeOverlays();
    const mode = this.navModes().find((m) => m.code === code);
    if (mode?.homePath) {
      void this.router.navigateByUrl(mode.homePath);
    }
  }

  toggleNotif(): void {
    this.userMenuOpen.set(false);
    this.notifOpen.update((v) => !v);
  }

  toggleUserMenu(): void {
    this.notifOpen.set(false);
    this.userMenuOpen.update((v) => !v);
  }

  goProfile(): void {
    this.closeOverlays();
    void this.router.navigateByUrl('/app/profile');
  }

  goPlatform(): void {
    this.closeOverlays();
    void this.router.navigateByUrl('/platform');
  }

  goPublicSite(): void {
    this.closeOverlays();
    void this.router.navigateByUrl('/');
  }

  logout(): void {
    this.auth.logout();
  }
}
