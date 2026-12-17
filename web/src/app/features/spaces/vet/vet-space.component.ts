import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  Animal,
  FarmTask,
  HealthRecord,
  HealthReminder,
} from '../../../core/models';
import {
  EmptyStateComponent,
  LoadingStateComponent,
  PageHeaderComponent,
  StatCardComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';

@Component({
  selector: 'app-vet-space',
  standalone: true,
  imports: [
    LabelPipe,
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
  templateUrl: './vet-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './vet-space.component.scss'],
})
export class VetSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly pending = signal<HealthRecord[]>([]);
  readonly reminders = signal<HealthReminder[]>([]);
  readonly recent = signal<HealthRecord[]>([]);
  readonly animals = signal<Animal[]>([]);
  readonly atRisk = signal<Animal[]>([]);
  readonly tasks = signal<FarmTask[]>([]);
  readonly busy = signal<string | null>(null);

  readonly form = this.fb.nonNullable.group({
    animal: ['', Validators.required],
    record_type: ['CONSULTATION', Validators.required],
    diagnosis: [''],
    medication: [''],
    symptoms: [''],
    observations: [''],
    next_action_at: [''],
  });

  readonly needForm = this.fb.nonNullable.group({
    description: ['', Validators.required],
    quantity: ['1', Validators.required],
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
      health: this.api
        .listHealthRecords()
        .pipe(catchError(() => of({ results: [] as HealthRecord[] }))),
      reminders: this.api
        .listHealthReminders()
        .pipe(catchError(() => of({ results: [] as HealthReminder[] }))),
      animals: this.api
        .listAnimals()
        .pipe(catchError(() => of({ results: [] as Animal[] }))),
      tasks: this.api
        .listTasks('TODO')
        .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
    }).subscribe({
      next: (res) => {
        const all = res.health.results || [];
        this.pending.set(
          all.filter((h) => h.validation_status === 'PENDING').slice(0, 10)
        );
        this.recent.set(all.slice(0, 8));
        this.reminders.set((res.reminders.results || []).slice(0, 8));
        const animals = res.animals.results || [];
        this.animals.set(animals);
        this.atRisk.set(
          animals
            .filter((a) => ['SICK', 'QUARANTINE'].includes(a.status))
            .slice(0, 8)
        );
        this.tasks.set((res.tasks.results || []).slice(0, 6));
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Chargement impossible.');
        this.loading.set(false);
      },
    });
  }

  validate(h: HealthRecord): void {
    this.busy.set(h.id);
    this.api.validateHealthRecord(h.id).subscribe({
      next: () => {
        this.msg.set('Signalement validé.');
        this.busy.set(null);
        this.reload();
      },
      error: (err) => {
        this.msg.set(err?.error?.detail || 'Validation impossible.');
        this.busy.set(null);
      },
    });
  }

  reject(h: HealthRecord): void {
    this.busy.set(h.id);
    this.api.rejectHealthRecord(h.id, 'Rejeté depuis l’espace vétérinaire').subscribe({
      next: () => {
        this.msg.set('Signalement rejeté.');
        this.busy.set(null);
        this.reload();
      },
      error: (err) => {
        this.msg.set(err?.error?.detail || 'Rejet impossible.');
        this.busy.set(null);
      },
    });
  }

  createAct(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.api
      .createHealthRecord({
        animal: v.animal,
        record_type: v.record_type,
        recorded_at: new Date().toISOString().slice(0, 10),
        diagnosis: v.diagnosis,
        medication: v.medication,
        symptoms: v.symptoms,
        observations: v.observations,
        next_action_at: v.next_action_at || null,
      })
      .subscribe({
        next: () => {
          this.msg.set('Acte sanitaire enregistré.');
          this.form.patchValue({
            diagnosis: '',
            medication: '',
            symptoms: '',
            observations: '',
            next_action_at: '',
          });
          this.reload();
        },
        error: () => this.msg.set('Enregistrement impossible.'),
      });
  }

  prefillFromAnimal(a: Animal): void {
    this.form.patchValue({
      animal: a.id,
      record_type: 'CONSULTATION',
      observations: `Suivi ${a.status}`,
    });
    this.msg.set(`Acte prérempli pour ${a.internal_id}.`);
  }

  prefillFromReminder(r: HealthReminder): void {
    if (r.animal) {
      this.form.patchValue({
        animal: r.animal,
        record_type: r.record_type || 'TREATMENT',
        diagnosis: r.diagnosis || '',
        medication: r.medication || '',
        next_action_at: '',
      });
      this.msg.set('Acte prérempli depuis le rappel.');
    }
  }

  completeTask(task: FarmTask): void {
    this.busy.set(task.id);
    this.api.updateTaskStatus(task.id, 'COMPLETED').subscribe({
      next: () => {
        this.msg.set(`Tâche terminée : ${task.title}`);
        this.busy.set(null);
        this.reload();
      },
      error: () => {
        this.msg.set('Action impossible.');
        this.busy.set(null);
      },
    });
  }

  requestMaterial(): void {
    if (this.needForm.invalid) return;
    const v = this.needForm.getRawValue();
    this.api
      .createPurchaseRequest({
        category: 'MEDICINE',
        notes: `[Vétérinaire] ${v.description}`,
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
              this.msg.set('Besoin matériel soumis au gérant.');
              this.needForm.reset({ description: '', quantity: '1' });
            },
            error: () => this.msg.set('Demande créée mais non soumise.'),
          });
        },
        error: (e) => this.msg.set(e?.error?.detail || 'Demande impossible.'),
      });
  }
}
