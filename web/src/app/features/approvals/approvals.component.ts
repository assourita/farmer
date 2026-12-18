import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { Invoice, PurchaseRequest } from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { IconComponent, PageHeaderComponent } from '../../shared';
import { LabelPipe } from '../../shared/label.pipe';

type Tab = 'todo' | 'approved' | 'rejected' | 'all';

/** Écran « File d’approbation » du gérant (maquette web gerant/approbations). */
@Component({
  selector: 'app-approvals',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DecimalPipe,
    DatePipe,
    FormsModule,
    RouterLink,
    IconComponent,
    PageHeaderComponent,
    LabelPipe,
  ],
  templateUrl: './approvals.component.html',
})
export class ApprovalsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  readonly auth = inject(AuthService);

  readonly canApprove = computed(() => this.auth.canApproveFinancial());
  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  readonly busy = signal(false);
  readonly tab = signal<Tab>('todo');
  readonly search = signal('');
  readonly category = signal('');
  readonly requests = signal<PurchaseRequest[]>([]);
  readonly invoices = signal<Invoice[]>([]);
  readonly selectedId = signal<string | null>(null);
  /** Solde total des comptes ; null si l'utilisateur n'y a pas accès. */
  readonly cash = signal<number | null>(null);
  private readonly toasts = toastSignals(this.message, this.error);
  comment = '';

  readonly counts = computed(() => {
    const r = this.requests();
    return {
      todo: r.filter((x) => x.status === 'PENDING_APPROVAL').length,
      approved: r.filter((x) => ['APPROVED', 'ORDERED'].includes(x.status)).length,
      rejected: r.filter((x) => x.status === 'REJECTED').length,
      all: r.length,
    };
  });

  readonly categories = computed(() =>
    [...new Set(this.requests().map((r) => r.category).filter(Boolean))].sort()
  );

  readonly rows = computed(() => {
    const t = this.tab();
    const q = this.search().trim().toLowerCase();
    const cat = this.category();
    return this.requests().filter((r) => {
      if (t === 'todo' && r.status !== 'PENDING_APPROVAL') return false;
      if (t === 'approved' && !['APPROVED', 'ORDERED'].includes(r.status)) return false;
      if (t === 'rejected' && r.status !== 'REJECTED') return false;
      if (cat && r.category !== cat) return false;
      if (!q) return true;
      return [r.number, r.notes, r.requested_by_name, r.supplier_name]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  });

  readonly selected = computed(
    () =>
      this.rows().find((r) => r.id === this.selectedId()) || this.rows()[0] || null
  );

  /** Factures fournisseurs dont le paiement attend l’autorisation du gérant. */
  readonly invoicesToAuthorize = computed(() =>
    this.invoices().filter(
      (i) =>
        i.invoice_type === 'SUPPLIER' &&
        !i.payment_authorized_at &&
        Number(i.balance_due_xof || 0) > 0 &&
        !['CANCELLED', 'PAID'].includes(i.status)
    )
  );

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    forkJoin({
      requests: this.api
        .listPurchaseRequests()
        .pipe(catchError(() => of({ results: [] as PurchaseRequest[] }))),
      invoices: this.api
        .listInvoices()
        .pipe(catchError(() => of({ results: [] as Invoice[] }))),
      accounts: this.api.listCashAccounts().pipe(catchError(() => of(null))),
    }).subscribe({
      next: (res) => {
        this.requests.set(res.requests.results || []);
        this.invoices.set(res.invoices.results || []);
        this.cash.set(
          res.accounts &&
            res.accounts.results.reduce((sum, a) => sum + Number(a.balance_xof || 0), 0)
        );
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Chargement des demandes impossible.');
        this.loading.set(false);
      },
    });
  }

  cashAfter(r: PurchaseRequest): number | null {
    const cash = this.cash();
    return cash === null ? null : cash - Number(r.total_estimated_xof || 0);
  }

  setTab(t: Tab): void {
    this.tab.set(t);
    this.selectedId.set(null);
  }

  select(r: PurchaseRequest): void {
    this.selectedId.set(r.id);
    this.comment = '';
  }

  statusTone(status: string): string {
    if (status === 'PENDING_APPROVAL') return 'amber';
    if (status === 'REJECTED') return 'red';
    if (status === 'DRAFT') return 'grey';
    return '';
  }

  approve(r: PurchaseRequest): void {
    if (!this.canApprove() || this.busy()) return;
    this.busy.set(true);
    this.api.approvePurchaseRequest(r.id).subscribe({
      next: () => {
        this.message.set(`Demande ${r.number} approuvée.`);
        this.busy.set(false);
        this.selectedId.set(null);
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.detail || 'Approbation impossible.');
        this.busy.set(false);
      },
    });
  }

  reject(r: PurchaseRequest): void {
    if (!this.canApprove() || this.busy()) return;
    const reason = this.comment.trim() || 'Rejeté depuis la file d’approbation';
    this.busy.set(true);
    this.api.rejectPurchaseRequest(r.id, reason).subscribe({
      next: () => {
        this.message.set(`Demande ${r.number} rejetée.`);
        this.busy.set(false);
        this.selectedId.set(null);
        this.comment = '';
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.detail || 'Rejet impossible.');
        this.busy.set(false);
      },
    });
  }

  authorize(inv: Invoice): void {
    if (!this.canApprove() || this.busy()) return;
    this.busy.set(true);
    this.api.authorizeInvoicePayment(inv.id).subscribe({
      next: () => {
        this.message.set(`Paiement autorisé pour ${inv.number}.`);
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(err?.error?.detail || 'Autorisation impossible.');
        this.busy.set(false);
      },
    });
  }
}
