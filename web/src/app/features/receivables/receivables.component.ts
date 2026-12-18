import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { downloadCsv, toCsv } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { Invoice } from '../../core/models';
import { CollectDrawerComponent } from '../../shared/collect-drawer.component';
import { IconComponent } from '../../shared/icon.component';

/** Solde ouvert d'un partenaire, calculé à partir de ses factures non soldées. */
type Balance = {
  partnerId: string;
  name: string;
  invoices: number;
  due: number;
  overdue: number;
};

const DAY = 24 * 3600 * 1000;

@Component({
  selector: 'app-receivables',
  standalone: true,
  imports: [NgFor, NgIf, DecimalPipe, RouterLink, IconComponent, CollectDrawerComponent],
  templateUrl: './receivables.component.html',
  styleUrl: './receivables.component.scss',
})
export class ReceivablesComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);

  readonly invoices = signal<Invoice[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly collectFor = signal<string | null>(null);
  readonly collecting = signal(false);
  readonly canCollect = computed(() => this.auth.hasPermission('payments.record'));

  readonly customers = computed(() => this.group('CUSTOMER'));
  readonly suppliers = computed(() => this.group('SUPPLIER'));
  readonly receivable = computed(() => this.sum(this.customers(), 'due'));
  readonly payable = computed(() => this.sum(this.suppliers(), 'due'));
  readonly overdue = computed(() =>
    this.invoices().filter((i) => i.invoice_type === 'CUSTOMER' && (i.days_overdue ?? 0) > 0)
  );
  readonly overdueAmount = computed(() =>
    this.overdue().reduce((s, i) => s + Number(i.balance_due_xof || 0), 0)
  );
  /** Factures (clients et fournisseurs) à échéance dans les 7 prochains jours. */
  readonly dueSoon = computed(() => {
    const now = Date.now();
    return this.invoices()
      .filter((i) => {
        if (!i.due_at) return false;
        const due = new Date(i.due_at).getTime();
        return due >= now - DAY && due <= now + 7 * DAY;
      })
      .reduce((s, i) => s + Number(i.balance_due_xof || 0), 0);
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.api.openInvoices().subscribe({
      next: (res) => {
        this.invoices.set(
          res.results.filter(
            (i) => Number(i.balance_due_xof) > 0 && !['PAID', 'CANCELLED', 'DRAFT'].includes(i.status)
          )
        );
        this.loading.set(false);
        this.failed.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  collect(partnerId: string | null): void {
    this.collectFor.set(partnerId);
    this.collecting.set(true);
  }

  collected(): void {
    this.collecting.set(false);
    this.reload();
  }

  export(): void {
    const rows = [
      ...this.customers().map((b) => ({ ...b, kind: 'Client' })),
      ...this.suppliers().map((b) => ({ ...b, kind: 'Fournisseur' })),
    ];
    downloadCsv(
      'creances-dettes',
      toCsv(
        [
          { title: 'Type', value: (r) => r.kind },
          { title: 'Partenaire', value: (r) => r.name },
          { title: 'Factures ouvertes', value: (r) => r.invoices },
          { title: 'Solde (FCFA)', value: (r) => r.due },
          { title: 'Dont en retard (FCFA)', value: (r) => r.overdue },
        ],
        rows
      )
    );
  }

  private group(type: 'CUSTOMER' | 'SUPPLIER'): Balance[] {
    const map = new Map<string, Balance>();
    for (const inv of this.invoices()) {
      if (inv.invoice_type !== type) continue;
      const row = map.get(inv.partner) ?? {
        partnerId: inv.partner,
        name: inv.partner_name || 'Partenaire',
        invoices: 0,
        due: 0,
        overdue: 0,
      };
      const due = Number(inv.balance_due_xof || 0);
      row.invoices += 1;
      row.due += due;
      if ((inv.days_overdue ?? 0) > 0) row.overdue += due;
      map.set(inv.partner, row);
    }
    return [...map.values()].sort((a, b) => b.due - a.due);
  }

  private sum(rows: Balance[], key: 'due' | 'overdue'): number {
    return rows.reduce((s, r) => s + r[key], 0);
  }
}
