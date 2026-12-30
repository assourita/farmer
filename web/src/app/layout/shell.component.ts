import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  IsActiveMatchOptions,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { NgFor, NgIf } from '@angular/common';
import { Observable, Subject, forkJoin, of } from 'rxjs';
import { catchError, debounceTime, filter, switchMap } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { FarmApiService } from '../core/farm-api.service';
import { InAppNotification } from '../core/models';
import {
  NavBadge,
  NavItem,
  navGroupsForRoles,
  navModeOptions,
  primaryRoleCode,
  resolveHomeSpace,
  roleCodesFromMembership,
  tabsForRole,
} from '../core/role-space';
import { ThemeService } from '../core/theme.service';
import { ToastService } from '../core/toast.service';
import { IconComponent, SearchInputComponent, ToastsComponent } from '../shared';
import { LabelPipe } from '../shared/label.pipe';

/** Options stables (mêmes références) pour éviter des cycles de détection. */
const ACTIVE_WITH_QUERY: IsActiveMatchOptions = {
  paths: 'exact',
  queryParams: 'subset',
  fragment: 'ignored',
  matrixParams: 'ignored',
};
const ACTIVE_EXACT: IsActiveMatchOptions = {
  paths: 'exact',
  queryParams: 'ignored',
  fragment: 'ignored',
  matrixParams: 'ignored',
};
const ACTIVE_SUBSET: IsActiveMatchOptions = {
  paths: 'subset',
  queryParams: 'ignored',
  fragment: 'ignored',
  matrixParams: 'ignored',
};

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
    LabelPipe,
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    NgFor,
    NgIf,
    IconComponent,
    SearchInputComponent,
    ToastsComponent,
  ],
  templateUrl: './shell.component.html',
  styleUrl: './shell.component.scss',
})
export class ShellComponent implements OnInit, OnDestroy {
  private readonly api = inject(FarmApiService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);
  readonly auth = inject(AuthService);
  readonly theme = inject(ThemeService);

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
  readonly spaceMenuOpen = signal(false);
  readonly overdueCount = signal(0);
  readonly lowStockCount = signal(0);
  readonly paymentsCount = signal(0);
  readonly journalCount = signal(0);
  readonly deliveriesCount = signal(0);
  private readonly pendingSpendingCount = signal(0);
  /** Tout ce qui attend l’accord du propriétaire. */
  readonly approvalsCount = computed(
    () => this.pendingPurchaseCount() + this.pendingSpendingCount() + this.paymentsCount()
  );
  readonly isCourier = computed(() => this.activeNavMode() === 'COURIER');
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
  readonly tabs = computed(() => tabsForRole(this.activeNavMode()));
  readonly roleLabel = computed(() => {
    const active = this.navModes().find((m) => m.code === this.activeNavMode());
    if (active) return active.label;
    return this.auth.activeMembership()?.role_name || 'Utilisateur';
  });
  readonly modeHint = computed(
    () => this.navModes().find((m) => m.code === this.activeNavMode())?.hint || ''
  );

  private readonly staleCounts = new Subject<void>();
  private readonly countsAfterNavigation = this.router.events
    .pipe(filter((e) => e instanceof NavigationEnd), takeUntilDestroyed())
    .subscribe(() => this.staleCounts.next());
  private readonly countsAfterAction = effect(() => {
    if (this.toast.toasts().some((t) => t.kind === 'ok')) this.staleCounts.next();
  });
  private readonly countsLoader = this.staleCounts
    .pipe(debounceTime(300), takeUntilDestroyed())
    .subscribe(() => this.refreshCounts());

