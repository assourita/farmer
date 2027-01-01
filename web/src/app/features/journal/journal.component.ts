import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { downloadCsv, toCsv } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { Employee } from '../../core/models';
import { DailyReport, OperationsApiService, ReportItem, unitLabel } from '../../core/operations-api.service';
import { RegionalFormatService } from '../../core/regional-format.service';
import { toastSignals } from '../../core/toast.service';
import {
  DrawerComponent,
  EmptyStateComponent,
  IconComponent,
  LoadingStateComponent,
} from '../../shared';

const ACTIVITIES: Array<[string, string]> = [
  ['EGGS', 'Œufs et volaille'],
  ['MILK', 'Lait'],
  ['LIVESTOCK', 'Troupeau'],
  ['HEALTH', 'Santé'],
  ['FEED', 'Aliment et stock'],
  ['SALES', 'Ventes et livraisons'],
  ['OTHER', 'Autre'],
];

/** Page où se reporte chaque information reconnue dans un message. */
const TARGETS: Record<string, { link: string; label: string }> = {
  EGGS: { link: '/app/eggs', label: 'Saisir la collecte' },
  EGGS_BROKEN: { link: '/app/eggs', label: 'Saisir la collecte' },
  MILK: { link: '/app/milk', label: 'Saisir la traite' },
  MILK_LOST: { link: '/app/milk', label: 'Saisir la traite' },
  DEATHS: { link: '/app/eggs', label: 'Noter les morts' },
  BIRTHS: { link: '/app/animals', label: 'Ouvrir les animaux' },
  SICK: { link: '/app/health', label: 'Ouvrir la santé' },
  FEED_LEFT: { link: '/app/inventory', label: 'Ouvrir les stocks' },
  FEED_USED: { link: '/app/inventory', label: 'Ouvrir les stocks' },
};

/** Journal de la ferme : rapports des employés, vérifiés puis reportés par le gérant. */
@Component({
  selector: 'app-journal',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    DrawerComponent,
    EmptyStateComponent,
    IconComponent,
    LoadingStateComponent,
  ],
  templateUrl: './journal.component.html',
  styleUrl: './journal.component.scss',
})
export class JournalComponent implements OnInit {
  private readonly ops = inject(OperationsApiService);
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly regional = inject(RegionalFormatService);

  readonly activities = ACTIVITIES;
  readonly unit = unitLabel;
  readonly canRecord = computed(() => this.auth.hasPermission('journal.record'));
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly reports = signal<DailyReport[]>([]);
  readonly total = signal(0);
  readonly status = signal('');
  readonly activity = signal('');
  readonly day = signal('');
  readonly query = signal('');
  readonly selected = signal<DailyReport | null>(null);
  readonly correcting = signal(false);

