import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  Animal,
  AnimalBatch,
  CashAccount,
  CatalogProduct,
  DeliveryNote,
  Invoice,
  Partner,
  SalesOrder,
  SalesQuote,
} from '../../core/models';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-sales',
  standalone: true,
  imports: [LabelPipe, TonePipe, NgFor, NgIf, ReactiveFormsModule, DecimalPipe, RouterLink],
  templateUrl: './sales.component.html',
  styleUrl: './sales.component.scss',
})
export class SalesComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly canManage = computed(() => this.auth.hasPermission('sales.manage'));
  readonly canPay = computed(() =>
    this.auth.hasPermission('payments.record')
  );

  readonly customers = signal<Partner[]>([]);
  readonly products = signal<CatalogProduct[]>([]);
  readonly animals = signal<Animal[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly quotes = signal<SalesQuote[]>([]);
  readonly orders = signal<SalesOrder[]>([]);
  readonly deliveries = signal<DeliveryNote[]>([]);
  readonly customerInvoices = signal<Invoice[]>([]);
  readonly accounts = signal<CashAccount[]>([]);
  readonly receivables = signal<Record<string, string>>({});
  readonly invoicedOrderIds = signal<Set<string>>(new Set());
  readonly payingInvoice = signal<Invoice | null>(null);
  readonly error = signal('');
  readonly message = signal('');

  readonly form = this.fb.nonNullable.group({
    customer: ['', Validators.required],
    product: [''],
    animal: [''],
    batch: [''],
    description: ['', Validators.required],
    quantity: ['1', Validators.required],
    unit: ['unité'],
    unit_price_xof: ['0', Validators.required],
    notes: [''],
  });

  readonly payForm = this.fb.nonNullable.group({
    amount_xof: ['', Validators.required],
    method: ['CASH', Validators.required],
    cash_account_id: [''],
    notes: [''],
  });

  ngOnInit(): void {
    this.reload();
    this.api.listPartners().subscribe({
      next: (res) => {
        const customers = res.results.filter((p) =>
          ['CLIENT', 'CLIENT_SUPPLIER'].includes(p.partner_type)
        );
        this.customers.set(customers);
        for (const c of customers) {
          this.api.partnerBalance(c.id).subscribe({
            next: (b) => {
              const map = { ...this.receivables() };
              map[c.id] = String(b['receivable_xof'] ?? '0');
              this.receivables.set(map);
            },
            error: () => undefined,
          });
        }
      },
    });
    this.api.listProducts().subscribe({
      next: (res) =>
        this.products.set(res.results.filter((p) => p.is_active !== false)),
      error: () => this.products.set([]),
    });
    this.api.listAnimals().subscribe({
      next: (res) =>
        this.animals.set(
          res.results.filter((a) =>
            ['ACTIVE', 'QUARANTINE'].includes(a.status)
          )
        ),
      error: () => this.animals.set([]),
    });
    this.api.listBatches().subscribe({
      next: (res) =>
        this.batches.set(
          (res.results || []).filter((b) => b.status === 'ACTIVE')
        ),
      error: () => this.batches.set([]),
    });
    this.api.listCashAccounts().subscribe({
      next: (res) => this.accounts.set(res.results),
      error: () => this.accounts.set([]),
    });
  }

  onProductPick(): void {
    const id = this.form.controls.product.value;
    const p = this.products().find((x) => x.id === id);
    if (!p) return;
    this.form.patchValue({
      description: p.name,
      unit: p.unit || 'unité',
      unit_price_xof: p.sale_price_xof || '0',
    });
  }

  onAnimalPick(): void {
    const id = this.form.controls.animal.value;
    const a = this.animals().find((x) => x.id === id);
    if (!a) return;
    this.form.patchValue({
      description: a.name
        ? `${a.internal_id} · ${a.name}`
        : a.internal_id,
      quantity: '1',
      unit: 'tête',
    });
  }

  onBatchPick(): void {
    const id = this.form.controls.batch.value;
    const b = this.batches().find((x) => x.id === id);
    if (!b) return;
    this.form.patchValue({
      description: `Lot ${b.code} — ${b.name}`,
      unit: 'tête',
    });
  }

  reload(): void {
    this.api.listSalesQuotes().subscribe({
      next: (res) => this.quotes.set(res.results),
      error: () => this.error.set('Chargement devis impossible.'),
    });
    this.api.listSalesOrders().subscribe({
      next: (res) => this.orders.set(res.results),
      error: () => this.error.set('Chargement commandes impossible.'),
    });
    this.api.listDeliveries().subscribe({
      next: (res) => this.deliveries.set(res.results),
      error: () => this.error.set('Chargement livraisons impossible.'),
    });
    this.api.listInvoices().subscribe({
      next: (res) => {
        const customerInv = res.results.filter(
          (i) => i.invoice_type === 'CUSTOMER'
        );
        this.customerInvoices.set(
          customerInv.filter((i) =>
            ['ISSUED', 'PARTIALLY_PAID'].includes(i.status)
          )
        );
        const ids = new Set(
          customerInv
            .filter((i) => i.sales_order != null && i.sales_order !== '')
            .map((i) => String(i.sales_order))
        );
        this.invoicedOrderIds.set(ids);
      },
    });
  }

  customerName(id: string): string {
    return this.customers().find((c) => c.id === id)?.name || id.slice(0, 8);
  }

  receivableOf(customerId: string): string {
    return this.receivables()[customerId] ?? '—';
  }

  orderNumber(id: string): string {
    return this.orders().find((o) => o.id === id)?.number || id.slice(0, 8);
  }

  createQuote(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.api
      .createSalesQuote({
        customer: v.customer,
        quoted_at: new Date().toISOString().slice(0, 10),
        status: 'SENT',
        notes: v.notes,
        items: [
          {
            product: v.product || null,
            animal: v.animal || null,
            batch: v.batch || null,
            description: v.description,
            quantity: v.quantity,
            unit: v.unit,
            unit_price_xof: v.unit_price_xof,
          },
        ],
      })
      .subscribe({
        next: (q) => {
          this.message.set(`Devis ${q.number} créé.`);
          this.form.patchValue({
            description: '',
            notes: '',
            product: '',
            animal: '',
            batch: '',
            quantity: '1',
          });
          this.reload();
        },
        error: (e) =>
          this.error.set(e?.error?.detail || 'Création devis impossible.'),
      });
  }

  convert(quote: SalesQuote): void {
    this.api.createSalesOrderFromQuote(quote.customer, quote.id).subscribe({
      next: (o) => {
        this.message.set(`Commande ${o.number} créée depuis ${quote.number}.`);
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Conversion refusée.'),
    });
  }

  deliver(order: SalesOrder): void {
    this.api.deliverSalesOrder(order.id).subscribe({
      next: (d) => {
        this.message.set(`Livraison ${d.number} confirmée.`);
        this.reload();
        this.api.listAnimals().subscribe({
          next: (res) =>
            this.animals.set(
              res.results.filter((a) =>
                ['ACTIVE', 'QUARANTINE'].includes(a.status)
              )
            ),
        });
        this.api.listBatches().subscribe({
          next: (res) =>
            this.batches.set(
              (res.results || []).filter((b) => b.status === 'ACTIVE')
            ),
        });
      },
      error: (e) => this.error.set(e?.error?.detail || 'Livraison refusée.'),
    });
  }

  invoice(order: SalesOrder): void {
    this.api.createInvoiceFromSalesOrder(order.id).subscribe({
      next: (inv) => {
        this.message.set(`Facture client ${inv.number} créée.`);
        this.reload();
        this.openPay(inv);
      },
      error: (e) => this.error.set(e?.error?.detail || 'Facturation refusée.'),
    });
  }

  openPay(invoice: Invoice): void {
    if (!this.canPay()) return;
    this.payingInvoice.set(invoice);
    this.payForm.reset({
      amount_xof: String(invoice.balance_due_xof),
      method: 'CASH',
      cash_account_id: this.accounts()[0]?.id ?? '',
      notes: '',
    });
  }

  cancelPay(): void {
    this.payingInvoice.set(null);
  }

  confirmPay(): void {
    const invoice = this.payingInvoice();
    if (!invoice || this.payForm.invalid) return;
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
          this.message.set(`Encaissement enregistré sur ${invoice.number}.`);
          this.payingInvoice.set(null);
          this.reload();
          const cust = invoice.partner;
          if (cust) {
            this.api.partnerBalance(cust).subscribe({
              next: (b) => {
                const map = { ...this.receivables() };
                map[cust] = String(b['receivable_xof'] ?? '0');
                this.receivables.set(map);
              },
            });
          }
        },
        error: (e) =>
          this.error.set(e?.error?.detail || 'Encaissement refusé.'),
      });
  }

  canConvert(quote: SalesQuote): boolean {
    return (
      this.canManage() &&
      !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(quote.status)
    );
  }

  canDeliver(order: SalesOrder): boolean {
    return (
      this.canManage() &&
      ['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(order.status)
    );
  }

  canInvoice(order: SalesOrder): boolean {
    return (
      this.canManage() &&
      order.status !== 'CANCELLED' &&
      !this.invoicedOrderIds().has(order.id)
    );
  }
}
