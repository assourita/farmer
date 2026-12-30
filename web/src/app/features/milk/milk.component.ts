import { Component, OnInit, computed, effect, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, catchError, of } from 'rxjs';
import { OperationsApiService } from '../../core/operations-api.service';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { downloadCsv, toCsv } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { Animal, MilkCollection, MilkKpi, MilkSession } from '../../core/models';
import {
  DrawerComponent,
  EmptyStateComponent,
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
} from '../../shared';

type DairyCode = 'CATTLE' | 'GOAT' | 'SHEEP';

/** Espèces laitières, avec le nom courant des femelles. */
const DAIRY: Array<{ code: DairyCode; label: string }> = [
  { code: 'CATTLE', label: 'Vaches' },
  { code: 'GOAT', label: 'Chèvres' },
  { code: 'SHEEP', label: 'Brebis' },
];

const GONE = new Set(['SOLD', 'DEAD', 'TRANSFERRED', 'ARCHIVED']);

@Component({
  selector: 'app-milk',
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
  templateUrl: './milk.component.html',
  styleUrl: './milk.component.scss',
})
export class MilkComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly ops = inject(OperationsApiService);

  readonly dairy = DAIRY;
  readonly canRecord = computed(() => this.auth.hasPermission('milk.record'));
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly rows = signal<MilkCollection[]>([]);
  readonly kpi = signal<MilkKpi | null>(null);
  readonly animals = signal<Animal[]>([]);
  private readonly speciesIds = signal<Record<string, string>>({});
  /** Période des indicateurs : 7 ou 30 jours. */
  readonly period = signal<7 | 30>(7);
  readonly recording = signal(false);
  readonly pricing = signal(false);
  readonly priceForm = this.fb.nonNullable.group({ price: ['', Validators.required] });
  private readonly reloadKpi = effect(() => this.loadKpi(this.period()));

  readonly form = this.fb.nonNullable.group({
    collected_at: [today(), Validators.required],
    session: [currentSession(), Validators.required],
    species_code: ['CATTLE' as DairyCode, Validators.required],
    animal: [''],
    animals_milked: [''],
    quantity_l: ['', Validators.required],
    home_use_l: [''],
    lost_l: [''],
    notes: [''],
  });

  readonly periodRows = computed(() => {
    const from = daysAgo(this.period() - 1);
    return this.rows().filter((r) => r.collected_at >= from);
  });

  readonly days = computed(() => {
    const byDate = new Map<string, number>();
    for (const r of this.rows()) {
      byDate.set(r.collected_at, (byDate.get(r.collected_at) || 0) + Number(r.quantity_l));
    }
    return Array.from({ length: 7 }, (_, i) => {
      const iso = daysAgo(6 - i);
      const name = new Date(`${iso}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short' });
      const label = name.replace('.', '');
      return {
        iso,
        label: label.charAt(0).toUpperCase() + label.slice(1),
        liters: Math.round((byDate.get(iso) || 0) * 10) / 10,
      };
    });
  });
  private readonly daysMax = computed(() => Math.max(1, ...this.days().map((d) => d.liters)));
  readonly hasDays = computed(() => this.days().some((d) => d.liters > 0));

  /** Part du lait gardée à la ferme (famille, berger, petits). */
  readonly homeShare = computed(() => {
    const k = this.kpi();
    const total = Number(k?.liters || 0);
    return total ? Math.round((Number(k!.home_l) / total) * 100) : null;
  });

  ngOnInit(): void {
    this.reload();
    this.api
      .listSpecies()
      .pipe(catchError(() => of([])))
      .subscribe((list) =>
        this.speciesIds.set(Object.fromEntries(list.map((s) => [s.code, s.id])))
      );
    this.api
      .listAnimals()
      .pipe(catchError(() => of({ results: [] as Animal[] })))
      .subscribe((res) => this.animals.set(res.results));
    const params = this.route.snapshot.queryParamMap;
    if (params.has('saisir') && this.canRecord()) {
      this.open();
      if (params.has('rapport')) {
        this.form.patchValue({
          collected_at: params.get('date') || today(),
          quantity_l: params.get('total') || '',
          lost_l: params.get('perdu') || '',
        });
      }
    }
  }

  barPct(v: number): number {
    return Math.round((v / this.daysMax()) * 100);
  }

  sessionLabel(s: MilkSession): string {
    return s === 'MORNING' ? 'Matin' : 'Soir';
  }

  herdLabel(code: string): string {
    return DAIRY.find((d) => d.code === code)?.label || code;
  }

  /** Femelles présentes de l’espèce choisie. */
  females(): Animal[] {
    const id = this.speciesIds()[this.form.getRawValue().species_code];
    return this.animals().filter(
      (a) => a.species === id && a.sex !== 'MALE' && !a.is_archived && !GONE.has(a.status)
    );
  }

  /** Litres restant à vendre pour la saisie en cours. */
  toSell(): number {
    const v = this.form.getRawValue();
    return Math.round((num(v.quantity_l) - num(v.home_use_l) - num(v.lost_l)) * 100) / 100;
  }

  open(): void {
    this.error.set('');
    this.message.set('');
    this.form.patchValue({ collected_at: today(), session: currentSession() });
    this.recording.set(true);
  }

  openPrice(): void {
    this.error.set('');
    this.message.set('');
    this.priceForm.setValue({ price: String(Number(this.kpi()?.price_xof) || '') });
    this.pricing.set(true);
  }

  savePrice(): void {
    if (this.saving()) return;
    const value = Math.round(num(this.priceForm.getRawValue().price.replace(/\s/g, '')));
    if (value <= 0) {
      this.error.set('Indiquez le prix du litre.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api.setMilkPrice(value).subscribe({
      next: () => {
        this.saving.set(false);
        this.pricing.set(false);
        this.message.set(`Prix du lait : ${value.toLocaleString('fr-FR')} FCFA le litre.`);
        this.loadKpi(this.period());
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Enregistrement du prix impossible.'));
      },
    });
  }

  pickSpecies(code: DairyCode): void {
    this.form.patchValue({ species_code: code, animal: '' });
  }

  reload(): void {
    this.api.listMilkCollections().subscribe({
      next: (res) => {
        this.rows.set(res.results);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger les traites.');
        this.loading.set(false);
      },
    });
  }

  private loadKpi(period: number): void {
    this.api
      .milkKpi({ from: daysAgo(period - 1), to: today() })
      .pipe(catchError(() => of(null)))
      .subscribe((k) => this.kpi.set(k));
  }

  submit(): void {
    if (this.form.invalid || this.saving() || !this.canRecord()) return;
    const v = this.form.getRawValue();
    if (num(v.quantity_l) <= 0) {
      this.error.set('Indiquez le nombre de litres traits.');
      return;
    }
    if (this.toSell() < 0) {
      this.error.set('La part gardée et les pertes dépassent les litres traits.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.api
      .createMilkCollection({
        collected_at: v.collected_at,
        session: v.session,
        species: this.speciesIds()[v.species_code],
        animal: v.animal || null,
        animals_milked: v.animal ? 1 : num(v.animals_milked) || null,
        quantity_l: num(v.quantity_l),
        home_use_l: num(v.home_use_l),
        lost_l: num(v.lost_l),
        notes: v.notes,
      })
      .subscribe({
        next: (row) => {
          this.saving.set(false);
          this.recording.set(false);
          this.closeReport();
          this.message.set(
            `Traite enregistrée : ${fmt(row.quantity_l)} L, dont ${fmt(row.net_l)} L à vendre.`
          );
          this.form.patchValue({
            animal: '',
            animals_milked: '',
            quantity_l: '',
            home_use_l: '',
            lost_l: '',
            notes: '',
          });
          this.reload();
          this.loadKpi(this.period());
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Enregistrement de la traite impossible.'));
        },
      });
  }

  /** Coche les lignes du rapport d’où venait la saisie. */
  private closeReport(): void {
    const id = this.route.snapshot.queryParamMap.get('rapport');
    if (!id || this.reportClosed) return;
    this.reportClosed = true;
    this.ops.markRecorded(id, 'MILK', 'MILK_LOST').pipe(catchError(() => EMPTY)).subscribe();
  }
  private reportClosed = false;

  exportCsv(): void {
    downloadCsv(
      'traites-lait',
      toCsv<MilkCollection>(
        [
          { title: 'Date', value: (r) => r.collected_at },
          { title: 'Traite', value: (r) => this.sessionLabel(r.session) },
          { title: 'Espèce', value: (r) => r.species_name },
          { title: 'Animal ou troupeau', value: (r) => this.sourceLabel(r) },
          { title: 'Litres traits', value: (r) => r.quantity_l },
          { title: 'Gardé à la ferme', value: (r) => r.home_use_l },
          { title: 'Perdu', value: (r) => r.lost_l },
          { title: 'À vendre', value: (r) => r.net_l },
          { title: 'Saisi par', value: (r) => r.created_by_username },
        ],
        this.periodRows()
      )
    );
  }

  sourceLabel(r: MilkCollection): string {
    if (r.animal_label) return r.animal_label;
    if (r.batch_code) return `Lot ${r.batch_code}`;
    const herd = this.herdLabel(r.species_code);
    return r.animals_milked ? `${r.animals_milked} ${herd.toLowerCase()}` : `Toutes les ${herd.toLowerCase()}`;
  }
}

function num(v: unknown): number {
  return Number(String(v ?? '').replace(',', '.')) || 0;
}

function fmt(v: string): string {
  return Number(v).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
}

function today(): string {
  return daysAgo(0);
}

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function currentSession(): MilkSession {
  return new Date().getHours() < 14 ? 'MORNING' : 'EVENING';
}
