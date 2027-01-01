import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import { EggKpi, Invoice, MilkKpi, OwnerPeriodicReport, Payment, PurchaseRequest } from '../../../core/models';
import { Mission, OperationsApiService, SpendingRequest } from '../../../core/operations-api.service';
import {
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
  WeekBarsComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';


type ReportBundle = {
  livestock: {
    total_animals: number;
    poultry_count: number;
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

import { GettingStartedComponent } from '../../../shared/getting-started.component';
@Component({
  selector: 'app-owner-space',
  standalone: true,
  imports: [GettingStartedComponent, 
    LabelPipe,
    NgIf,
    NgFor,
    RouterLink,
    DecimalPipe,
    DatePipe,
    LoadingStateComponent,
    IconComponent,
    KpiComponent,
    WeekBarsComponent,
  ],
  templateUrl: './owner-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './owner-space.component.scss'],
})
export class OwnerSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly ops = inject(OperationsApiService);
  readonly auth = inject(AuthService);
  readonly missions = signal<Mission[]>([]);
  private readonly requests = signal<PurchaseRequest[]>([]);
  private readonly spending = signal<SpendingRequest[]>([]);
  private readonly supplierInvoices = signal<Invoice[]>([]);
  /** Achats, dépenses et factures qui attendent l’accord du propriétaire. */
  readonly approvals = computed(() => [
    ...this.spending().map((s) => ({
      icon: s.kind === 'EXPENSE' ? 'wallet' : 'users',
      title: s.label || s.kind_label,
      detail: `${s.kind_label} · ${s.requested_by_name}`,
      amount: Number(s.amount_xof),
    })),
    ...this.requests().map((r) => ({
      icon: 'shopping-cart',
      title: r.notes || r.items?.[0]?.description || r.number,
      detail: `Achat · ${r.requested_by_name || r.number}`,
      amount: Number(r.total_estimated_xof || 0),
    })),
    ...this.supplierInvoices().map((i) => ({
      icon: 'file-text',
      title: i.partner_name || i.number,
      detail: `Facture ${i.number}`,
      amount: Number(i.balance_due_xof || 0),
    })),
  ]);
  readonly toApprove = computed(() => this.approvals().length);


  readonly loading = signal(true);
  readonly error = signal('');
  readonly report = signal<ReportBundle | null>(null);
  readonly periodSnap = signal<Record<string, unknown> | null>(null);
  readonly eggKpi = signal<EggKpi | null>(null);
  readonly milkKpi = signal<MilkKpi | null>(null);
  readonly lastReport = signal<OwnerPeriodicReport | null>(null);
  readonly periodPreset = signal<PeriodPreset>('month');
  readonly periodLabel = signal('');
  readonly reminderCount = signal(0);
  readonly overdueCount = signal(0);
  readonly openInvoices = signal<Invoice[]>([]);
  readonly updatedAt = signal('');
  readonly payments = signal<Payment[]>([]);
  readonly ownerReports = signal<OwnerPeriodicReport[]>([]);
  readonly invoiceCount = signal(0);
  readonly firstName = computed(
    () => this.auth.user()?.first_name || this.auth.user()?.username || ''
  );
  readonly todayLabel = new Date().toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  /** Résultat de la période = recettes − dépenses (snapshot propriétaire). */
  readonly periodResult = computed(
    () => Number(this.periodFinance('recettes_xof')) - Number(this.periodFinance('depenses_xof'))
  );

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

  private loadOperations(): void {
    this.ops
      .missions({ page_size: 10 })
      .pipe(catchError(() => of({ results: [] as Mission[] })))
      .subscribe((res) => this.missions.set(res.results));
    this.ops
      .spending({ status: 'PENDING' })
      .pipe(catchError(() => of({ results: [] as SpendingRequest[] })))
      .subscribe((res) => this.spending.set(res.results));
    this.api
      .listPurchaseRequests()
      .pipe(catchError(() => of({ results: [] as PurchaseRequest[] })))
      .subscribe((res) =>
        this.requests.set(res.results.filter((r) => r.status === 'PENDING_APPROVAL'))
      );
  }

  reload(): void {
    this.loadOperations();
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
      payments: this.api
        .listPayments()
        .pipe(catchError(() => of({ results: [] as Payment[] }))),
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
        const open = (res.invoices.results || []).filter((i) =>
          ['ISSUED', 'PARTIALLY_PAID'].includes(i.status)
        );
        this.supplierInvoices.set(
          open.filter((i) => i.invoice_type === 'SUPPLIER' && !i.payment_authorized_at)
        );
        this.invoiceCount.set(
          open.filter((i) => i.invoice_type === 'CUSTOMER').length
        );
        this.openInvoices.set(open.slice(0, 8));
        this.payments.set(res.payments.results || []);
        const reports = Array.isArray(res.ownerReports)
          ? res.ownerReports
          : res.ownerReports.results || [];
        const submitted = reports
          .filter((r) => r.status === 'SUBMITTED')
          .sort((a, b) =>
            String(b.period_end).localeCompare(String(a.period_end))
          );
        this.lastReport.set(submitted[0] || null);
        this.ownerReports.set(
          [...reports]
            .sort((a, b) => String(b.period_end).localeCompare(String(a.period_end)))
            .slice(0, 4)
        );
        this.updatedAt.set(new Date().toLocaleString('fr-FR'));
        this.loading.set(false);
        this.loadPeriod();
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
    this.api.milkKpi({ from: range.from, to: range.to }).subscribe({
      next: (k) => this.milkKpi.set(k),
      error: () => this.milkKpi.set(null),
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
