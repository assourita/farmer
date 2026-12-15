import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import { Animal, Employee, FarmTask, HealthRecord } from '../../../core/models';
import {
  EmptyStateComponent,
  LoadingStateComponent,
  PageHeaderComponent,
  StatCardComponent,
} from '../../../shared';

/** Ouvrier : ses tâches + observation + besoin matériel. */
@Component({
  selector: 'app-employee-space',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    RouterLink,
    ReactiveFormsModule,
    PageHeaderComponent,
    StatCardComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './employee-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './employee-space.component.scss'],
})
export class EmployeeSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly myEmployeeId = signal<string | null>(null);
  readonly todo = signal<FarmTask[]>([]);
  readonly progress = signal<FarmTask[]>([]);
  readonly overdue = signal<FarmTask[]>([]);
  readonly animals = signal<Animal[]>([]);
  readonly myReports = signal<HealthRecord[]>([]);

  readonly obsForm = this.fb.nonNullable.group({
    animal: ['', Validators.required],
    observations: ['', Validators.required],
  });
  readonly needForm = this.fb.nonNullable.group({
    notes: ['', Validators.required],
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
    const userId = this.auth.user()?.id;
    this.api
      .listEmployees()
      .pipe(
        catchError(() => of({ results: [] as Employee[] })),
        switchMap((empRes) => {
          const me =
            (empRes.results || []).find((e) => e.user === userId) || null;
          this.myEmployeeId.set(me?.id ?? null);
          const eid = me?.id || '';
          return forkJoin({
            todo: this.api
              .listTasks('TODO', eid)
              .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
            progress: this.api
              .listTasks('IN_PROGRESS', eid)
              .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
            overdue: this.api
              .listTasks('OVERDUE', eid)
              .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
            animals: this.api
              .listAnimals()
              .pipe(catchError(() => of({ results: [] as Animal[] }))),
            health: this.api
              .listHealthRecords()
              .pipe(catchError(() => of({ results: [] as HealthRecord[] }))),
          });
        })
      )
      .subscribe({
        next: (res) => {
          const mine = (t: FarmTask) =>
            !this.myEmployeeId() || t.assigned_employee === this.myEmployeeId();
          this.todo.set((res.todo.results || []).filter(mine));
          this.progress.set((res.progress.results || []).filter(mine));
          this.overdue.set((res.overdue.results || []).filter(mine));
          this.animals.set(res.animals.results || []);
          this.myReports.set(
            (res.health.results || [])
              .filter((h) => h.record_type === 'OBSERVATION')
              .slice(0, 6)
          );
          this.loading.set(false);
        },
        error: () => {
          this.error.set('Chargement impossible.');
          this.loading.set(false);
        },
      });
  }

  start(task: FarmTask): void {
    this.api.updateTaskStatus(task.id, 'IN_PROGRESS').subscribe({
      next: () => {
        this.msg.set(`Tâche démarrée : ${task.title}`);
        this.reload();
      },
      error: () => this.msg.set('Action impossible.'),
    });
  }

  complete(task: FarmTask): void {
    this.api.updateTaskStatus(task.id, 'COMPLETED').subscribe({
      next: () => {
        this.msg.set(`Tâche terminée : ${task.title}`);
        this.reload();
      },
      error: () => this.msg.set('Action impossible.'),
    });
  }

  reportObservation(): void {
    if (this.obsForm.invalid) return;
    const v = this.obsForm.getRawValue();
    this.api
      .createHealthRecord({
        animal: v.animal,
        record_type: 'OBSERVATION',
        recorded_at: new Date().toISOString().slice(0, 10),
        observations: v.observations,
      })
      .subscribe({
        next: () => {
          this.msg.set('Observation envoyée (en attente de validation).');
          this.obsForm.patchValue({ observations: '' });
          this.reload();
        },
        error: (e) => this.msg.set(e?.error?.detail || 'Échec du signalement.'),
      });
  }

  requestMaterial(): void {
    if (this.needForm.invalid) return;
    const notes = this.needForm.getRawValue().notes;
    this.api
      .createPurchaseRequest({
        category: 'OTHER',
        notes: `[Ouvrier] ${notes}`,
        items: [
          {
            description: notes.slice(0, 120),
            quantity: '1',
            unit: 'u',
            unit_price_xof: '0',
          },
        ],
      })
      .subscribe({
        next: (pr) => {
          this.api.submitPurchaseRequest(pr.id).subscribe({
            next: () => {
              this.msg.set('Besoin transmis (en attente du gérant).');
              this.needForm.reset({ notes: '' });
            },
            error: () => this.msg.set('Demande créée mais non soumise.'),
          });
        },
        error: (e) => this.msg.set(e?.error?.detail || 'Demande impossible.'),
      });
  }

  validationLabel(status?: string): string {
    if (status === 'VALIDATED') return 'Validé';
    if (status === 'REJECTED') return 'Rejeté';
    return 'En attente';
  }
}
