import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf, NgTemplateOutlet } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, Observable, catchError, map, of, switchMap } from 'rxjs';
import { OperationsApiService } from '../../core/operations-api.service';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  EggCollection,
  EggKpi,
  BatchEvent,
  FacilityBuilding,
  PoultryType,
  Flock,
  FlockBuilding,
  FlocksOverview,
  FeedConsumption,
  InventoryItem,
} from '../../core/models';
import { apiErrorMessage } from '../../core/api-errors';
import { ToastService } from '../../core/toast.service';
import { downloadCsv, toCsv } from '../../core/csv';
import {
  DrawerComponent,
  EmptyStateComponent,
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
} from '../../shared';

/** Ce qui change l'effectif d'un lot. */
const MOVES = [
  { code: 'DEATH', label: 'Mort' },
  { code: 'SALE', label: 'Vente' },
  { code: 'EXIT', label: 'Sortie' },
  { code: 'ENTRY', label: 'Entrée' },
  { code: 'ADJUSTMENT', label: 'Correction (+/-)' },
];
/** Valeur « + Nouvel enclos » ou « + Autre type » d'une liste. */
const NEW_HOUSE = 'new';
/** Filtre des enclos dont le type n'est pas encore choisi. */
const NO_TYPE = 'none';
const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const GRADES = ['S', 'M', 'L', 'XL', 'REJECT'] as const;

