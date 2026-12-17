import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { AnimalBatch, BatchEvent } from '../../core/models';
import { speciesOptionLabel } from '../../core/species-glossary';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-batches',
  standalone: true,
  imports: [LabelPipe, TonePipe, NgFor, NgIf, ReactiveFormsModule],
  templateUrl: './batches.component.html',
  styleUrl: './batches.component.scss',
})
export class BatchesComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly canManage = computed(() => this.auth.hasPermission('batches.manage'));

  readonly batches = signal<AnimalBatch[]>([]);
  readonly events = signal<BatchEvent[]>([]);
  readonly species = signal<Array<{ id: string; code?: string; name: string }>>([]);
  readonly selectedId = signal('');
  readonly error = signal('');
  readonly message = signal('');
  readonly speciesLabel = speciesOptionLabel;

  readonly form = this.fb.nonNullable.group({
    code: ['', Validators.required],
    name: ['', Validators.required],
    species: ['', Validators.required],
    formed_at: [new Date().toISOString().slice(0, 10), Validators.required],
    initial_count: ['0', Validators.required],
    enclosure_label: [''],
    origin: [''],
  });

  readonly eventForm = this.fb.nonNullable.group({
    batch: ['', Validators.required],
    event_type: ['ENTRY'],
    quantity: ['1', Validators.required],
    event_date: [new Date().toISOString().slice(0, 10), Validators.required],
    reason: [''],
  });

  ngOnInit(): void {
    this.reload();
    this.api.listSpecies().subscribe({
      next: (list) => {
        if (!list.length) {
          this.api.seedSpecies().subscribe({
            next: () =>
              this.api.listSpecies().subscribe((s) => this.species.set(s)),
          });
        } else {
          this.species.set(list);
        }
      },
    });
  }

  reload(): void {
    this.api.listBatches().subscribe({
      next: (res) => this.batches.set(res.results),
      error: () => this.error.set('Chargement lots impossible.'),
    });
    this.loadEvents();
  }

  loadEvents(): void {
    this.api.listBatchEvents(this.selectedId()).subscribe({
      next: (res) => this.events.set(res.results),
      error: () => this.error.set('Chargement événements impossible.'),
    });
  }

  selectBatch(batch: AnimalBatch): void {
    this.selectedId.set(batch.id);
    this.eventForm.patchValue({ batch: batch.id });
    this.loadEvents();
  }

  clearSelection(): void {
    this.selectedId.set('');
    this.loadEvents();
  }

  create(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.api
      .createBatch({
        ...v,
        initial_count: Number(v.initial_count),
      })
      .subscribe({
        next: (b) => {
          this.message.set(`Lot ${b.code} créé (effectif ${b.current_count}).`);
          this.form.patchValue({ code: '', name: '', enclosure_label: '', origin: '' });
          this.reload();
        },
        error: () => this.error.set('Création lot impossible.'),
      });
  }

  addEvent(): void {
    if (this.eventForm.invalid) return;
    const v = this.eventForm.getRawValue();
    this.api
      .createBatchEvent({
        batch: v.batch,
        event_type: v.event_type,
        quantity: Number(v.quantity),
        event_date: v.event_date,
        reason: v.reason,
      })
      .subscribe({
        next: () => {
          this.message.set('Événement enregistré — effectif mis à jour.');
          this.eventForm.patchValue({ quantity: '1', reason: '' });
          this.reload();
        },
        error: (e) =>
          this.error.set(e?.error?.detail || 'Événement refusé.'),
      });
  }

  close(batch: AnimalBatch): void {
    if (!confirm(`Clôturer le lot ${batch.code} ?`)) return;
    this.api.closeBatch(batch.id, 'Clôture depuis l’interface web').subscribe({
      next: () => {
        this.message.set(`Lot ${batch.code} clos.`);
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Clôture refusée.'),
    });
  }

  eventLabel(type: string): string {
    const map: Record<string, string> = {
      ENTRY: 'Entrée',
      EXIT: 'Sortie',
      BIRTH: 'Naissance',
      DEATH: 'Décès',
      SALE: 'Vente',
      ADJUSTMENT: 'Ajustement',
    };
    return map[type] || type;
  }

  canEvent(batch: AnimalBatch): boolean {
    return batch.status === 'ACTIVE';
  }
}