  private readonly syncNavMode = effect(() => {
    const primary = this.primaryRole();
    const current = this.navMode();
    const codes = this.roleCodes();
    if (!current || !codes.includes(current)) {
      this.navMode.set(primary);
    }
  });
  readonly fullName = computed(() => {
    const u = this.user();
    if (!u) return '';
    const name = [u.first_name, u.last_name].filter(Boolean).join(' ').trim();
    return name || u.username;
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
      (this.canApprove() ? this.approvalsCount() : 0)
  );

  ngOnInit(): void {
    // Session et droits déjà chargés par authGuard.
    this.theme.apply();
    this.refreshChrome();
  }

  ngOnDestroy(): void {
    this.theme.clear();
  }

  refreshChrome(): void {
    if (!this.auth.activeFarmId()) return;
    const canHealth = this.auth.hasAnyPermission(
      'health.view',
      'health.manage',
      'health.report'
    );
    // Le coursier reçoit ses notifications, il ne les calcule pas pour la ferme.
    const synced: Observable<unknown> = this.auth.hasPermission('dashboard.view')
      ? this.api.syncNotifications()
      : of(null);
    this.staleCounts.next();
    forkJoin({
      reminders: canHealth
        ? this.api.listHealthReminders().pipe(catchError(() => of({ count: 0, results: [] })))
        : of({ count: 0, results: [] }),
      notifications: synced.pipe(
        catchError(() => of(null)),
        switchMap(() =>
          this.api.listNotifications().pipe(
            catchError(() => of({ results: [] as InAppNotification[], unread_count: 0 }))
          )
        )
      ),
      ping: this.auth.hasPermission('dashboard.view')
        ? this.api.reportsDashboard().pipe(catchError(() => of(null)))
        : of({}),
    }).subscribe({
      next: (res) => {
        this.apiOnline.set(res.ping != null);
        this.reminderCount.set(res.reminders.count ?? res.reminders.results?.length ?? 0);
        this.inAppNotifications.set((res.notifications.results || []).slice(0, 8));
        this.inAppUnread.set(res.notifications.unread_count || 0);
        const ping = res.ping as { inventory?: { low_stock_count?: number } } | null;
        this.lowStockCount.set(ping?.inventory?.low_stock_count || 0);
      },
      error: () => this.apiOnline.set(false),
    });
  }

  /** Compteurs du menu : relus à chaque page et après chaque action réussie. */
  private refreshCounts(): void {
    if (!this.auth.activeFarmId()) return;
    const count = (path: string, query: Record<string, string | number>) =>
      this.api.list<unknown>(path, { ...query, page_size: 1 });
    if (this.auth.hasAnyPermission('tasks.manage', 'team.manage', 'tasks.view', 'tasks.self')) {
      const mine: Record<string, number> = this.auth.hasAnyPermission('tasks.manage', 'team.manage')
        ? {}
        : { mine: 1 };
      count('tasks', { status: 'OVERDUE', ...mine }).subscribe({
        next: (res) => this.overdueCount.set(res.count),
        error: () => undefined,
      });
    }
    if (this.auth.hasPermission('journal.record')) {
      count('journal', { status: 'TO_CHECK' }).subscribe({
        next: (res) => this.journalCount.set(res.count),
        error: () => undefined,
      });
    }
    if (this.auth.hasPermission('missions.manage')) {
      count('missions', { status: 'DELIVERED' }).subscribe({
        next: (res) => this.deliveriesCount.set(res.count),
        error: () => undefined,
      });
    }
    if (!this.canApprove()) return;
    count('spending', { status: 'PENDING' }).subscribe({
      next: (res) => this.pendingSpendingCount.set(res.count),
      error: () => undefined,
    });
    count('purchasing/requests', { status: 'PENDING_APPROVAL' }).subscribe({
      next: (res) => this.pendingPurchaseCount.set(res.count),
      error: () => undefined,
    });
    this.api.listInvoices().subscribe({
      next: (res) =>
        this.paymentsCount.set(
          res.results.filter(
            (i) =>
              i.invoice_type === 'SUPPLIER' &&
              !i.payment_authorized_at &&
              Number(i.balance_due_xof || 0) > 0 &&
              !['CANCELLED', 'PAID'].includes(i.status)
          ).length
        ),
      error: () => undefined,
    });
  }

  badgeCount(badge?: NavBadge): number {
    switch (badge) {
      case 'approvals':
        return this.canApprove() ? this.approvalsCount() : 0;
      case 'reminders':
        return this.reminderCount();
      case 'overdue':
        return this.overdueCount();
      case 'lowstock':
        return this.lowStockCount();
      case 'payments':
        return this.canApprove() ? this.paymentsCount() : 0;
      case 'journal':
        return this.journalCount();
      case 'deliveries':
        return this.deliveriesCount();
      default:
        return 0;
    }
  }

  activeOptions(item: NavItem): IsActiveMatchOptions {
    if (item.query) return ACTIVE_WITH_QUERY;
    return item.path.startsWith('/app/spaces') || item.path === '/app/courier' ? ACTIVE_EXACT : ACTIVE_SUBSET;
  }

  toggleCollapse(): void {
    this.collapsed.update((v) => !v);
  }

  toggleMobile(): void {
    this.mobileOpen.update((v) => !v);
  }

  closeOverlays(): void {
    this.spaceMenuOpen.set(false);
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

  logout(): void {
    this.auth.logout();
  }
}
