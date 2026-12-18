import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { CashAccount, Invoice } from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { invoiceMessage, whatsappLink } from '../../core/whatsapp';
import { DrawerComponent } from '../../shared/drawer.component';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';
import { ListToolsComponent } from '../../shared/list-tools.component';
import { PagerComponent } from '../../shared/pager.component';

@Component({
  selector: 'app-invoices',
  standalone: true,
  imports: [
    LabelPipe,
    TonePipe,
    NgFor,
    NgIf,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    DrawerComponent,
    ListToolsComponent,
    PagerComponent,
  ],
  templateUrl: './invoices.component.html',
  styleUrl: './invoices.component.scss',
})
export class InvoicesComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly label = new LabelPipe();

  readonly invoices = new ListStore<Invoice>((q) => this.api.list('invoices', q));

  /** Message WhatsApp prérempli : envoi de la facture ou relance si elle est échue. */
  whatsapp(i: Invoice): string {
    return whatsappLink(i.partner_phone, invoiceMessage(i, this.auth.activeFarm()?.name || 'La ferme'));
  }
  readonly accounts = signal<CashAccount[]>([]);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);
  readonly paying = signal<Invoice | null>(null);
  readonly saving = signal(false);
  readonly statuses = ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED'];

  readonly columns: CsvColumn<Invoice>[] = [
    { title: 'N°', value: (i) => i.number },
    { title: 'Type', value: (i) => this.label.transform(i.invoice_type) },
    { title: 'Partenaire', value: (i) => i.partner_name },
    { title: 'Date', value: (i) => i.issued_at },
    { title: 'Échéance', value: (i) => i.due_at },
    { title: 'Statut', value: (i) => this.label.transform(i.status, 'f') },
    { title: 'Total (FCFA)', value: (i) => i.total_xof },
    { title: 'Payé (FCFA)', value: (i) => i.amount_paid_xof },
    { title: 'Reste (FCFA)', value: (i) => i.balance_due_xof },
  ];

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
    this.invoices.reload();
    this.api.listCashAccounts().subscribe({
      next: (res) => this.accounts.set(res.results),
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
        this.invoices.reload();
      },
      error: (e) =>
        this.error.set(e?.error?.detail || 'Autorisation refusée.'),
    });
  }

  openPay(invoice: Invoice): void {
    this.paying.set(invoice);
    this.payForm.reset({
      amount_xof: String(invoice.balance_due_xof),
      method: 'CASH',
      cash_account_id: this.accounts()[0]?.id ?? '',
      notes: '',
    });
  }

  confirmPay(invoice: Invoice): void {
    if (this.payForm.invalid || this.saving()) return;
    this.saving.set(true);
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
          this.saving.set(false);
          this.paying.set(null);
          this.invoices.reload();
        },
        error: (e) => {
          this.saving.set(false);
          this.error.set(e?.error?.detail || 'Paiement refusé.');
        },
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
}
