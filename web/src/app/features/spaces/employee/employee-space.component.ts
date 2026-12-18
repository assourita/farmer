import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  Animal,
  AnimalBatch,
  EggTodaySummary,
  FarmTask,
  HealthRecord,
  PurchaseRequest,
} from '../../../core/models';
import { ToastService } from '../../../core/toast.service';
import {
  DrawerComponent,
  IconComponent,
  LabelPipe,
  LoadingStateComponent,
} from '../../../shared';

const OPEN = ['OVERDUE', 'IN_PROGRESS', 'TODO'];
const REMARK = 'Simple remarque';

/** Accueil de l’employé : 4 grands boutons, puis les tâches du jour. */
@Component({
  selector: 'app-employee-space',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    RouterLink,
    ReactiveFormsModule,
    IconComponent,
    DrawerComponent,
    LabelPipe,
    LoadingStateComponent,
  ],
  templateUrl: './employee-space.component.html',
  styleUrls: ['../shared/space-shell.scss'],
})
export class EmployeeSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);
  readonly auth = inject(AuthService);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly busy = signal('');
  readonly tasks = signal<FarmTask[]>([]);
  readonly doneToday = signal<FarmTask[]>([]);
  readonly animals = signal<Animal[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly reports = signal<HealthRecord[]>([]);
  readonly needs = signal<PurchaseRequest[]>([]);
  readonly eggs = signal<EggTodaySummary | null>(null);
  readonly form = signal<'' | 'report' | 'need'>('');

  readonly firstName = computed(
    () => this.auth.user()?.first_name || this.auth.user()?.username || ''
  );
  readonly todayLabel = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  /** En retard d’abord, puis en cours, puis à faire ; la plus proche en premier. */
  readonly openTasks = computed(() =>
    [...this.tasks()].sort(
      (a, b) =>
        OPEN.indexOf(a.status) - OPEN.indexOf(b.status) ||
        (a.due_at || '9').localeCompare(b.due_at || '9')
    )
  );
  readonly overdue = computed(() => this.tasks().filter((t) => t.status === 'OVERDUE').length);

  readonly remark = REMARK;
  readonly problems = [
    'Toux / respiration',
    'Diarrhée',
    'Ne mange pas',
    'Blessure',
    'Boiterie',
    'Mort',
    REMARK,
  ];
  readonly needKinds = [
    { label: 'Aliment', category: 'FEED' },
    { label: 'Abreuvoir', category: 'EQUIPMENT' },
    { label: 'Mangeoire', category: 'EQUIPMENT' },
    { label: 'Litière', category: 'MATERIAL' },
    { label: 'Outils', category: 'MATERIAL' },
    { label: 'Autre', category: 'OTHER' },
  ];

  readonly reportForm = this.fb.nonNullable.group({
    target: ['batch'],
    id: ['', Validators.required],
    problem: ['', Validators.required],
    count: [1, [Validators.required, Validators.min(1)]],
    note: [''],
  });
  readonly needForm = this.fb.nonNullable.group({
    kind: ['', Validators.required],
    quantity: [1, [Validators.required, Validators.min(1)]],
    notes: [''],
  });

  ngOnInit(): void {
    if (!this.auth.activeFarmId()) {
      this.loading.set(false);
      this.error.set('Aucune ferme active.');
      return;
    }
    this.reload();
  }

  reload(): void {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    const list = <T>(path: string, query: Record<string, string | number> = {}) =>
      this.api.list<T>(path, { page_size: 500, ...query }).pipe(
        map((res) => res.results),
        catchError(() => of(null))
      );
    forkJoin({
      open: forkJoin(OPEN.map((status) => list<FarmTask>('tasks', { mine: 1, status }))),
      done: list<FarmTask>('tasks', {
        mine: 1,
        status: 'COMPLETED',
        completed_at__gte: midnight.toISOString(),
      }),
      animals: list<Animal>('animals', { status: 'ACTIVE' }),
      batches: list<AnimalBatch>('batches', { status: 'ACTIVE' }),
      reports: list<HealthRecord>('health', { page_size: 100 }),
      needs: list<PurchaseRequest>('purchasing/requests', { mine: 1, page_size: 5 }),
      eggs: this.api.eggTodaySummary().pipe(catchError(() => of(null))),
    }).subscribe((res) => {
      this.loading.set(false);
      if (res.open.some((rows) => !rows)) {
        this.error.set('Vos tâches n’ont pas pu être chargées. Vérifiez la connexion.');
        return;
      }
      this.error.set('');
      this.tasks.set(res.open.flatMap((rows) => rows || []));
      this.doneToday.set(res.done || []);
      this.animals.set(res.animals || []);
      this.batches.set(res.batches || []);
      const me = this.auth.user()?.id;
      this.reports.set((res.reports || []).filter((h) => h.reported_by === me).slice(0, 5));
      this.needs.set(res.needs || []);
      this.eggs.set(res.eggs);
    });
  }

  setStatus(task: FarmTask, status: 'IN_PROGRESS' | 'COMPLETED'): void {
    this.busy.set(task.id);
    this.api.updateTaskStatus(task.id, status).subscribe({
      next: () =>
        this.sent(`${status === 'COMPLETED' ? 'C’est fait' : 'Tâche commencée'} : ${task.title}`),
      error: (e) => this.failed(e, 'Action impossible. Réessayez.'),
    });
  }

  step(control: FormControl<number>, delta: number): void {
    control.setValue(Math.max(1, Number(control.value || 0) + delta));
  }

  setTarget(target: 'batch' | 'animal'): void {
    this.reportForm.patchValue({ target, id: '', count: 1 });
  }

  report(): void {
    if (this.reportForm.invalid) return;
    const v = this.reportForm.getRawValue();
    const remark = v.problem === REMARK;
    const now = new Date();
    this.busy.set('report');
    this.api
      .createHealthRecord({
        [v.target]: v.id,
        // Un problème de santé attend le vétérinaire ; une remarque est enregistrée tout de suite.
        record_type: remark ? 'OBSERVATION' : 'DISEASE',
        recorded_at: new Date(now.getTime() - now.getTimezoneOffset() * 60000)
          .toISOString()
          .slice(0, 10),
        symptoms: remark
          ? ''
          : v.target === 'batch'
            ? `${v.problem} (${v.count} sujet${v.count > 1 ? 's' : ''})`
            : v.problem,
        observations: v.note || v.problem,
      })
      .subscribe({
        next: () => {
          this.reportForm.reset();
          this.sent(remark ? 'Remarque enregistrée.' : 'Signalement envoyé au vétérinaire.');
        },
        error: (e) => this.failed(e, 'Signalement impossible. Réessayez.'),
      });
  }

  sendNeed(): void {
    if (this.needForm.invalid) return;
    const v = this.needForm.getRawValue();
    this.busy.set('need');
    this.api
      .createPurchaseRequest({
        category: this.needKinds.find((k) => k.label === v.kind)?.category || 'OTHER',
        notes: `${v.kind} × ${v.quantity}${v.notes ? ' — ' + v.notes : ''}`,
        items: [
          { description: v.kind, quantity: String(v.quantity), unit: 'unité', unit_price_xof: '0' },
        ],
      })
      .pipe(switchMap((pr) => this.api.submitPurchaseRequest(pr.id)))
      .subscribe({
        next: () => {
          this.needForm.reset();
          this.sent('Demande envoyée au gérant.');
        },
        error: (e) => this.failed(e, 'Demande impossible. Réessayez.'),
      });
  }

  private sent(text: string): void {
    this.busy.set('');
    this.form.set('');
    this.toast.ok(text);
    this.reload();
  }

  private failed(e: { error?: { detail?: string } }, fallback: string): void {
    this.busy.set('');
    this.toast.error(e?.error?.detail || fallback);
  }
}
