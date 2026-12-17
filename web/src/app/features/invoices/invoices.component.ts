import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { CashAccount, Invoice } from '../../core/models';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-invoices',
  standalone: true,
  imports: [LabelPipe, TonePipe, NgFor, NgIf, DecimalPipe, ReactiveFormsModule],
  templateUrl: './invoices.component.html',
  styleUrl: './invoices.component.scss',
})
export class InvoicesComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly invoices = signal<Invoice[]>([]);
  readonly accounts = signal<CashAccount[]>([]);
  readonly error = signal('');
  readonly message = signal('');
  readonly payingId = signal<string | null>(null);
  readonly canPayOut = computed(() => this.auth.canApproveFinancial());
  readonly canRecordPayment = computed(() =>
    this.auth.hasPermission('payments.record')
  );
  readonly canAuthorize = computed(() => this.auth.canApproveFinancial());

  readonly payForm = this.fb.nonNullable.group({
    amount_xof: ['', Validators.required],
    method: ['CASH', Validators.required],
    cash_account_id: [''],
    notes: [''],
  });

  ngOnInit(): void {
    this.reload();
    this.api.listCashAccounts().subscribe({
      next: (res) => this.accounts.set(res.results),
    });
  }

  reload(): void {
    this.api.listInvoices().subscribe({
      next: (res) => this.invoices.set(res.results),
      error: () => this.error.set('Chargement factures impossible.'),
    });
  }

  canPay(invoice: Invoice): boolean {
    const balance = Number(invoice.balance_due_xof || 0);
    if (
      balance <= 0 ||
      invoice.status === 'CANCELLED' ||
      invoice.status === 'PAID' ||
      !this.canRecordPayment()
    ) {
      return false;
    }
    if (invoice.invoice_type === 'SUPPLIER') {
      // Comptable : seulement si le gérant a autorisé (ou achat déjà approuvé côté API).
      return !!invoice.payment_authorized_at || this.canPayOut();
    }
    return true;
  }

  canAuthorizePayment(invoice: Invoice): boolean {
    const balance = Number(invoice.balance_due_xof || 0);
    return (
      this.canAuthorize() &&
      invoice.invoice_type === 'SUPPLIER' &&
      balance > 0 &&
      !invoice.payment_authorized_at &&
      invoice.status !== 'CANCELLED' &&
      invoice.status !== 'PAID'
    );
  }

  authorize(invoice: Invoice): void {
    this.api.authorizeInvoicePayment(invoice.id).subscribe({
      next: () => {
        this.message.set(`Paiement autorisé pour ${invoice.number}.`);
        this.reload();
      },
      error: (e) =>
        this.error.set(e?.error?.detail || 'Autorisation refusée.'),
    });
  }

  openPay(invoice: Invoice): void {
    this.payingId.set(invoice.id);
    this.payForm.reset({
      amount_xof: String(invoice.balance_due_xof),
      method: 'CASH',
      cash_account_id: this.accounts()[0]?.id ?? '',
      notes: '',
    });
  }

  cancelPay(): void {
    this.payingId.set(null);
  }

  confirmPay(invoice: Invoice): void {
    if (this.payForm.invalid) return;
    const v = this.payForm.getRawValue();
    this.api
      .payInvoice(invoice.id, {
        amount_xof: v.amount_xof,
        method: v.method,
        cash_account_id: v.cash_account_id || undefined,
        notes: v.notes,
      })
      .subscribe({
        next: () => {
          this.message.set(`Paiement enregistré sur ${invoice.number}.`);
          this.payingId.set(null);
          this.reload();
        },
        error: (e) =>
          this.error.set(e?.error?.detail || 'Paiement refusé.'),
      });
  }

  downloadPdf(invoice: Invoice): void {
    this.api.downloadInvoicePdf(invoice.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `facture-${invoice.number}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Export PDF impossible.'),
    });
  }

  typeLabel(type: string): string {
    return type === 'SUPPLIER' ? 'Fournisseur' : 'Client';
  }
}
