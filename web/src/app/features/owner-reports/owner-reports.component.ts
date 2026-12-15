import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { OwnerPeriodicReport } from '../../core/models';
import {
  EmptyStateComponent,
  LoadingStateComponent,
  PageHeaderComponent,
} from '../../shared';

@Component({
  selector: 'app-owner-reports',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    PageHeaderComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './owner-reports.component.html',
  styleUrl: './owner-reports.component.scss',
})
export class OwnerReportsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  readonly reports = signal<OwnerPeriodicReport[]>([]);
  readonly selected = signal<OwnerPeriodicReport | null>(null);
  readonly formOpen = signal(false);
  readonly saving = signal(false);

  readonly canSubmit = computed(() =>
    this.auth.hasPermission('reports.owner_submit')
  );

  readonly form = this.fb.nonNullable.group({
    title: ['Rapport mensuel', Validators.required],
    period_start: ['', Validators.required],
    period_end: ['', Validators.required],
    difficulties: [''],
    recommendations: [''],
  });

  ngOnInit(): void {
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    this.form.patchValue({
      period_start: start.toISOString().slice(0, 10),
      period_end: end.toISOString().slice(0, 10),
      title: `Rapport ${start.toLocaleString('fr-FR', { month: 'long', year: 'numeric' })}`,
    });
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.api.listOwnerReports().subscribe({
      next: (res) => {
        const list = Array.isArray(res) ? res : res.results || [];
        this.reports.set(list);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger les rapports.');
        this.loading.set(false);
      },
    });
  }

  open(r: OwnerPeriodicReport): void {
    this.selected.set(r);
  }

  close(): void {
    this.selected.set(null);
  }

  create(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.api.createOwnerReport(this.form.getRawValue()).subscribe({
      next: (r) => {
        this.message.set('Brouillon créé — vérifiez puis soumettez.');
        this.saving.set(false);
        this.formOpen.set(false);
        this.reload();
        this.selected.set(r);
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.detail || 'Création impossible.');
      },
    });
  }

  submit(r: OwnerPeriodicReport): void {
    this.saving.set(true);
    this.api.submitOwnerReport(r.id).subscribe({
      next: (updated) => {
        this.message.set('Rapport soumis au propriétaire.');
        this.saving.set(false);
        this.selected.set(updated);
        this.reload();
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.detail || 'Soumission impossible.');
      },
    });
  }

  downloadPdf(r: OwnerPeriodicReport): void {
    this.api.downloadOwnerReportPdf(r.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rapport-proprietaire-${r.period_end}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Export PDF impossible.'),
    });
  }

  snap(r: OwnerPeriodicReport): Record<string, any> {
    return (r.snapshot || {}) as Record<string, any>;
  }

  statusLabel(s: string): string {
    return s === 'SUBMITTED' ? 'Soumis' : 'Brouillon';
  }
}
