import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { RegionalFormatService } from '../../core/regional-format.service';

type ReportBundle = {
  livestock: {
    total_animals: number;
    poultry_count: number;
    by_species: Array<{ species__name: string; count: number }>;
    by_status: Array<{ status: string; count: number }>;
  };
  inventory: {
    items_count: number;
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
    sales_orders_count: number;
    sales_total_xof: string;
    purchase_requests_pending: number;
    customer_receivable_xof: string;
    supplier_payable_xof: string;
  };
  finance: {
    treasury_total_xof: string;
    payments_in_xof: string;
    payments_out_xof: string;
    overdue_tasks: number;
    accounts: Array<{
      code: string;
      name: string;
      account_type: string;
      balance_xof: string;
    }>;
  };
};

@Component({
  selector: 'app-reports',
  standalone: true,
  imports: [NgIf, NgFor, DecimalPipe, ReactiveFormsModule],
  templateUrl: './reports.component.html',
  styleUrl: './reports.component.scss',
})
export class ReportsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly regional = inject(RegionalFormatService);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  readonly data = signal<ReportBundle | null>(null);
  readonly exportBusy = signal(false);

  canExport(): boolean {
    return this.auth.hasPermission('finance.view');
  }

  readonly exportForm = this.fb.nonNullable.group({
    from: [ReportsComponent.monthStart()],
    to: [ReportsComponent.today()],
  });

  private static today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private static monthStart(): string {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1)
      .toISOString()
      .slice(0, 10);
  }

  ngOnInit(): void {
    this.api.reportsDashboard().subscribe({
      next: (res) => {
        this.data.set(res as ReportBundle);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger les rapports.');
        this.loading.set(false);
      },
    });
  }

  downloadAccountingExport(): void {
    if (!this.canExport()) return;
    const { from, to } = this.exportForm.getRawValue();
    this.exportBusy.set(true);
    this.message.set('');
    this.api.downloadAccountingExport({ from, to }).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `export-compta-${from}-${to}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        this.message.set('Export compta CSV téléchargé.');
        this.exportBusy.set(false);
      },
      error: () => {
        this.error.set('Export compta impossible.');
        this.exportBusy.set(false);
      },
    });
  }
}