@Component({
  selector: 'app-eggs',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    NgTemplateOutlet,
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
  private readonly toast = inject(ToastService);

  readonly gradeKeys = GRADES;
  readonly canRecord = computed(() => this.auth.hasPermission('eggs.record'));
  readonly canFeed = computed(
    () =>
      this.auth.hasPermission('eggs.record') ||
      this.auth.hasPermission('inventory.issue') ||
      this.auth.hasPermission('batches.manage')
  );
  readonly canManage = computed(() => this.auth.hasPermission('batches.manage'));
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');
  readonly collections = signal<EggCollection[]>([]);
  readonly flocks = signal<FlocksOverview | null>(null);
  readonly poultryBatches = computed<Flock[]>(() => {
    const f = this.flocks();
    return f ? [...f.buildings.flatMap((b) => b.batches), ...f.unplaced] : [];
  });
  readonly buildings = signal<FacilityBuilding[]>([]);
  readonly feedItems = signal<InventoryItem[]>([]);
  readonly feedRows = signal<FeedConsumption[]>([]);
  readonly kpi = signal<EggKpi | null>(null);
  readonly useGrades = signal(false);
  /** Panneau ouvert : collecte, aliment, nouveau lot, fiche d'un lot, enclos ou types. */
  readonly panel = signal<'' | 'collect' | 'feed' | 'batch' | 'flock' | 'house' | 'types'>('');
  readonly types = computed(() => this.flocks()?.types || []);
  /** Type d'enclos affiché ; vide = tous. */
  readonly typeFilter = signal('');
  readonly untyped = computed(() => (this.flocks()?.buildings || []).filter((b) => !b.type_id));
  readonly houses = computed(() => {
    const t = this.typeFilter();
    return (this.flocks()?.buildings || []).filter((b) => !t || (b.type_id || NO_TYPE) === t);
  });
  /** Enclos dont les volailles pondent : les seuls proposés à la collecte. */
  readonly layingHouses = computed(() =>
    (this.flocks()?.buildings || []).filter((b) => b.lays_eggs && b.batches.length)
  );
  readonly layers = computed(() => [
    ...this.layingHouses().flatMap((b) => b.batches),
    ...(this.flocks()?.unplaced || []),
  ]);
  readonly noType = NO_TYPE;
  /** Enclos en cours de modification ; vide = nouvel enclos. */
  readonly houseId = signal('');
  readonly typeId = signal('');
  readonly moves = MOVES;
  readonly newHouse = NEW_HOUSE;
  readonly selectedId = signal('');
  readonly selected = computed(() => this.poultryBatches().find((b) => b.id === this.selectedId()) || null);
  readonly selectedHouse = computed(
    () => this.flocks()?.buildings.find((b) => b.batches.some((f) => f.id === this.selectedId())) || null
  );
  readonly events = signal<BatchEvent[]>([]);
  readonly eventsLoading = signal(false);
  /** Période des indicateurs : 7 ou 30 jours. */
  readonly period = signal<7 | 30>(7);

  private readonly perTray = computed(
    () => this.flocks()?.eggs_per_tray || this.kpi()?.eggs_per_tray || 30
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

  /** Ponte moyenne des lots qui ont une collecte, pondérée par leur effectif. */
  readonly layRate = computed(() => {
    const rows = this.poultryBatches().filter((b) => b.lay_rate_pct != null);
    const heads = sum(rows, (b) => b.current_count);
    return heads ? Math.round(sum(rows, (b) => b.lay_rate_pct! * b.current_count) / heads) : null;
  });

  readonly form = this.fb.nonNullable.group({
    collected_at: [
      today(),
      Validators.required,
    ],
    batch: ['', Validators.required],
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
      today(),
      Validators.required,
    ],
    batch: ['', Validators.required],
    item: ['', Validators.required],
    quantity: ['', Validators.required],
    notes: [''],
  });

  readonly houseForm = this.fb.group({
    name: [''],
    type: [''],
    type_name: [''],
    lays_eggs: [false],
    capacity: [null as number | null],
  });

  readonly typeForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    lays_eggs: [false],
  });

  readonly batchForm = this.fb.nonNullable.group({
    building: ['', Validators.required],
    code: ['', Validators.required],
    name: ['', Validators.required],
    formed_at: [today(), Validators.required],
    initial_count: [null as unknown as number, [Validators.required, Validators.min(1)]],
    origin: [''],
  });

  readonly moveForm = this.fb.nonNullable.group({
    event_type: ['DEATH'],
    quantity: [1, Validators.required],
    event_date: [today(), Validators.required],
    reason: [''],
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

  open(panel: 'collect' | 'feed' | 'batch', flock?: Flock): void {
    this.error.set('');
    const lots = panel === 'collect' ? this.layers() : this.poultryBatches();
    const batch = flock?.id || (lots.length === 1 ? lots[0].id : '');
    if (panel === 'collect') this.form.patchValue({ batch });
    if (panel === 'feed') this.feedForm.patchValue({ batch });
    this.panel.set(panel);
  }

  /** Nouveau lot, déjà placé quand on part d'un enclos vide. */
  openBatch(house?: FlockBuilding): void {
    this.resetHouse();
    this.batchForm.patchValue({
      building: house?.id || (this.buildings().length ? '' : NEW_HOUSE),
    });
    this.open('batch');
  }

  private resetHouse(): void {
    const t = this.typeFilter();
    this.houseId.set('');
    this.houseForm.reset({ name: '', type: t === NO_TYPE ? '' : t, type_name: '', lays_eggs: false, capacity: null });
  }

  /** Nouvel enclos, ou enclos à modifier. */
  openHouse(house?: FlockBuilding): void {
    this.error.set('');
    this.resetHouse();
    if (house) {
      this.houseId.set(house.id);
      this.houseForm.patchValue({ name: house.name, type: house.type_id || '', capacity: house.capacity });
    }
    this.panel.set('house');
  }

  openTypes(type?: PoultryType): void {
    this.error.set('');
    this.typeId.set(type?.id || '');
    this.typeForm.reset({ name: type?.name || '', lays_eggs: type?.lays_eggs || false });
    this.panel.set('types');
  }

  saveType(): void {
    if (this.typeForm.invalid || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.api.savePoultryType(this.typeForm.getRawValue(), this.typeId()).subscribe({
      next: (t) => {
        this.busy.set(false);
        this.toast.ok(`Type « ${t.name} » enregistré.`);
        this.openTypes();
        this.loadFlocks();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Type refusé.'));
      },
    });
  }

  removeType(t: PoultryType): void {
    if (!confirm(`Supprimer le type « ${t.name} » ?`)) return;
    this.error.set('');
    this.api.deletePoultryType(t.id).subscribe({
      next: () => {
        this.toast.ok(`Type « ${t.name} » supprimé.`);
        if (this.typeFilter() === t.id) this.typeFilter.set('');
        this.openTypes();
        this.loadFlocks();
      },
      error: (err) => this.error.set(apiErrorMessage(err, 'Suppression refusée.')),
    });
  }

  /** Ce qui manque au formulaire d'enclos, ou rien. */
  private houseProblem(): string {
    const v = this.houseForm.getRawValue();
    if (!v.name?.trim()) return 'Donnez un nom à l’enclos.';
    if (!v.type) return 'Choisissez le type d’enclos.';
    if (v.type === NEW_HOUSE && !v.type_name?.trim()) return 'Donnez un nom au nouveau type.';
    return '';
  }

  /** Enregistre l'enclos, et d'abord son type si c'est un nouveau. */
  private persistHouse(): Observable<FacilityBuilding> {
    const v = this.houseForm.getRawValue();
    const type$ =
      v.type === NEW_HOUSE
        ? this.api.savePoultryType({ name: v.type_name!.trim(), lays_eggs: !!v.lays_eggs }).pipe(
            map((t) => {
              // Si la suite échoue, le type existe déjà : on le garde choisi.
              this.flocks.update((f) => f && { ...f, types: [...f.types, { ...t, heads: 0, buildings: 0 }] });
              this.houseForm.patchValue({ type: t.id });
              return t.id;
            })
          )
        : of(v.type);
    const name = v.name!.trim();
    return type$.pipe(
      switchMap((poultry_type) => {
        const payload = { name, poultry_type, capacity: v.capacity || null };
        return this.houseId()
          ? this.api.updateBuilding(this.houseId(), payload)
          : this.api.createBuilding({
              ...payload,
              code: name.toUpperCase().slice(0, 50),
              building_type: 'POULTRY_HOUSE',
            });
      })
    );
  }

  saveHouse(): void {
    if (this.busy()) return;
    const problem = this.houseProblem();
    this.error.set(problem);
    if (problem) return;
    this.busy.set(true);
    this.persistHouse().subscribe({
      next: (b) => {
        this.busy.set(false);
        this.toast.ok(`${b.name} : ${b.poultry_type_name}.`);
        this.panel.set('');
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Enclos refusé. Ce nom existe peut-être déjà.'));
      },
    });
  }

  openFlock(flock: Flock, move = 'DEATH'): void {
    this.error.set('');
    this.selectedId.set(flock.id);
    this.moveForm.patchValue({ event_type: move });
    this.events.set([]);
    this.panel.set('flock');
    this.loadEvents(flock.id);
  }

  fill(b: FlockBuilding): number {
    return b.capacity ? Math.min(100, Math.round((b.heads / b.capacity) * 100)) : 0;
  }

  moveLabel(code: string): string {
    return code === 'BIRTH' ? 'Naissance' : MOVES.find((m) => m.code === code)?.label || code;
  }

  setPeriod(days: 7 | 30): void {
    this.period.set(days);
    this.loadFlocks();
  }

  exportCsv(): void {
    const csv = toCsv<EggCollection>(
      [
        { title: 'Date', value: (c) => c.collected_at },
        { title: 'Enclos', value: (c) => c.building_name },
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
    this.loadFlocks();
    this.api.listBuildings('POULTRY_HOUSE').subscribe({
      next: (res) => this.buildings.set(res.results.filter((b) => b.is_active !== false)),
      error: () => this.buildings.set([]),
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
    this.api.eggKpi().subscribe({
      next: (k) => this.kpi.set(k),
      error: () => this.kpi.set(null),
    });
  }

  private loadFlocks(): void {
    this.api.flocks(this.period()).subscribe({
      next: (f) => {
        this.flocks.set(f);
        this.openReportedDeaths();
      },
      error: (err) => this.error.set(apiErrorMessage(err, 'Impossible de charger les lots.')),
    });
  }

  /** Morts relevées dans un rapport du journal : ouvre le lot avec le nombre déjà rempli. */
  private openReportedDeaths(): void {
    const params = this.route.snapshot.queryParamMap;
    const deaths = Number(params.get('morts')) || 0;
    const lots = this.poultryBatches();
    if (!deaths || this.deathsOffered || !this.canManage()) return;
    this.deathsOffered = true;
    this.moveForm.patchValue({ quantity: deaths, event_date: params.get('date') || today() });
    if (lots.length === 1) this.openFlock(lots[0]);
    else if (lots.length) this.toast.ok(`${deaths} morts à noter : touchez « Mort » sur le lot concerné.`);
  }
  private deathsOffered = false;

  private loadEvents(id: string): void {
    this.eventsLoading.set(true);
    this.api.listBatchEvents(id).subscribe({
      next: (res) => {
        if (this.selectedId() !== id) return;
        this.events.set(res.results);
        this.eventsLoading.set(false);
      },
      error: () => this.eventsLoading.set(false),
    });
  }

  createBatch(): void {
    const v = this.batchForm.getRawValue();
    if (this.batchForm.invalid || this.busy()) return;
    const problem = v.building === NEW_HOUSE ? this.houseProblem() : '';
    if (problem) {
      this.error.set(problem);
      return;
    }
    this.busy.set(true);
    this.error.set('');
    const house$ =
      v.building === NEW_HOUSE
        ? this.persistHouse().pipe(
              map((b) => {
                // Si la suite échoue, l'enclos existe déjà : on le garde choisi.
                this.buildings.update((list) => [...list, b]);
                this.batchForm.patchValue({ building: b.id });
                return b.id;
              })
            )
        : of(v.building);
    house$
      .pipe(
        switchMap((building) =>
          this.api.listSpecies().pipe(
            switchMap((list) =>
              this.api.createBatch({
                code: v.code.trim(),
                name: v.name.trim(),
                species: list.find((s) => s.code === 'POULTRY')?.id,
                building,
                formed_at: v.formed_at,
                initial_count: v.initial_count,
                origin: v.origin,
              })
            )
          )
        )
      )
      .subscribe({
        next: (b) => {
          this.busy.set(false);
          this.toast.ok(`Lot ${b.code} créé dans ${b.building_name} (${b.current_count} têtes).`);
          this.batchForm.reset({ formed_at: today() });
          this.panel.set('');
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(apiErrorMessage(err, 'Création du lot impossible. Vérifiez le code.'));
        },
      });
  }

  saveMove(flock: Flock): void {
    if (this.moveForm.invalid || this.busy()) return;
    const v = this.moveForm.getRawValue();
    this.busy.set(true);
    this.api.createBatchEvent({ batch: flock.id, ...v }).subscribe({
      next: () => {
        this.busy.set(false);
        this.toast.ok('Effectif mis à jour.');
        const report = this.route.snapshot.queryParamMap.get('rapport');
        if (report && this.deathsOffered && v.event_type === 'DEATH') {
          this.ops.markRecorded(report, 'DEATHS').pipe(catchError(() => EMPTY)).subscribe();
        }
        this.moveForm.patchValue({ quantity: 1, reason: '' });
        this.loadFlocks();
        this.loadEvents(flock.id);
      },
      error: (err) => {
        this.busy.set(false);
        this.toast.error(apiErrorMessage(err, 'Mouvement refusé.'));
      },
    });
  }

  /** Change un lot d'enclos. */
  moveTo(flock: Flock, building: string): void {
    if (!building || building === this.selectedHouse()?.id) return;
    this.api.updateBatch(flock.id, { building }).subscribe({
      next: (b) => {
        this.toast.ok(`${b.code} est maintenant dans ${b.building_name}.`);
        this.loadFlocks();
      },
      error: (err) => this.toast.error(apiErrorMessage(err, 'Changement d’enclos refusé.')),
    });
  }

  closeFlock(flock: Flock): void {
    if (!confirm(`Clôturer le lot ${flock.code} ? Il ne recevra plus de saisie.`)) return;
    this.api.closeBatch(flock.id, 'Clôture depuis l’interface web').subscribe({
      next: () => {
        this.toast.ok(`Lot ${flock.code} clos.`);
        this.panel.set('');
        this.loadFlocks();
      },
      error: (err) => this.toast.error(apiErrorMessage(err, 'Clôture refusée.')),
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
        this.toast.ok(
          `Collecte enregistrée : ${c.net_quantity} œufs en stock (${c.broken} cassés)${ponte}.`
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
          this.toast.ok(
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
