import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { AnimalBatch, BatchEvent } from '../../core/models';
import { speciesOptionLabel } from '../../core/species-glossary';
import { ToastService } from '../../core/toast.service';
import {
  DrawerComponent,
  IconComponent,
  LabelPipe,
  ListToolsComponent,
  PagerComponent,
  TonePipe,
} from '../../shared';

const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

@Component({
  selector: 'app-batches',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    DrawerComponent,
    IconComponent,
    LabelPipe,
    TonePipe,
    ListToolsComponent,
    PagerComponent,
  ],
  templateUrl: './batches.component.html',
})
export class BatchesComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly toast = inject(ToastService);

  readonly canManage = computed(() => this.auth.hasPermission('batches.manage'));

  readonly batches = new ListStore<AnimalBatch>((q) => this.api.list('batches', { ...q, without_poultry: 1 }));
  readonly species = signal<Array<{ id: string; code?: string; name: string }>>([]);
  readonly adding = signal(false);
  readonly busy = signal(false);
  readonly selected = signal<AnimalBatch | null>(null);
  readonly events = signal<BatchEvent[]>([]);
  readonly eventsLoading = signal(false);
  readonly speciesLabel = speciesOptionLabel;

  readonly eventTypes = [
    { code: 'ENTRY', label: 'Entrée' },
    { code: 'EXIT', label: 'Sortie' },
    { code: 'BIRTH', label: 'Naissance' },
    { code: 'DEATH', label: 'Mort' },
    { code: 'SALE', label: 'Vente' },
    { code: 'ADJUSTMENT', label: 'Correction (+/-)' },
  ];
  readonly columns: CsvColumn<AnimalBatch>[] = [
    { title: 'Code', value: (b) => b.code },
    { title: 'Nom', value: (b) => b.name },
    { title: 'Espèce', value: (b) => b.species_name },
    { title: 'Enclos', value: (b) => b.enclosure_label },
    { title: 'Formé le', value: (b) => b.formed_at },
    { title: 'Effectif actuel', value: (b) => b.current_count },
    { title: 'Effectif initial', value: (b) => b.initial_count },
    { title: 'Statut', value: (b) => (b.status === 'ACTIVE' ? 'Actif' : 'Clos') },
  ];

  readonly form = this.fb.nonNullable.group({
    code: ['', Validators.required],
    name: ['', Validators.required],
    species: ['', Validators.required],
    formed_at: [today(), Validators.required],
    initial_count: [0, [Validators.required, Validators.min(0)]],
    enclosure_label: [''],
    origin: [''],
  });

  readonly eventForm = this.fb.nonNullable.group({
    event_type: ['DEATH'],
    quantity: [1, Validators.required],
    event_date: [today(), Validators.required],
    reason: [''],
  });

  ngOnInit(): void {
    this.batches.setFilter('status', 'ACTIVE');
    this.api.listSpecies().subscribe({ next: (list) => this.species.set(list.filter((s) => s.code !== 'POULTRY')) });
  }

  open(batch: AnimalBatch): void {
    this.selected.set(batch);
    this.events.set([]);
    this.loadEvents(batch.id);
  }

  create(): void {
    if (this.form.invalid) return;
    this.busy.set(true);
    this.api.createBatch(this.form.getRawValue()).subscribe({
      next: (b) => {
        this.busy.set(false);
        this.toast.ok(`Lot ${b.code} créé (${b.current_count} têtes).`);
        this.form.reset({ formed_at: today() });
        this.adding.set(false);
        this.batches.reload();
      },
      error: (e) => {
        this.busy.set(false);
        this.toast.error(
          e?.error?.code?.[0] || e?.error?.detail || 'Création du lot impossible. Vérifiez le code.'
        );
      },
    });
  }

  addEvent(batch: AnimalBatch): void {
    if (this.eventForm.invalid) return;
    this.busy.set(true);
    this.api.createBatchEvent({ batch: batch.id, ...this.eventForm.getRawValue() }).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.ok('Effectif mis à jour.');
        this.eventForm.patchValue({ quantity: 1, reason: '' });
        this.batches.reload();
        this.loadEvents(batch.id);
        this.api.list<AnimalBatch>('batches', { search: batch.code }).subscribe((res) => {
          const fresh = res.results.find((b) => b.id === batch.id);
          if (fresh && this.selected()?.id === batch.id) this.selected.set(fresh);
        });
      },
      error: (e) => {
        this.busy.set(false);
        this.toast.error(e?.error?.detail || 'Mouvement refusé.');
      },
    });
  }

  close(batch: AnimalBatch): void {
    if (!confirm(`Clôturer le lot ${batch.code} ? Il ne recevra plus de mouvements.`)) return;
    this.busy.set(true);
    this.api.closeBatch(batch.id, 'Clôture depuis l’interface web').subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.ok(`Lot ${batch.code} clos.`);
        this.selected.set(null);
        this.batches.reload();
      },
      error: (e) => {
        this.busy.set(false);
        this.toast.error(e?.error?.detail || 'Clôture refusée.');
      },
    });
  }

  eventLabel(type: string): string {
    return this.eventTypes.find((t) => t.code === type)?.label || type;
  }

  private loadEvents(batchId: string): void {
    this.eventsLoading.set(true);
    this.api.listBatchEvents(batchId).subscribe({
      next: (res) => {
        if (this.selected()?.id !== batchId) return;
        this.events.set(res.results);
        this.eventsLoading.set(false);
      },
      error: () => {
        this.eventsLoading.set(false);
        this.toast.error('L’historique du lot n’a pas pu être chargé.');
      },
    });
  }
}
