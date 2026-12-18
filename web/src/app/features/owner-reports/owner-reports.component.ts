import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { OwnerPeriodicReport } from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';
import { ListToolsComponent } from '../../shared/list-tools.component';
import { PagerComponent } from '../../shared/pager.component';

type Snap = Record<string, Record<string, number | string | null> | undefined>;

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

@Component({
  selector: 'app-owner-reports',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    DrawerComponent,
    IconComponent,
    ListToolsComponent,
    PagerComponent,
  ],
  templateUrl: './owner-reports.component.html',
  styleUrl: './owner-reports.component.scss',
})
export class OwnerReportsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  /** Le gérant écrit les rapports ; le propriétaire ne voit que ceux qui lui sont envoyés. */
  readonly canSubmit = computed(() => this.auth.hasPermission('reports.owner_submit'));

  readonly reports = new ListStore<OwnerPeriodicReport>((q) => this.api.list('reports/owner-reports', q));
  readonly selected = signal<OwnerPeriodicReport | null>(null);
  readonly formOpen = signal(false);
  readonly editing = signal(false);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly form = this.fb.nonNullable.group({
    title: ['', Validators.required],
    period_start: ['', Validators.required],
    period_end: ['', Validators.required],
    difficulties: [''],
    recommendations: [''],
  });

  readonly editForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    difficulties: [''],
    recommendations: [''],
  });

  readonly columns: CsvColumn<OwnerPeriodicReport>[] = [
    { title: 'Rapport', value: (r) => r.title },
    { title: 'Début', value: (r) => r.period_start },
    { title: 'Fin', value: (r) => r.period_end },
    { title: 'Envoyé le', value: (r) => r.submitted_at?.slice(0, 10) },
    { title: 'Ventes (FCFA)', value: (r) => this.sales(r) },
    { title: 'Fournisseurs payés (FCFA)', value: (r) => this.expenses(r) },
    { title: 'Statut', value: (r) => this.statusLabel(r.status) },
    { title: 'Difficultés', value: (r) => r.difficulties },
    { title: 'Recommandations', value: (r) => r.recommendations },
  ];

  ngOnInit(): void {
    this.reports.reload();
  }

  open(r: OwnerPeriodicReport): void {
    this.selected.set(r);
    this.editing.set(false);
  }

  close(): void {
    this.selected.set(null);
  }

  startCreate(kind: 'week' | 'month' = 'week'): void {
    this.preset(kind);
    this.formOpen.set(true);
  }

  /** Préremplit la période : semaine écoulée (lundi → dimanche) ou mois en cours. */
  preset(kind: 'week' | 'month'): void {
    const now = new Date();
    let start: Date;
    let end: Date;
    let title: string;
    if (kind === 'week') {
      const monday = new Date(now);
      monday.setDate(now.getDate() - ((now.getDay() + 6) % 7) - 7);
      start = monday;
      end = new Date(monday);
      end.setDate(monday.getDate() + 6);
      title = `Rapport semaine ${this.weekNumber(start)}`;
    } else {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
      title = `Rapport ${start.toLocaleString('fr-FR', { month: 'long', year: 'numeric' })}`;
    }
    this.form.patchValue({ title, period_start: iso(start), period_end: iso(end) });
  }

  create(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.api.createOwnerReport(this.form.getRawValue()).subscribe({
      next: (r) => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.form.reset();
        this.message.set('Brouillon créé avec les chiffres de la période. Relisez-le puis envoyez-le.');
        this.reports.reload();
        this.open(r);
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.detail || 'Création impossible.');
      },
    });
  }

  startEdit(r: OwnerPeriodicReport): void {
    this.editForm.reset({ title: r.title, difficulties: r.difficulties, recommendations: r.recommendations });
    this.editing.set(true);
  }

  saveEdit(r: OwnerPeriodicReport): void {
    if (this.editForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.api.updateOwnerReport(r.id, this.editForm.getRawValue()).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.editing.set(false);
        this.selected.set(updated);
        this.message.set('Brouillon mis à jour.');
        this.reports.reload();
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.detail || 'Modification impossible.');
      },
    });
  }

  submit(r: OwnerPeriodicReport): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.api.submitOwnerReport(r.id).subscribe({
      next: (updated) => {
        this.saving.set(false);
        this.selected.set(updated);
        this.message.set('Rapport envoyé au propriétaire.');
        this.reports.reload();
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.detail || 'Envoi impossible.');
      },
    });
  }

  downloadPdf(r: OwnerPeriodicReport): void {
    this.api.downloadOwnerReportPdf(r.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rapport-${r.period_start}-${r.period_end}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Export PDF impossible.'),
    });
  }

  snap(r: OwnerPeriodicReport): Snap {
    return (r.snapshot || {}) as Snap;
  }

  /** Ventes de la période : encaissements, à défaut commandes. */
  sales(r: OwnerPeriodicReport): number {
    const s = this.snap(r);
    return Number(s['finance']?.['recettes_xof'] ?? s['commercial']?.['ventes_total_xof'] ?? 0);
  }

  expenses(r: OwnerPeriodicReport): number {
    const s = this.snap(r);
    return Number(s['finance']?.['depenses_xof'] ?? s['commercial']?.['achats_total_xof'] ?? 0);
  }

  statusLabel(s: string): string {
    if (s === 'SUBMITTED') return this.canSubmit() ? 'Envoyé' : 'Reçu';
    return 'Brouillon';
  }

  private weekNumber(d: Date): number {
    const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    const day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return Math.ceil(((t.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  }
}