  readonly entering = signal(false);
  readonly employees = signal<Employee[]>([]);
  readonly preview = signal<ReportItem[]>([]);
  readonly photo = signal<File | null>(null);
  readonly form = this.fb.nonNullable.group({
    content: ['', Validators.required],
    employee: [''],
    reporter_name: [''],
    reported_at: [now(), Validators.required],
    activity: [''],
    source: ['WHATSAPP'],
  });
  private readonly livePreview = this.form.controls.content.valueChanges
    .pipe(
      debounceTime(400),
      distinctUntilChanged(),
      switchMap((text) =>
        text.trim()
          ? this.ops.previewReport(text).pipe(catchError(() => of({ items: [], activity: '' })))
          : of({ items: [] as ReportItem[], activity: '' })
      ),
      takeUntilDestroyed()
    )
    .subscribe((res) => this.preview.set(res.items));

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    this.reload(params.get('id'));
    if (this.canRecord()) {
      this.api
        .listEmployees()
        .pipe(catchError(() => of({ results: [] as Employee[] })))
        .subscribe((res) => this.employees.set(res.results.filter((e) => e.status !== 'TERMINATED')));
      if (params.has('saisir')) this.openEntry();
    }
  }

  reload(openId: string | null = null): void {
    const query: Record<string, string> = {};
    if (this.status()) query['status'] = this.status();
    if (this.activity()) query['activity'] = this.activity();
    if (this.day()) query['reported_at__date'] = this.day();
    if (this.query().trim()) query['search'] = this.query().trim();
    this.ops.reports(query).subscribe({
      next: (res) => {
        this.reports.set(res.results);
        this.total.set(res.count);
        this.loading.set(false);
        const id = openId ?? this.selected()?.id;
        if (id) this.selected.set(res.results.find((r) => r.id === id) ?? this.selected());
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Chargement du journal impossible.'));
      },
    });
  }

  tone(r: DailyReport): string {
    return { TO_CHECK: 'amber', VALIDATED: '', CORRECTED: 'blue' }[r.status];
  }

  open(r: DailyReport): void {
    this.correcting.set(false);
    this.selected.set(r);
  }

  openEntry(): void {
    this.form.reset({ content: '', employee: '', reporter_name: '', reported_at: now(), activity: '', source: 'WHATSAPP' });
    this.preview.set([]);
    this.photo.set(null);
    this.entering.set(true);
  }

  pickPhoto(event: Event): void {
    this.photo.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  canSave(): boolean {
    const v = this.form.getRawValue();
    return this.form.valid && !this.saving() && !!(v.employee || v.reporter_name.trim());
  }

  save(): void {
    if (!this.canSave()) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.ops
      .createReport(
        {
          content: v.content,
          reporter_name: v.reporter_name.trim(),
          source: v.source,
          reported_at: new Date(v.reported_at).toISOString(),
          ...(v.employee ? { employee: v.employee } : {}),
          ...(v.activity ? { activity: v.activity } : {}),
        },
        this.photo()
      )
      .subscribe({
        next: (r) => {
          this.saving.set(false);
          this.entering.set(false);
          this.message.set('Rapport enregistré. Vérifiez-le, puis reportez les chiffres.');
          this.selected.set(r);
          this.reload(r.id);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Enregistrement du rapport impossible.'));
        },
      });
  }

  check(r: DailyReport, content?: string, note = ''): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.ops.checkReport(r.id, content === undefined ? { note } : { content, note }).subscribe({
      next: (fresh) => {
        this.message.set(fresh.status === 'CORRECTED' ? 'Rapport corrigé, l’ancien texte est gardé.' : 'Rapport validé.');
        this.apply(fresh);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Vérification impossible.'));
      },
    });
  }

  markDone(r: DailyReport, item: ReportItem): void {
    this.ops.markRecorded(r.id, item.code).subscribe({
      next: (fresh) => this.apply(fresh),
      error: (err) => this.error.set(apiErrorMessage(err, 'Opération impossible.')),
    });
  }

  private apply(fresh: DailyReport): void {
    this.saving.set(false);
    this.correcting.set(false);
    this.selected.set(fresh);
    this.reports.update((list) => list.map((x) => (x.id === fresh.id ? fresh : x)));
  }

  target(item: ReportItem): { link: string; label: string } | undefined {
    return TARGETS[item.code];
  }

  /** Reprend les chiffres du rapport dans l’écran de saisie. */
  prefill(r: DailyReport, item: ReportItem): Record<string, string> {
    const amount = (code: string) => {
      const row = r.items.find((i) => i.code === code);
      if (!row) return '';
      const n = Number(row.quantity);
      return String(row.unit === 'plateau' ? n * this.regional.eggsPerTray() : n);
    };
    const day = r.reported_at.slice(0, 10);
    if (item.code === 'DEATHS') return { rapport: r.id, date: day, morts: amount('DEATHS') };
    if (!['EGGS', 'MILK'].includes(item.activity)) return {};
    return item.activity === 'EGGS'
      ? { saisir: '1', rapport: r.id, date: day, total: amount('EGGS'), perdu: amount('EGGS_BROKEN') }
      : { saisir: '1', rapport: r.id, date: day, total: amount('MILK'), perdu: amount('MILK_LOST') };
  }

  exportCsv(): void {
    downloadCsv(
      'journal-de-la-ferme',
      toCsv<DailyReport>(
        [
          { title: 'Date et heure', value: (r) => r.reported_at.slice(0, 16).replace('T', ' ') },
          { title: 'Activité', value: (r) => r.activity_label },
          { title: 'Employé', value: (r) => r.reporter_name },
          { title: 'Rapport', value: (r) => r.content },
          { title: 'Origine', value: (r) => r.source_label },
          { title: 'Saisi par', value: (r) => r.entered_by_name },
          { title: 'Statut', value: (r) => r.status_label },
        ],
        this.reports()
      )
    );
  }
}

function now(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
