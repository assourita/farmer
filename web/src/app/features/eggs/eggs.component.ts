import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  AnimalBatch,
  EggCollection,
  EggKpi,
  EggTodaySummary,
  FacilityBuilding,
  FeedConsumption,
  InventoryItem,
} from '../../core/models';
import {
  EmptyStateComponent,
  LoadingStateComponent,
  PageHeaderComponent,
  StatCardComponent,
} from '../../shared';

const GRADES = ['S', 'M', 'L', 'XL', 'REJECT'] as const;

@Component({
  selector: 'app-eggs',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    PageHeaderComponent,
    StatCardComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './eggs.component.html',
  styleUrl: './eggs.component.scss',
})
export class EggsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly gradeKeys = GRADES;
  readonly canRecord = computed(() => this.auth.hasPermission('eggs.record'));
  readonly canFeed = computed(
    () =>
      this.auth.hasPermission('eggs.record') ||
      this.auth.hasPermission('inventory.issue') ||
      this.auth.hasPermission('batches.manage')
  );
  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  readonly collections = signal<EggCollection[]>([]);
  readonly poultryBatches = signal<AnimalBatch[]>([]);
  readonly buildings = signal<FacilityBuilding[]>([]);
  readonly feedItems = signal<InventoryItem[]>([]);
  readonly feedRows = signal<FeedConsumption[]>([]);
  readonly summary = signal<EggTodaySummary | null>(null);
  readonly kpi = signal<EggKpi | null>(null);
  readonly useGrades = signal(false);

  readonly form = this.fb.nonNullable.group({
    collected_at: [
      new Date().toISOString().slice(0, 10),
      Validators.required,
    ],
    batch: ['', Validators.required],
    building: [''],
    unit_mode: ['EGG' as 'EGG' | 'TRAY'],
    trays_count: [0],
    quantity: [0, [Validators.min(0)]],
    broken: [0, [Validators.min(0)]],
    grade_S: [0],
    grade_M: [0],
    grade_L: [0],
    grade_XL: [0],
    grade_REJECT: [0],
    notes: [''],
  });

  readonly feedForm = this.fb.nonNullable.group({
    consumed_at: [
      new Date().toISOString().slice(0, 10),
      Validators.required,
    ],
    batch: ['', Validators.required],
    item: ['', Validators.required],
    quantity: ['', Validators.required],
    notes: [''],
  });

  ngOnInit(): void {
    this.reload();
  }

  eggsPerTray(): number {
    return this.summary()?.eggs_per_tray || this.kpi()?.eggs_per_tray || 30;
  }

  hasGrades(c: EggCollection): boolean {
    const g = c.grades || {};
    return Object.keys(g).some((k) => Number(g[k]) > 0);
  }

  reload(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.listSpecies().subscribe({
      next: (species) => {
        const poultryIds = new Set(
          species.filter((s) => s.code === 'POULTRY').map((s) => s.id)
        );
        this.api.listBatches().subscribe({
          next: (res) => {
            this.poultryBatches.set(
              res.results.filter(
                (b) =>
                  b.status === 'ACTIVE' &&
                  (poultryIds.has(b.species) ||
                    (b.species_name || '')
                      .toLowerCase()
                      .includes('volaille'))
              )
            );
          },
          error: () => this.error.set('Impossible de charger les lots.'),
        });
      },
    });
    this.api.listBuildings('POULTRY_HOUSE').subscribe({
      next: (res) =>
        this.buildings.set(
          res.results.filter((b) => b.is_active !== false)
        ),
      error: () =>
        this.api.listBuildings().subscribe({
          next: (res) =>
            this.buildings.set(
              res.results.filter(
                (b) =>
                  b.building_type === 'POULTRY_HOUSE' && b.is_active !== false
              )
            ),
          error: () => this.buildings.set([]),
        }),
    });
    this.api.listInventory().subscribe({
      next: (res) =>
        this.feedItems.set(
          res.results.filter((i) => i.category === 'FEED' && i.is_active !== false)
        ),
      error: () => this.feedItems.set([]),
    });
    this.api.listEggCollections().subscribe({
      next: (res) => {
        this.collections.set(res.results);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger les collectes.');
        this.loading.set(false);
      },
    });
    this.api.listFeedConsumptions().subscribe({
      next: (res) => this.feedRows.set(res.results),
      error: () => this.feedRows.set([]),
    });
    this.api.eggTodaySummary().subscribe({
      next: (s) => this.summary.set(s),
      error: () => this.summary.set(null),
    });
    this.api.eggKpi().subscribe({
      next: (k) => this.kpi.set(k),
      error: () => this.kpi.set(null),
    });
  }

  private buildGrades(): Record<string, number> | undefined {
    if (!this.useGrades()) return undefined;
    const v = this.form.getRawValue();
    const grades: Record<string, number> = {};
    for (const g of GRADES) {
      const n = Number((v as any)[`grade_${g}`]) || 0;
      if (n > 0) grades[g] = n;
    }
    return grades;
  }

  submit(): void {
    if (!this.canRecord()) return;
    const v = this.form.getRawValue();
    if (!v.batch) return;
    const payload: Record<string, unknown> = {
      collected_at: v.collected_at,
      batch: v.batch,
      building: v.building || null,
      unit_mode: v.unit_mode,
      broken: Number(v.broken) || 0,
      notes: v.notes,
    };
    if (v.unit_mode === 'TRAY') {
      payload['trays_count'] = Number(v.trays_count) || 0;
    } else {
      payload['quantity'] = Number(v.quantity) || 0;
    }
    const grades = this.buildGrades();
    if (grades && Object.keys(grades).length) {
      payload['grades'] = grades;
    }
    this.api.createEggCollection(payload).subscribe({
      next: (c) => {
        const ponte =
          c.lay_rate_percent != null ? ` · ponte ${c.lay_rate_percent}%` : '';
        this.message.set(
          `Collecte OK : +${c.net_quantity} œufs en stock (brut ${c.quantity}, cassés ${c.broken})${ponte}.`
        );
        this.form.patchValue({
          quantity: 0,
          trays_count: 0,
          broken: 0,
          notes: '',
          grade_S: 0,
          grade_M: 0,
          grade_L: 0,
          grade_XL: 0,
          grade_REJECT: 0,
        });
        this.reload();
      },
      error: (err) => {
        this.error.set(
          err?.error?.detail || 'Enregistrement de la collecte impossible.'
        );
      },
    });
  }

  submitFeed(): void {
    if (this.feedForm.invalid || !this.canFeed()) return;
    const v = this.feedForm.getRawValue();
    this.api
      .createFeedConsumption({
        consumed_at: v.consumed_at,
        batch: v.batch,
        item: v.item,
        quantity: v.quantity,
        notes: v.notes,
      })
      .subscribe({
        next: (row) => {
          this.message.set(
            `Aliment enregistré : ${row.quantity} ${row.item_unit} pour ${row.batch_code}.`
          );
          this.feedForm.patchValue({ quantity: '', notes: '' });
          this.reload();
        },
        error: (err) => {
          this.error.set(
            err?.error?.detail || 'Consommation aliment impossible.'
          );
        },
      });
  }
}
