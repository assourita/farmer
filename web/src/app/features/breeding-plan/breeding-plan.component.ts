import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgClass, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { AnimalBatch } from '../../core/models';
import { PlannedAction, PlanStatus, PremiumApiService } from '../../core/premium-api.service';
import { toastSignals } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

type View = 'upcoming' | 'overdue' | 'all';

const KIND_ICON: Record<string, string> = {
  VACCINE: 'syringe',
  TREATMENT: 'heart-pulse',
  WEIGHING: 'scale',
  CULL: 'tag',
  OTHER: 'check-square',
};

/** Plan d'élevage : vaccins, pesées et réformes créés à la mise en place de chaque lot. */
@Component({
  selector: 'app-breeding-plan',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DatePipe, RouterLink, IconComponent],
  templateUrl: './breeding-plan.component.html',
  styleUrl: './breeding-plan.component.scss',
})
export class BreedingPlanComponent implements OnInit {
  private readonly premium = inject(PremiumApiService);
  private readonly api = inject(FarmApiService);
  readonly auth = inject(AuthService);

  readonly view = signal<View>('upcoming');
  readonly batchFilter = signal('');
  readonly actions = signal<PlannedAction[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly summary = signal<{ overdue: number; today: number; week: number } | null>(null);
  readonly loading = signal(true);
  readonly busy = signal<string | null>(null);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly canEdit = computed(() => this.auth.hasAnyPermission('batches.manage', 'health.manage'));
  readonly today = new Date().toISOString().slice(0, 10);

  /** Regroupement par semaine pour une lecture « agenda ». */
  readonly groups = computed(() => {
    const map = new Map<string, PlannedAction[]>();
    for (const a of this.actions()) {
      const key = this.groupLabel(a);
      map.set(key, [...(map.get(key) ?? []), a]);
    }
    return [...map.entries()].map(([label, items]) => ({ label, items }));
  });

  ngOnInit(): void {
    this.api.list<AnimalBatch>('batches', { status: 'ACTIVE', page_size: 300 }).subscribe({
      next: (res) => this.batches.set(res.results),
    });
    this.load();
  }

  setView(v: View): void {
    this.view.set(v);
    this.load();
  }

  setBatch(id: string): void {
    this.batchFilter.set(id);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    const q: Record<string, string | number> = {};
    if (this.view() === 'upcoming') Object.assign(q, { upcoming: 1, days: 21 });
    if (this.view() === 'overdue') q['overdue'] = 1;
    if (this.batchFilter()) q['batch'] = this.batchFilter();
    this.premium.listPlan(q).subscribe({
      next: (res) => {
        this.actions.set(res.results);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Plan indisponible.'));
      },
    });
    this.premium.planSummary().subscribe({ next: (s) => this.summary.set(s) });
  }

  icon(a: PlannedAction): string {
    return KIND_ICON[a.kind] ?? 'check-square';
  }

  late(a: PlannedAction): boolean {
    return a.status === 'PENDING' && a.due_date < this.today;
  }

  set(a: PlannedAction, status: PlanStatus): void {
    if (this.busy()) return;
    this.busy.set(a.id);
    this.premium.setPlanStatus(a.id, status).subscribe({
      next: (fresh) => {
        this.busy.set(null);
        this.actions.update((rows) => rows.map((r) => (r.id === fresh.id ? fresh : r)));
        this.premium.planSummary().subscribe({ next: (s) => this.summary.set(s) });
      },
      error: (err) => {
        this.busy.set(null);
        this.error.set(apiErrorMessage(err, 'Modification refusée.'));
      },
    });
  }

  regenerate(): void {
    const id = this.batchFilter();
    if (!id || this.busy()) return;
    this.busy.set('regen');
    this.premium.regeneratePlan(id).subscribe({
      next: (r) => {
        this.busy.set(null);
        this.message.set(`${r.created} action(s) planifiée(s) pour ce lot.`);
        this.load();
      },
      error: (err) => {
        this.busy.set(null);
        this.error.set(apiErrorMessage(err, 'Plan impossible.'));
      },
    });
  }

  private groupLabel(a: PlannedAction): string {
    if (this.late(a)) return 'En retard';
    const d = new Date(a.due_date + 'T00:00:00');
    const now = new Date(this.today + 'T00:00:00');
    const days = Math.round((d.getTime() - now.getTime()) / 86_400_000);
    if (days === 0) return 'Aujourd’hui';
    if (days > 0 && days <= 7) return 'Cette semaine';
    if (days > 7 && days <= 14) return 'Semaine prochaine';
    return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }).replace(/^./, (c) => c.toUpperCase());
  }
}
