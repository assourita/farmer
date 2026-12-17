import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Chart, ArcElement, Tooltip, Legend, DoughnutController } from 'chart.js';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import { EggKpi, Invoice, OwnerPeriodicReport } from '../../../core/models';
import {
  EmptyStateComponent,
  IconComponent,
  LoadingStateComponent,
  PageHeaderComponent,
  StatCardComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';

Chart.register(ArcElement, Tooltip, Legend, DoughnutController);

type ReportBundle = {
  livestock: {
    total_animals: number;
    by_species: Array<{ species__name: string; count: number }>;
    by_status?: Array<{ status: string; count: number }>;
  };
  inventory: {
    low_stock_count: number;
    estimated_stock_value_xof: string;
    low_stock: Array<{
      code: string;
      name: string;
      quantity_on_hand: string;
      alert_threshold: string;
      unit: string;
    }>;
  };
  commercial: {
    purchase_requests_pending: number;
    customer_receivable_xof: string;
    supplier_payable_xof: string;
    sales_total_xof: string;
  };
  finance: {
    treasury_total_xof: string;
    payments_in_xof: string;
    payments_out_xof: string;
    overdue_tasks: number;
    accounts?: Array<{
      code: string;
      name: string;
      balance_xof: string;
    }>;
  };
};

type PeriodPreset = '7d' | 'month' | 'prev_month';

@Component({
  selector: 'app-owner-space',
  standalone: true,
  imports: [
    LabelPipe,
    NgIf,
    NgFor,
    RouterLink,
    DecimalPipe,
    PageHeaderComponent,
    StatCardComponent,
    LoadingStateComponent,
    EmptyStateComponent,
    IconComponent,
  ],
  templateUrl: './owner-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './owner-space.component.scss'],
})
export class OwnerSpaceComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly api = inject(FarmApiService);
  readonly auth = inject(AuthService);

  @ViewChild('speciesChart') chartRef?: ElementRef<HTMLCanvasElement>;
  private chart?: Chart;

  readonly loading = signal(true);
  readonly error = signal('');
  readonly report = signal<ReportBundle | null>(null);
  readonly periodSnap = signal<Record<string, unknown> | null>(null);
  readonly eggKpi = signal<EggKpi | null>(null);
  readonly lastReport = signal<OwnerPeriodicReport | null>(null);
  readonly periodPreset = signal<PeriodPreset>('month');
  readonly periodLabel = signal('');
  readonly reminderCount = signal(0);
  readonly overdueCount = signal(0);
  readonly openInvoices = signal<Invoice[]>([]);
  readonly updatedAt = signal('');

  ngOnInit(): void {
    if (!this.auth.activeFarmId()) {
      this.loading.set(false);
      this.error.set('Aucune ferme active.');
      return;
    }
    this.reload();
  }

  setPreset(preset: PeriodPreset): void {
    this.periodPreset.set(preset);
    this.loadPeriod();
  }

  private periodRange(): { from: string; to: string; label: string } {
    const today = new Date();
    const toIso = (d: Date) => d.toISOString().slice(0, 10);
    const preset = this.periodPreset();
    if (preset === '7d') {
      const from = new Date(today);
      from.setDate(from.getDate() - 6);
      return {
        from: toIso(from),
        to: toIso(today),
        label: '7 derniers jours',
      };
    }
    if (preset === 'prev_month') {
      const start = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const end = new Date(today.getFullYear(), today.getMonth(), 0);
      return {
        from: toIso(start),
        to: toIso(end),
        label: start.toLocaleString('fr-FR', { month: 'long', year: 'numeric' }),
      };
    }
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    return {
      from: toIso(start),
      to: toIso(today),
      label: 'Mois en cours',
    };
  }

  reload(): void {
    this.loading.set(true);
    forkJoin({
      report: this.api.reportsDashboard().pipe(catchError(() => of(null))),
      reminders: this.api
        .listHealthReminders()
        .pipe(catchError(() => of({ count: 0, results: [] }))),
      overdue: this.api
        .listTasks('OVERDUE')
        .pipe(catchError(() => of({ count: 0, results: [] as any[] }))),
      invoices: this.api
        .listInvoices()
        .pipe(catchError(() => of({ results: [] as Invoice[] }))),
      ownerReports: this.api.listOwnerReports().pipe(
        catchError(() => of({ results: [] as OwnerPeriodicReport[] }))
      ),
    }).subscribe({
      next: (res) => {
        if (!res.report) {
          this.error.set('Impossible de charger la vue propriétaire.');
          this.loading.set(false);
          return;
        }
        this.report.set(res.report as ReportBundle);
        this.reminderCount.set(
          res.reminders.count ?? res.reminders.results?.length ?? 0
        );
        this.overdueCount.set(
          res.overdue.count ?? res.overdue.results?.length ?? 0
        );
        this.openInvoices.set(
          (res.invoices.results || [])
            .filter((i) => ['ISSUED', 'PARTIALLY_PAID'].includes(i.status))
            .slice(0, 8)
        );
        const reports = Array.isArray(res.ownerReports)
          ? res.ownerReports
          : res.ownerReports.results || [];
        const submitted = reports
          .filter((r) => r.status === 'SUBMITTED')
          .sort((a, b) =>
            String(b.period_end).localeCompare(String(a.period_end))
          );
        this.lastReport.set(submitted[0] || null);
        this.updatedAt.set(new Date().toLocaleString('fr-FR'));
        this.loading.set(false);
        this.loadPeriod();
        queueMicrotask(() => this.renderChart());
      },
      error: () => {
        this.error.set('Impossible de charger la vue propriétaire.');
        this.loading.set(false);
      },
    });
  }

  loadPeriod(): void {
    const range = this.periodRange();
    this.periodLabel.set(range.label);
    this.api.ownerPeriod({ from: range.from, to: range.to }).subscribe({
      next: (snap) => this.periodSnap.set(snap),
      error: () => this.periodSnap.set(null),
    });
    this.api.eggKpi({ from: range.from, to: range.to }).subscribe({
      next: (k) => this.eggKpi.set(k),
      error: () => this.eggKpi.set(null),
    });
  }

  periodFinance(key: string): string {
    const fin = (this.periodSnap()?.['finance'] || {}) as Record<string, string>;
    return fin[key] ?? '0';
  }

  periodCommercial(key: string): string {
    const c = (this.periodSnap()?.['commercial'] || {}) as Record<string, string>;
    return c[key] ?? '0';
  }

  difficultiesExcerpt(): string {
    const d = this.lastReport()?.difficulties || '';
    if (!d) return '';
    return d.length > 160 ? d.slice(0, 157) + '…' : d;
  }

  downloadPdf(inv: Invoice): void {
    this.api.downloadInvoicePdf(inv.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `facture-${inv.number}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Export PDF impossible.'),
    });
  }

  ngAfterViewInit(): void {
    this.renderChart();
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }

  private renderChart(): void {
    const r = this.report();
    const canvas = this.chartRef?.nativeElement;
    if (!r || !canvas || !r.livestock.by_species.length) return;
    this.chart?.destroy();
    const labels = r.livestock.by_species.map((s) => s.species__name);
    const data = r.livestock.by_species.map((s) => s.count);
    const colors = ['#166534', '#22a06b', '#86efac', '#f59e0b', '#2563eb', '#a3a3a3'];
    this.chart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data,
            backgroundColor: labels.map((_, i) => colors[i % colors.length]),
            borderWidth: 0,
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.parsed}` },
          },
        },
      },
    });
  }

  statusLabel(s: string): string {
    const map: Record<string, string> = {
      ACTIVE: 'Actifs',
      SICK: 'Malades',
      QUARANTINE: 'Quarantaine',
      SOLD: 'Vendus',
      DEAD: 'Décédés',
      ARCHIVED: 'Archivés',
    };
    return map[s] || s;
  }
}
