import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  Animal,
  AnimalBatch,
  EggTodaySummary,
  Employee,
  FarmTask,
  HealthReminder,
  PurchaseRequest,
} from '../../../core/models';
import { speciesOptionLabel } from '../../../core/species-glossary';
import {
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';

@Component({
  selector: 'app-livestock-space',
  standalone: true,
  imports: [
    LabelPipe,
    NgIf,
    NgFor,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    KpiComponent,
    LoadingStateComponent,
    IconComponent,
  ],
  templateUrl: './livestock-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './livestock-space.component.scss'],
})
export class LivestockSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly animals = signal<Animal[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly tasks = signal<FarmTask[]>([]);
  readonly employees = signal<Employee[]>([]);
  readonly reminders = signal<HealthReminder[]>([]);
  readonly myRequests = signal<PurchaseRequest[]>([]);
  readonly total = signal(0);
  readonly sick = signal(0);
  readonly reminderCount = signal(0);
  readonly eggsToday = signal(0);
  readonly layRateToday = signal<number | null>(null);
  readonly species = signal<Array<{ id: string; code?: string; name: string }>>([]);

  readonly speciesLabel = speciesOptionLabel;
  readonly opsOpen = signal(false);
  readonly form = signal<'' | 'weight' | 'event' | 'task' | 'purchase' | 'animal'>('');
  readonly allAnimals = signal<Animal[]>([]);
  readonly firstName = computed(
    () => this.auth.user()?.first_name || this.auth.user()?.username || ''
  );
  readonly overdueTasks = computed(
    () => this.tasks().filter((t) => this.isOverdue(t)).length
  );
  readonly batchHeads = computed(() =>
    this.batches().reduce((n, b) => n + (b.current_count || 0), 0)
  );

  openForm(f: 'weight' | 'event' | 'task' | 'purchase' | 'animal'): void {
    this.opsOpen.set(false);
    this.form.set(this.form() === f ? '' : f);
  }

  isOverdue(t: FarmTask): boolean {
    return !!t.due_at && new Date(t.due_at).getTime() < Date.now();
  }

  /** Pertes cumulées du lot (initial − actuel) en %. */
  batchLoss(b: AnimalBatch): number {
    if (!b.initial_count) return 0;
    return Math.max(0, ((b.initial_count - b.current_count) / b.initial_count) * 100);
  }

  batchTone(b: AnimalBatch): { tone: string; label: string } {
    const loss = this.batchLoss(b);
    if (loss >= 10) return { tone: 'red', label: 'Pertes' };
    if (loss >= 5) return { tone: 'amber', label: 'Surveiller' };
    return { tone: 'green', label: 'OK' };
  }

  readonly taskForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    assigned_employee: [''],
    priority: ['MEDIUM'],
    description: [''],
  });

  readonly purchaseForm = this.fb.nonNullable.group({
    description: ['', Validators.required],
    quantity: ['1', Validators.required],
    notes: [''],
  });

  readonly weightForm = this.fb.nonNullable.group({
    animal: ['', Validators.required],
    weight_kg: ['', Validators.required],
  });

  readonly batchEventForm = this.fb.nonNullable.group({
    batch: ['', Validators.required],
    event_type: ['DEATH', Validators.required],
    quantity: ['1', Validators.required],
    reason: [''],
  });

  readonly animalForm = this.fb.nonNullable.group({
    species: ['', Validators.required],
    internal_id: ['', Validators.required],
    name: [''],
    sex: ['UNKNOWN'],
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
    this.loading.set(true);
    forkJoin({
      animals: this.api
        .listAnimals()
        .pipe(catchError(() => of({ count: 0, results: [] as Animal[] }))),
      batches: this.api
        .listBatches()
        .pipe(catchError(() => of({ results: [] as AnimalBatch[] }))),
      tasks: this.api
        .listTasks('TODO')
        .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
      reminders: this.api
        .listHealthReminders()
        .pipe(catchError(() => of({ count: 0, results: [] as HealthReminder[] }))),
      requests: this.api
        .listPurchaseRequests()
        .pipe(catchError(() => of({ results: [] as PurchaseRequest[] }))),
      report: this.api.reportsDashboard().pipe(catchError(() => of(null))),
      employees: this.api
        .listEmployees()
        .pipe(catchError(() => of({ results: [] as Employee[] }))),
      species: this.api.listSpecies().pipe(catchError(() => of([]))),
      eggs: this.api
        .eggTodaySummary()
        .pipe(catchError(() => of(null as EggTodaySummary | null))),
    }).subscribe({
      next: (res) => {
        const list = res.animals.results || [];
        this.animals.set(list.slice(0, 8));
        this.allAnimals.set(list);
        this.total.set(res.animals.count ?? list.length);
        this.batches.set(
          (res.batches.results || [])
            .filter((b) => b.status !== 'CLOSED')
        );
        this.tasks.set(res.tasks.results || []);
        const rem = res.reminders.results || [];
        this.reminders.set(rem.slice(0, 6));
        this.reminderCount.set(res.reminders.count ?? rem.length);
        this.myRequests.set(
          (res.requests.results || [])
            .filter((r) => ['PENDING_APPROVAL', 'APPROVED', 'DRAFT'].includes(r.status))
            .slice(0, 5)
        );
        this.employees.set(
          (res.employees.results || []).filter((e) => e.status === 'ACTIVE')
        );
        this.species.set(res.species || []);

        const dashboard = res.report as {
          livestock?: {
            total_animals?: number;
            by_status?: Array<{ status: string; count: number }>;
          };
        } | null;
        if (dashboard?.livestock?.total_animals != null) {
          this.total.set(dashboard.livestock.total_animals);
        }

        if (res.eggs) {
          this.eggsToday.set(res.eggs.eggs_net ?? 0);
          this.layRateToday.set(
            res.eggs.lay_rate_percent_avg != null
              ? res.eggs.lay_rate_percent_avg
              : null
          );
        } else {
          this.eggsToday.set(0);
          this.layRateToday.set(null);
        }

        const byStatus = dashboard?.livestock?.by_status;
        if (byStatus?.length) {
          this.sick.set(
            byStatus
              .filter((s) => ['SICK', 'QUARANTINE'].includes(s.status))
              .reduce((n, s) => n + s.count, 0)
          );
        } else {
          this.sick.set(
            list.filter((a) => ['SICK', 'QUARANTINE'].includes(a.status)).length
          );
        }

        this.loading.set(false);
      },
      error: () => {
        this.error.set('Chargement impossible.');
        this.loading.set(false);
      },
    });
  }

  assignTask(): void {
    if (this.taskForm.invalid) return;
    const v = this.taskForm.getRawValue();
    this.api
      .createTask({
        title: v.title,
        description: v.description,
        priority: v.priority,
        assigned_employee: v.assigned_employee || null,
        status: 'TODO',
      })
      .subscribe({
        next: () => {
          this.msg.set('Tâche affectée.');
          this.form.set('');
          this.taskForm.patchValue({ title: '', description: '' });
          this.reload();
        },
        error: (err: any) =>
          this.msg.set(err?.error?.detail || 'Affectation impossible.'),
      });
  }

  requestPurchase(): void {
    if (this.purchaseForm.invalid) return;
    const v = this.purchaseForm.getRawValue();
    this.api
      .createPurchaseRequest({
        category: 'FEED',
        notes: v.notes || `Demande élevage: ${v.description}`,
        items: [
          {
            description: v.description,
            quantity: v.quantity,
            unit: 'u',
            unit_price_xof: '0',
          },
        ],
      })
      .subscribe({
        next: (pr) => {
          this.api.submitPurchaseRequest(pr.id).subscribe({
            next: () => {
              this.msg.set('Demande d’achat soumise au gérant.');
          this.form.set('');
              this.purchaseForm.reset({
                description: '',
                quantity: '1',
                notes: '',
              });
            },
            error: () =>
              this.msg.set('Demande créée mais soumission impossible.'),
          });
        },
        error: (err: any) =>
          this.msg.set(err?.error?.detail || 'Demande impossible.'),
      });
  }

  addWeight(): void {
    if (this.weightForm.invalid) return;
    const v = this.weightForm.getRawValue();
    this.api
      .createWeight({
        animal: v.animal,
        weight_kg: v.weight_kg,
        recorded_at: new Date().toISOString().slice(0, 10),
      })
      .subscribe({
        next: () => {
          this.msg.set('Pesée enregistrée.');
          this.form.set('');
          this.weightForm.patchValue({ weight_kg: '' });
        },
        error: (err: any) =>
          this.msg.set(err?.error?.detail || 'Pesée impossible.'),
      });
  }

  addBatchEvent(): void {
    if (this.batchEventForm.invalid) return;
    const v = this.batchEventForm.getRawValue();
    this.api
      .createBatchEvent({
        batch: v.batch,
        event_type: v.event_type,
        quantity: Number(v.quantity),
        event_date: new Date().toISOString().slice(0, 10),
        reason: v.reason || '',
      })
      .subscribe({
        next: () => {
          this.msg.set('Événement de lot enregistré.');
          this.form.set('');
          this.batchEventForm.patchValue({ quantity: '1', reason: '' });
          this.reload();
        },
        error: (err: any) =>
          this.msg.set(err?.error?.detail || 'Événement impossible.'),
      });
  }

  createAnimal(): void {
    if (this.animalForm.invalid) return;
    const v = this.animalForm.getRawValue();
    this.api
      .createAnimal({
        species: v.species,
        internal_id: v.internal_id,
        name: v.name || '',
        sex: v.sex,
        status: 'ACTIVE',
      })
      .subscribe({
        next: (a) => {
          this.msg.set(`Animal ${a.internal_id} créé.`);
          this.form.set('');
          this.animalForm.patchValue({ internal_id: '', name: '' });
          this.reload();
        },
        error: (err: any) =>
          this.msg.set(err?.error?.detail || 'Création animal impossible.'),
      });
  }
}