import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  Animal,
  AnimalBatch,
  AnimalMovement,
  Paginated,
  TraceCertificate,
  TraceDossier,
  TraceLookupResult,
  WeightRecord,
} from '../../core/models';
import {
  DrawerComponent,
  EmptyStateComponent,
  IconComponent,
  LoadingStateComponent,
} from '../../shared';
import { LabelPipe } from '../../shared/label.pipe';

type Tab = 'mouvements' | 'pesees' | 'tracabilite';
const TABS: Tab[] = ['mouvements', 'pesees', 'tracabilite'];
const today = () => new Date().toLocaleDateString('sv');
const emptyPage = <T>() => of({ count: 0, next: null, previous: null, results: [] as T[] } as Paginated<T>);

/**
 * Élevage : mouvements d'animaux, pesées et traçabilité
 * (maquettes ELV-W07 « Mouvements » et ELV-W05 « Pesées »).
 */
@Component({
  selector: 'app-traceability',
  standalone: true,
  imports: [
    LabelPipe,
    NgFor,
    NgIf,
    DatePipe,
    DecimalPipe,
    FormsModule,
    ReactiveFormsModule,
    RouterLink,
    DrawerComponent,
    IconComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './traceability.component.html',
  styleUrl: './traceability.component.scss',
})
export class TraceabilityComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly tab = signal<Tab>('mouvements');
  readonly canRecord = computed(() =>
    this.auth.hasAnyPermission('animals.update', 'batches.manage')
  );
  readonly panel = signal<'' | 'movement' | 'weight'>('');
  readonly listLoading = signal(false);
  readonly busy = signal(false);
  readonly animals = signal<Animal[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly movements = signal<AnimalMovement[]>([]);
  readonly weights = signal<WeightRecord[]>([]);
  readonly mvSearch = signal('');
  readonly mvType = signal('');
  readonly mvPeriod = signal<'' | '30' | '90'>('30');
  readonly chartAnimal = signal('');

  readonly titles: Record<Tab, { crumb: string; title: string; sub: string }> = {
    mouvements: { crumb: 'Élevage / Mouvements', title: 'Mouvements d’animaux', sub: 'Historique complet des déplacements.' },
    pesees: { crumb: 'Élevage / Pesées', title: 'Pesées', sub: 'Poids des animaux et évolution entre deux pesées.' },
    tracabilite: { crumb: 'Élevage / Traçabilité', title: 'Traçabilité', sub: 'Origine, parcours et ventes : certificats PDF pour clients et contrôles.' },
  };

  readonly movementTypes = [
    { code: 'ENCLOSURE_TRANSFER', label: 'Transfert enclos' },
    { code: 'BUILDING_TRANSFER', label: 'Transfert bâtiment' },
    { code: 'TRANSHUMANCE_OUT', label: 'Départ en transhumance' },
    { code: 'TRANSHUMANCE_IN', label: 'Retour de transhumance' },
    { code: 'FARM_ENTRY', label: 'Entrée' },
    { code: 'FARM_EXIT', label: 'Sortie' },
    { code: 'SALE', label: 'Vente' },
    { code: 'DEATH', label: 'Décès' },
    { code: 'OTHER', label: 'Autre' },
  ];

  private readonly animalById = computed(() => new Map(this.animals().map((a) => [a.id, a])));
  private readonly batchById = computed(() => new Map(this.batches().map((b) => [b.id, b])));

  readonly visibleMovements = computed(() => {
    const q = this.mvSearch().trim().toLowerCase();
    const days = Number(this.mvPeriod());
    const since = days ? new Date(Date.now() - days * 86400000).toLocaleDateString('sv') : '';
    return this.movements()
      .filter((m) => {
        if (this.mvType() && m.movement_type !== this.mvType()) return false;
        if (since && m.moved_at.slice(0, 10) < since) return false;
        if (!q) return true;
        return [this.subject(m), m.origin, m.destination, m.reason, m.comment]
          .some((v) => (v || '').toLowerCase().includes(q));
      })
      .sort((a, b) => b.moved_at.localeCompare(a.moved_at));
  });

  /** Pesées triées (plus récentes d'abord) avec l'écart à la pesée précédente du même animal. */
  readonly weightRows = computed(() => {
    const asc = [...this.weights()].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at));
    const last = new Map<string, number>();
    const rows = asc.map((w) => {
      const kg = Number(w.weight_kg);
      const prev = last.get(w.animal);
      last.set(w.animal, kg);
      return { ...w, kg, delta: prev == null ? null : Math.round((kg - prev) * 100) / 100 };
    });
    return rows.reverse();
  });

  /** Animaux ayant au moins deux pesées, pour la courbe de croissance. */
  readonly weighedAnimals = computed(() => {
    const counts = new Map<string, number>();
    for (const w of this.weights()) counts.set(w.animal, (counts.get(w.animal) || 0) + 1);
    return [...counts.entries()]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1])
      .map(([id]) => ({ id, label: this.animalLabel(id) }));
  });

  readonly chartId = computed(() => this.chartAnimal() || this.weighedAnimals()[0]?.id || '');
  readonly chart = computed(() => {
    const id = this.chartId();
    const pts = this.weights()
      .filter((w) => w.animal === id)
      .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
      .slice(-8)
      .map((w) => ({ label: w.recorded_at.slice(8, 10) + '/' + w.recorded_at.slice(5, 7), kg: Number(w.weight_kg) }));
    const max = Math.max(1, ...pts.map((p) => p.kg));
    return pts.map((p, i) => ({ ...p, pct: Math.round((p.kg / max) * 100), last: i === pts.length - 1 }));
  });

  /** Dernier poids connu par animal (au plus 6). */
  readonly latestByAnimal = computed(() => {
    const seen = new Set<string>();
    const out: Array<{ label: string; kg: number; delta: number | null; date: string }> = [];
    for (const r of this.weightRows()) {
      if (seen.has(r.animal)) continue;
      seen.add(r.animal);
      out.push({ label: this.animalLabel(r.animal), kg: r.kg, delta: r.delta, date: r.recorded_at });
      if (out.length >= 6) break;
    }
    return out;
  });

  readonly movementForm = this.fb.nonNullable.group({
    subject: ['animal' as 'animal' | 'batch'],
    animal: [''],
    batch: [''],
    quantity: [''],
    movement_type: ['ENCLOSURE_TRANSFER', Validators.required],
    origin: [''],
    destination: [''],
    moved_at: [today(), Validators.required],
    reason: [''],
  });

  readonly weightForm = this.fb.nonNullable.group({
    animal: ['', Validators.required],
    weight_kg: ['', Validators.required],
    recorded_at: [today(), Validators.required],
    notes: [''],
  });

  readonly canIssue = computed(() =>
    this.auth.hasAnyPermission('sales.manage', 'animals.update')
  );

  readonly query = signal('');
  readonly lookup = signal<TraceLookupResult | null>(null);
  readonly dossier = signal<TraceDossier | null>(null);
  readonly certificates = signal<TraceCertificate[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly notes = signal('');

  ngOnInit(): void {
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((q) => {
      const t = q.get('tab') as Tab | null;
      this.tab.set(t && TABS.includes(t) ? t : 'mouvements');
      if (this.tab() === 'tracabilite' && !this.lookup()) this.search('');
    });
    this.loadLists();
  }

  setTab(t: Tab): void {
    void this.router.navigate([], { queryParams: { tab: t }, replaceUrl: true });
  }

  loadLists(): void {
    this.listLoading.set(true);
    forkJoin({
      animals: this.api.listAnimals().pipe(catchError(() => emptyPage<Animal>())),
      batches: this.api.listBatches().pipe(catchError(() => emptyPage<AnimalBatch>())),
      movements: this.api
        .list<AnimalMovement>('movements', { page_size: 500 })
        .pipe(catchError(() => emptyPage<AnimalMovement>())),
      weights: this.api
        .list<WeightRecord>('animals/weights', { page_size: 500 })
        .pipe(catchError(() => emptyPage<WeightRecord>())),
    }).subscribe((res) => {
      this.animals.set(res.animals.results || []);
      this.batches.set(res.batches.results || []);
      this.movements.set(res.movements.results || []);
      this.weights.set(res.weights.results || []);
      this.listLoading.set(false);
    });
  }

  animalLabel(id: string | null): string {
    if (!id) return '—';
    const a = this.animalById().get(id);
    if (!a) return 'Animal';
    return [a.species_name, a.internal_id, a.name].filter(Boolean).join(' ');
  }

  subject(m: AnimalMovement): string {
    if (m.animal) {
      const a = this.animalById().get(m.animal);
      return a ? a.internal_id : 'Animal';
    }
    if (m.batch) {
      const b = this.batchById().get(m.batch);
      const qty = Number(m.quantity) ? ' · ' + Number(m.quantity) : '';
      return `Lot ${b?.code || ''}${qty}`.trim();
    }
    return '—';
  }

  typeLabel(code: string): string {
    return this.movementTypes.find((t) => t.code === code)?.label || code;
  }

  open(panel: 'movement' | 'weight'): void {
    this.message.set('');
    this.error.set('');
    this.panel.set(panel);
  }

  addMovement(): void {
    const v = this.movementForm.getRawValue();
    const target = v.subject === 'animal' ? v.animal : v.batch;
    if (!target || this.movementForm.invalid || this.busy()) {
      this.error.set('Choisissez un animal ou un lot.');
      return;
    }
    this.busy.set(true);
    this.api
      .createMovement({
        animal: v.subject === 'animal' ? v.animal : null,
        batch: v.subject === 'batch' ? v.batch : null,
        quantity: v.subject === 'batch' && v.quantity ? v.quantity : undefined,
        movement_type: v.movement_type,
        origin: v.origin,
        destination: v.destination,
        moved_at: v.moved_at,
        reason: v.reason,
      })
      .subscribe({
        next: (m) => {
          this.busy.set(false);
          this.movements.update((list) => [m, ...list]);
          this.message.set('Mouvement enregistré.');
          this.panel.set('');
          this.movementForm.patchValue({ origin: '', destination: '', reason: '', quantity: '' });
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.detail || 'Enregistrement du mouvement impossible.');
        },
      });
  }

  addWeight(): void {
    if (this.weightForm.invalid || this.busy()) return;
    const v = this.weightForm.getRawValue();
    this.busy.set(true);
    this.api
      .createWeight({
        animal: v.animal,
        weight_kg: String(v.weight_kg).replace(',', '.'),
        recorded_at: v.recorded_at,
        notes: v.notes,
      })
      .subscribe({
        next: (w) => {
          this.busy.set(false);
          this.weights.update((list) => [w, ...list]);
          this.message.set('Pesée enregistrée.');
          this.panel.set('');
          this.weightForm.patchValue({ weight_kg: '', notes: '' });
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(err?.error?.detail || 'Enregistrement de la pesée impossible.');
        },
      });
  }

  search(q?: string): void {
    const term = q !== undefined ? q : this.query();
    this.loading.set(true);
    this.api.traceLookup(term.trim()).subscribe({
      next: (res) => {
        this.lookup.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Recherche impossible.');
      },
    });
  }

  openAnimal(id: string): void {
    this.loadDossier({ animal: id });
  }

  openBatch(id: string): void {
    this.loadDossier({ batch: id });
  }

  loadDossier(params: { animal?: string; batch?: string }): void {
    this.loading.set(true);
    this.error.set('');
    this.api.traceDossier(params).subscribe({
      next: (d) => {
        this.dossier.set(d);
        this.loading.set(false);
        this.api.listTraceCertificates(params).subscribe({
          next: (res) => this.certificates.set(res.results || []),
          error: () => this.certificates.set([]),
        });
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Dossier de traçabilité introuvable.');
      },
    });
  }

  clearDossier(): void {
    this.dossier.set(null);
    this.certificates.set([]);
    this.notes.set('');
  }

  issue(): void {
    if (!this.canIssue()) return;
    const d = this.dossier();
    if (!d) return;
    const payload: Record<string, unknown> = {
      notes: this.notes(),
    };
    if (d.animal_id) payload['animal_id'] = d.animal_id;
    if (d.batch_id) payload['batch_id'] = d.batch_id;
    this.api.issueTraceCertificate(payload).subscribe({
      next: (cert) => {
        this.message.set(`Certificat ${cert.number} émis.`);
        this.error.set('');
        this.certificates.update((list) => [cert, ...list]);
        this.downloadPdf(cert.id, cert.number);
      },
      error: (err) => {
        this.error.set(err?.error?.detail || 'Émission impossible.');
      },
    });
  }

  downloadPdf(id: string, number?: string): void {
    this.api.downloadTraceCertificatePdf(id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tracabilite-${number || id}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Téléchargement PDF impossible.'),
    });
  }

  kindLabel(kind: string): string {
    const map: Record<string, string> = {
      ORIGIN: 'Origine',
      MOVEMENT: 'Mouvement',
      HEALTH: 'Santé',
      SALE: 'Vente',
      DELIVERY: 'Livraison',
      BATCH_EVENT: 'Lot',
    };
    return map[kind] || kind;
  }
}
