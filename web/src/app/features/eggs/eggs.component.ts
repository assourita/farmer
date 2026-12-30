import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, catchError } from 'rxjs';
import { OperationsApiService } from '../../core/operations-api.service';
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
import { downloadCsv, toCsv } from '../../core/csv';
import {
  DrawerComponent,
  EmptyStateComponent,
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
} from '../../shared';

const GRADES = ['S', 'M', 'L', 'XL', 'REJECT'] as const;

@Component({
  selector: 'app-eggs',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    DrawerComponent,
    IconComponent,
    KpiComponent,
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
  private readonly route = inject(ActivatedRoute);
  private readonly ops = inject(OperationsApiService);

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
  /** Panneau de saisie ouvert : collecte ou aliment. */
  readonly panel = signal<'' | 'collect' | 'feed'>('');
  /** Période des indicateurs : 7 ou 30 jours. */
  readonly period = signal<7 | 30>(7);

  private readonly perTray = computed(
    () => this.summary()?.eggs_per_tray || this.kpi()?.eggs_per_tray || 30
  );

  private inRange(c: EggCollection, fromDaysAgo: number, toDaysAgo: number): boolean {
    const d = dayIndex(c.collected_at);
    return d <= fromDaysAgo - 1 && d >= toDaysAgo;
  }

  /** Collectes de la période choisie. */
  readonly periodRows = computed(() =>
    this.collections().filter((c) => this.inRange(c, this.period(), 0))
  );

  readonly periodStats = computed(() => {
    const rows = this.periodRows();
    const prev = this.collections().filter((c) =>
      this.inRange(c, this.period() * 2, this.period())
    );
    const net = sum(rows, (c) => c.net_quantity);
    const gross = sum(rows, (c) => c.quantity);
    const broken = sum(rows, (c) => c.broken);
    const prevNet = sum(prev, (c) => c.net_quantity);
    const trays = Math.round(net / this.perTray());
    const change = prevNet ? Math.round(((net - prevNet) / prevNet) * 100) : null;
    return {
      trays,
      change,
      brokenRate: gross ? Math.round((broken / gross) * 1000) / 10 : null,
    };
  });

  readonly costPerTray = computed(() => {
    const perEgg = Number(this.kpi()?.cost_per_egg_xof);
    return Number.isFinite(perEgg) && perEgg > 0 ? Math.round(perEgg * this.perTray()) : null;
  });

  /** Plateaux nets par jour sur les 7 derniers jours. */
  readonly days = computed(() => {
    const out: Array<{ label: string; trays: number; low: boolean }> = [];
    for (let i = 6; i >= 0; i--) {
      const net = sum(
        this.collections().filter((c) => dayIndex(c.collected_at) === i),
        (c) => c.net_quantity
      );
      const d = new Date();
      d.setDate(d.getDate() - i);
      const label = d.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
      out.push({ label: label.charAt(0).toUpperCase() + label.slice(1), trays: net / this.perTray(), low: false });
    }
    const filled = out.filter((d) => d.trays > 0);
    const avg = filled.length ? sum(filled, (d) => d.trays) / filled.length : 0;
    return out.map((d) => ({ ...d, trays: Math.round(d.trays), low: d.trays > 0 && d.trays < avg * 0.9 }));
  });
  readonly daysMax = computed(() => Math.max(1, ...this.days().map((d) => d.trays)));
  readonly hasDays = computed(() => this.days().some((d) => d.trays > 0));

  /** Moyenne par lot sur la période : plateaux / jour et taux de ponte. */
  readonly byBatch = computed(() => {
    const map = new Map<string, { code: string; name: string; net: number; days: Set<string>; rates: number[] }>();
    for (const c of this.periodRows()) {
      const row = map.get(c.batch) || { code: c.batch_code, name: c.batch_name, net: 0, days: new Set<string>(), rates: [] };
      row.net += c.net_quantity;
      row.days.add(c.collected_at);
      if (c.lay_rate_percent != null) row.rates.push(Number(c.lay_rate_percent));
      map.set(c.batch, row);
    }
    return [...map.values()]
      .map((r) => ({
        code: r.code,
        name: r.name,
        perDay: Math.round(r.net / this.perTray() / Math.max(1, r.days.size)),
        rate: r.rates.length ? Math.round(sum(r.rates, (x) => x) / r.rates.length) : null,
      }))
      .sort((a, b) => b.perDay - a.perDay);
  });

  readonly bestBatch = computed(() => this.byBatch().find((b) => b.rate != null) || null);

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
    const params = this.route.snapshot.queryParamMap;
    if (params.has('saisir') && this.canRecord()) {
      this.open('collect');
      if (params.has('rapport')) {
        this.form.patchValue({
          collected_at: params.get('date') || this.form.getRawValue().collected_at,
          unit_mode: 'EGG',
          quantity: Number(params.get('total')) || 0,
          broken: Number(params.get('perdu')) || 0,
        });
      }
    }
  }

  eggsPerTray(): number {
    return this.perTray();
  }

  trays(c: EggCollection): number {
    if (c.unit_mode === 'TRAY' && c.trays_count != null) return c.trays_count;
    return Math.round((c.quantity / this.perTray()) * 10) / 10;
  }

  /** Calibre majoritaire d'une collecte (S, M, L, XL). */
  mainGrade(c: EggCollection): string {
    const labels: Record<string, string> = { S: 'Petit', M: 'Moyen', L: 'Gros', XL: 'Très gros', REJECT: 'Déclassé' };
    const entries = Object.entries(c.grades || {}).filter(([, n]) => Number(n) > 0);
    if (!entries.length) return '—';
    entries.sort((a, b) => Number(b[1]) - Number(a[1]));
    return labels[entries[0][0]] || entries[0][0];
  }

  barPct(v: number): number {
    return Math.round((v / this.daysMax()) * 100);
  }

  open(panel: 'collect' | 'feed'): void {
    this.message.set('');
    this.error.set('');
    this.panel.set(panel);
  }

  exportCsv(): void {
    const csv = toCsv<EggCollection>(
      [
        { title: 'Date', value: (c) => c.collected_at },
        { title: 'Lot', value: (c) => c.batch_code },
        { title: 'Plateaux', value: (c) => this.trays(c) },
        { title: 'Œufs bruts', value: (c) => c.quantity },
        { title: 'Cassés', value: (c) => c.broken },
        { title: 'Œufs nets', value: (c) => c.net_quantity },
        { title: 'Taux de ponte (%)', value: (c) => c.lay_rate_percent },
        { title: 'Calibre', value: (c) => this.mainGrade(c) },
        { title: 'Saisi par', value: (c) => c.created_by_username },
      ],
      this.periodRows()
    );
    downloadCsv('collectes-oeufs', csv);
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
        this.panel.set('');
        this.closeReport();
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

  /** Coche les lignes du rapport d’où venait la saisie. */
  private closeReport(): void {
    const id = this.route.snapshot.queryParamMap.get('rapport');
    if (!id || this.reportClosed) return;
    this.reportClosed = true;
    this.ops.markRecorded(id, 'EGGS', 'EGGS_BROKEN').pipe(catchError(() => EMPTY)).subscribe();
  }
  private reportClosed = false;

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
          this.panel.set('');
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

function sum<T>(rows: T[], f: (r: T) => number): number {
  return rows.reduce((acc, r) => acc + (Number(f(r)) || 0), 0);
}

/** Nombre de jours entre aujourd'hui et une date AAAA-MM-JJ (0 = aujourd'hui). */
function dayIndex(isoDate: string): number {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const then = new Date(y, m - 1, d).getTime();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return Math.round((today - then) / 86400000);
}
