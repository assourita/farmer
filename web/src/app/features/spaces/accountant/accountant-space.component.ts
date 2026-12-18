import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  CashAccount,
  Invoice,
  Partner,
  PartnerBalance,
  Payment,
  TreasuryTransaction,
} from '../../../core/models';
import {
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';
import { CollectDrawerComponent } from '../../../shared/collect-drawer.component';
import { invoiceMessage, whatsappLink } from '../../../core/whatsapp';

@Component({
  selector: 'app-accountant-space',
  standalone: true,
  imports: [
    LabelPipe,
    NgIf,
    NgFor,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    DatePipe,
    IconComponent,
    KpiComponent,
    LoadingStateComponent,
    CollectDrawerComponent,
  ],
  templateUrl: './accountant-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './accountant-space.component.scss'],
})
export class AccountantSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly invoices = signal<Invoice[]>([]);
  readonly openInvoices = signal<Invoice[]>([]);
  readonly authorizedPayables = signal<Invoice[]>([]);
  readonly waitingAuth = signal<Invoice[]>([]);
  readonly payments = signal<Payment[]>([]);
  readonly accounts = signal<CashAccount[]>([]);
  readonly treasuryTx = signal<TreasuryTransaction[]>([]);
  readonly partnerRisks = signal<
    Array<{ name: string; receivable: string; payable: string }>
  >([]);
  readonly treasury = signal('0');
  readonly receivable = signal('0');
  readonly payable = signal('0');
  readonly busy = signal<string | null>(null);
  readonly payingId = signal<string | null>(null);
  readonly exportBusy = signal(false);
  readonly showExport = signal(false);
  readonly clientOpenCount = signal(0);
  /** Toutes les factures clients ouvertes, les plus en retard d'abord. */
  readonly clientOpen = signal<Invoice[]>([]);
  readonly overdueCount = computed(() => this.clientOpen().filter((i) => i.days_overdue).length);
  readonly overdueTotal = computed(() =>
    this.clientOpen()
      .filter((i) => i.days_overdue)
      .reduce((s, i) => s + Number(i.balance_due_xof || 0), 0)
  );
  readonly collectOpen = signal(false);
  readonly collectPartner = signal<string | null>(null);
  readonly supplierOpenCount = signal(0);
  readonly firstName = computed(
    () => this.auth.user()?.first_name || this.auth.user()?.username || ''
  );
  /** Factures fournisseurs : autorisées d'abord, puis bloquées chez le gérant. */
  readonly supplierRows = computed(() => [
    ...this.authorizedPayables(),
    ...this.waitingAuth(),
  ]);

  accountIcon(a: CashAccount): { icon: string; tone: string } {
    const t = (a.account_type || '').toUpperCase();
    if (t.includes('BANK')) return { icon: 'building', tone: 'blue' };
    if (t.includes('MOBILE')) return { icon: 'wallet', tone: 'amber' };
    return { icon: 'wallet', tone: '' };
  }

  readonly payForm = this.fb.nonNullable.group({
    amount_xof: ['', Validators.required],
    method: ['CASH', Validators.required],
    cash_account_id: [''],
    notes: [''],
  });

  readonly exportForm = this.fb.nonNullable.group({
    from: [AccountantSpaceComponent.monthStart()],
    to: [AccountantSpaceComponent.today()],
  });

  private static today(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private static monthStart(): string {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
  }

  ngOnInit(): void {
    if (!this.auth.activeFarmId()) {
      this.loading.set(false);
      this.error.set('Aucune ferme active.');
      return;
    }
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    forkJoin({
      invoices: this.api
        .listInvoices()
        .pipe(catchError(() => of({ results: [] as Invoice[] }))),
      payments: this.api
        .listPayments()
        .pipe(catchError(() => of({ results: [] as Payment[] }))),
      accounts: this.api
        .listCashAccounts()
        .pipe(catchError(() => of({ results: [] as CashAccount[] }))),
      txs: this.api
        .listTreasuryTransactions()
        .pipe(catchError(() => of({ results: [] as TreasuryTransaction[] }))),
      partners: this.api
        .listPartners()
        .pipe(catchError(() => of({ results: [] as Partner[] }))),
      report: this.api.reportsDashboard().pipe(catchError(() => of(null))),
    })
      .pipe(
        switchMap((res) => {
          const top = (res.partners.results || []).slice(0, 5);
          if (!top.length) {
            return of({ ...res, balances: [] as PartnerBalance[], names: [] as string[] });
          }
          return forkJoin(
            top.map((p) =>
              this.api.partnerBalance(p.id).pipe(
                catchError(() =>
                  of({
                    partner_id: p.id,
                    receivable_xof: '0',
                    payable_xof: '0',
                    customer_invoiced_xof: '0',
                    customer_paid_xof: '0',
                    supplier_invoiced_xof: '0',
                    supplier_paid_xof: '0',
                  } as PartnerBalance)
                )
              )
            )
          ).pipe(
            map((balances) => ({
              ...res,
              balances,
              names: top.map((p) => p.name),
            }))
          );
        })
      )
      .subscribe({
        next: (res) => {
          const all = res.invoices.results || [];
          this.invoices.set(all.slice(0, 8));
          const open = all.filter((i) =>
            ['ISSUED', 'PARTIALLY_PAID'].includes(i.status)
          );
          this.openInvoices.set(open.slice(0, 8));
          const clients = open
            .filter((i) => i.invoice_type !== 'SUPPLIER')
            .sort((a, b) => (b.days_overdue || 0) - (a.days_overdue || 0));
          this.clientOpen.set(clients);
          this.clientOpenCount.set(clients.length);
          this.supplierOpenCount.set(
            open.filter((i) => i.invoice_type === 'SUPPLIER').length
          );
          this.authorizedPayables.set(
            open
              .filter(
                (i) =>
                  i.invoice_type === 'SUPPLIER' && !!i.payment_authorized_at
              )
              .slice(0, 6)
          );
          this.waitingAuth.set(
            open
              .filter(
                (i) =>
                  i.invoice_type === 'SUPPLIER' && !i.payment_authorized_at
              )
              .slice(0, 6)
          );
          this.payments.set((res.payments.results || []).slice(0, 8));
          this.accounts.set(res.accounts.results || []);
          this.treasuryTx.set((res.txs.results || []).slice(0, 8));
          this.partnerRisks.set(
            (res.balances || [])
              .map((b, i) => ({
                name: res.names[i] || b.partner_id,
                receivable: b.receivable_xof,
                payable: b.payable_xof,
              }))
              .filter(
                (r) => Number(r.receivable) > 0 || Number(r.payable) > 0
              )
              .slice(0, 5)
          );
          const report = res.report as {
            finance?: { treasury_total_xof?: string };
            commercial?: {
              customer_receivable_xof?: string;
              supplier_payable_xof?: string;
            };
          } | null;
          if (report) {
            this.treasury.set(report.finance?.treasury_total_xof || '0');
            this.receivable.set(
              report.commercial?.customer_receivable_xof || '0'
            );
            this.payable.set(report.commercial?.supplier_payable_xof || '0');
          }
          this.loading.set(false);
        },
        error: () => {
          this.error.set('Chargement impossible.');
          this.loading.set(false);
        },
      });
  }

  openPay(inv: Invoice): void {
    this.payingId.set(inv.id);
    this.payForm.reset({
      amount_xof: String(inv.balance_due_xof || inv.total_xof),
      method: 'CASH',
      cash_account_id: this.accounts()[0]?.id ?? '',
      notes: '',
    });
  }

  cancelPay(): void {
    this.payingId.set(null);
  }

  confirmPay(inv: Invoice): void {
    if (this.payForm.invalid) return;
    const v = this.payForm.getRawValue();
    this.busy.set(inv.id);
    this.api
      .payInvoice(inv.id, {
        amount_xof: v.amount_xof,
        method: v.method,
        cash_account_id: v.cash_account_id || undefined,
        notes: v.notes || 'Paiement depuis espace comptable',
      })
      .subscribe({
        next: () => {
          this.msg.set(`Paiement enregistré pour ${inv.number}.`);
          this.busy.set(null);
          this.payingId.set(null);
          this.reload();
        },
        error: (err) => {
          this.msg.set(
            err?.error?.detail ||
              'Paiement refusé (autorisation gérant requise pour un décaissement).'
          );
          this.busy.set(null);
        },
      });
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
      error: () => this.msg.set('Export PDF impossible.'),
    });
  }

  downloadAccountingExport(): void {
    const { from, to } = this.exportForm.getRawValue();
    this.exportBusy.set(true);
    this.api.downloadAccountingExport({ from, to }).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `export-compta-${from}-${to}.csv`;
        a.click();
        URL.revokeObjectURL(url);
        this.msg.set('Export compta CSV téléchargé.');
        this.showExport.set(false);
        this.exportBusy.set(false);
      },
      error: () => {
        this.msg.set('Export compta impossible.');
        this.exportBusy.set(false);
      },
    });
  }

  canQuickPay(inv: Invoice): boolean {
    if (inv.invoice_type !== 'SUPPLIER') return true;
    return !!inv.payment_authorized_at;
  }

  receivableClients(): Invoice[] {
    return this.clientOpen().slice(0, 6);
  }

  openCollect(partnerId: string | null = null): void {
    this.collectPartner.set(partnerId);
    this.collectOpen.set(true);
  }

  remindLink(inv: Invoice): string {
    return whatsappLink(
      inv.partner_phone,
      invoiceMessage(inv, this.auth.activeFarm()?.name || 'La ferme')
    );
  }

  findInvoice(id: string): Invoice | undefined {
    return [...this.supplierRows(), ...this.openInvoices()].find((i) => i.id === id);
  }
}
