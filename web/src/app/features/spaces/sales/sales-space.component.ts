import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, LowerCasePipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  Animal,
  AnimalBatch,
  CashAccount,
  CatalogProduct,
  FarmTask,
  InventoryItem,
  Invoice,
  Partner,
  Payment,
  SalesOrder,
  SalesQuote,
} from '../../../core/models';
import {
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
  WeekBarsComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';
import { QuickSaleDrawerComponent } from '../../../shared/quick-sale-drawer.component';
import { ClientCardDrawerComponent } from '../../../shared/client-card-drawer.component';
import { invoiceMessage, whatsappLink } from '../../../core/whatsapp';
import { CatalogEntry } from '../../../core/models';

@Component({
  selector: 'app-sales-space',
  standalone: true,
  imports: [
    LabelPipe,
    NgIf,
    NgFor,
    DecimalPipe,
    LowerCasePipe,
    RouterLink,
    ReactiveFormsModule,
    IconComponent,
    KpiComponent,
    LoadingStateComponent,
    WeekBarsComponent,
    QuickSaleDrawerComponent,
    ClientCardDrawerComponent,
  ],
  templateUrl: './sales-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './sales-space.component.scss'],
})
export class SalesSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly partners = signal<Partner[]>([]);
  readonly customers = signal<Partner[]>([]);
  readonly products = signal<CatalogProduct[]>([]);
  readonly animals = signal<Animal[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly accounts = signal<CashAccount[]>([]);
  readonly orders = signal<SalesOrder[]>([]);
  readonly deliverable = signal<SalesOrder[]>([]);
  readonly quotes = signal<SalesQuote[]>([]);
  readonly lowStock = signal<InventoryItem[]>([]);
  /** Produits vendables avec leur stock réel. */
  readonly sellable = signal<CatalogEntry[]>([]);
  readonly saleOpen = signal(false);
  readonly saleCustomer = signal<string | null>(null);
  readonly cardOpen = signal(false);
  readonly cardPartner = signal<string | null>(null);

  openSale(customerId: string | null = null): void {
    this.cardOpen.set(false);
    this.saleCustomer.set(customerId);
    this.saleOpen.set(true);
  }

  openCard(partnerId: string): void {
    this.cardPartner.set(partnerId);
    this.cardOpen.set(true);
  }

  sendLink(inv: Invoice): string {
    const phone = inv.partner_phone || this.customers().find((c) => c.id === inv.partner)?.phone;
    return whatsappLink(phone, invoiceMessage(inv, this.auth.activeFarm()?.name || 'La ferme'));
  }

  private loadSellable(): void {
    this.api.salesCatalog().subscribe({
      next: (c) => this.sellable.set(c.products.slice(0, 6)),
      error: () => this.sellable.set([]),
    });
  }
  readonly openInvoices = signal<Invoice[]>([]);
  readonly tasks = signal<FarmTask[]>([]);
  readonly salesTotal = signal('0');
  readonly receivable = signal('0');
  readonly busy = signal<string | null>(null);
  readonly payingInvoice = signal<Invoice | null>(null);
  private partnerById = new Map<string, string>();
  readonly form = signal<'' | 'partner' | 'quote'>('');
  readonly payments = signal<Payment[]>([]);
  readonly ordersInProgress = signal(0);
  readonly firstName = computed(
    () => this.auth.user()?.first_name || this.auth.user()?.username || ''
  );
  /** Pipeline : devis ouverts puis commandes à livrer / facturer. */
  readonly pipeline = computed(() => [
    ...this.quotes().map((q) => ({ kind: 'quote' as const, quote: q, order: null, id: q.id, number: q.number, customer: q.customer, total: q.total_xof })),
    ...this.deliverable().map((o) => ({ kind: 'order' as const, quote: null, order: o, id: o.id, number: o.number, customer: o.customer, total: o.total_xof })),
  ]);

  readonly partnerForm = this.fb.nonNullable.group({
    name: ['', Validators.required],
    partner_type: ['CLIENT'],
    phone: [''],
  });

  readonly quoteForm = this.fb.nonNullable.group({
    customer: ['', Validators.required],
    product: [''],
    animal: [''],
    batch: [''],
    description: ['', Validators.required],
    quantity: ['1', Validators.required],
    unit: ['unité'],
    unit_price_xof: ['0', Validators.required],
  });

  readonly payForm = this.fb.nonNullable.group({
    amount_xof: ['', Validators.required],
    method: ['CASH', Validators.required],
    cash_account_id: [''],
    notes: [''],
  });

  ngOnInit(): void {
    if (!this.auth.activeFarmId()) {
      this.loading.set(false);
      this.error.set('Aucune ferme active.');
      return;
    }
    this.reload();
  }

  reload(): void {
    this.loadSellable();
    this.loading.set(true);
    forkJoin({
      partners: this.api
        .listPartners()
        .pipe(catchError(() => of({ results: [] as Partner[] }))),
      products: this.api
        .listProducts()
        .pipe(catchError(() => of({ results: [] as CatalogProduct[] }))),
      animals: this.api
        .listAnimals()
        .pipe(catchError(() => of({ results: [] as Animal[], count: 0 }))),
      batches: this.api
        .listBatches()
        .pipe(catchError(() => of({ results: [] as AnimalBatch[] }))),
      accounts: this.api
        .listCashAccounts()
        .pipe(catchError(() => of({ results: [] as CashAccount[] }))),
      orders: this.api
        .listSalesOrders()
        .pipe(catchError(() => of({ results: [] as SalesOrder[] }))),
      quotes: this.api
        .listSalesQuotes()
        .pipe(catchError(() => of({ results: [] as SalesQuote[] }))),
      low: this.api
        .lowStock()
        .pipe(catchError(() => of({ results: [] as InventoryItem[] }))),
      invoices: this.api
        .listInvoices()
        .pipe(catchError(() => of({ results: [] as Invoice[] }))),
      tasks: this.api
        .listTasks('TODO')
        .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
      report: this.api.reportsDashboard().pipe(catchError(() => of(null))),
      payments: this.api
        .listPayments()
        .pipe(catchError(() => of({ results: [] as Payment[] }))),
    }).subscribe({
      next: (res) => {
        const partners = res.partners.results || [];
        this.partnerById = new Map(partners.map((p) => [p.id, p.name]));
        this.partners.set(partners.slice(0, 8));
        this.customers.set(
          partners.filter((p) =>
            ['CLIENT', 'CLIENT_SUPPLIER'].includes(p.partner_type)
          )
        );
        this.products.set(
          (res.products.results || []).filter((p) => p.is_active !== false)
        );
        this.animals.set(
          (res.animals.results || []).filter((a) =>
            ['ACTIVE', 'QUARANTINE'].includes(a.status)
          )
        );
        this.batches.set(
          (res.batches.results || []).filter((b) => b.status === 'ACTIVE')
        );
        this.accounts.set(res.accounts.results || []);
        this.openInvoices.set(
          (res.invoices.results || [])
            .filter(
              (i) =>
                i.invoice_type !== 'SUPPLIER' &&
                ['ISSUED', 'PARTIALLY_PAID'].includes(i.status)
            )
            .slice(0, 6)
        );
        this.tasks.set((res.tasks.results || []).slice(0, 5));
        const orders = res.orders.results || [];
        this.orders.set(orders.slice(0, 8));
        this.ordersInProgress.set(
          orders.filter((o) => !['DELIVERED', 'INVOICED', 'CANCELLED', 'CLOSED'].includes(o.status)).length
        );
        this.payments.set(
          (res.payments.results || []).filter((p) => p.direction === 'INBOUND')
        );
        this.deliverable.set(
          orders
            .filter((o) =>
              ['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(o.status)
            )
            .slice(0, 6)
        );
        this.quotes.set(
          (res.quotes.results || [])
            .filter((q) => !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status))
            .slice(0, 6)
        );
        this.lowStock.set((res.low.results || []).slice(0, 5));
        const report = res.report as {
          commercial?: {
            sales_total_xof?: string;
            customer_receivable_xof?: string;
          };
        } | null;
        if (report?.commercial) {
          this.salesTotal.set(report.commercial.sales_total_xof || '0');
          this.receivable.set(report.commercial.customer_receivable_xof || '0');
        }
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Chargement impossible.');
        this.loading.set(false);
      },
    });
  }

  onProductPick(): void {
    const id = this.quoteForm.controls.product.value;
    const p = this.products().find((x) => x.id === id);
    if (!p) return;
    this.quoteForm.patchValue({
      description: p.name,
      unit: p.unit || 'unité',
      unit_price_xof: p.sale_price_xof || '0',
    });
  }

  onAnimalPick(): void {
    const id = this.quoteForm.controls.animal.value;
    const a = this.animals().find((x) => x.id === id);
    if (!a) return;
    this.quoteForm.patchValue({
      description: a.name ? `${a.internal_id} · ${a.name}` : a.internal_id,
      quantity: '1',
      unit: 'tête',
    });
  }

  onBatchPick(): void {
    const id = this.quoteForm.controls.batch.value;
    const b = this.batches().find((x) => x.id === id);
    if (!b) return;
    this.quoteForm.patchValue({
      description: `Lot ${b.code} — ${b.name}`,
      unit: 'tête',
    });
  }

  createPartner(): void {
    if (this.partnerForm.invalid) return;
    const v = this.partnerForm.getRawValue();
    this.api.createPartner(v).subscribe({
      next: () => {
        this.msg.set(`Client « ${v.name} » créé.`);
        this.partnerForm.patchValue({ name: '', phone: '' });
        this.form.set('');
        this.reload();
      },
      error: (err) =>
        this.msg.set(err?.error?.detail || 'Création impossible.'),
    });
  }

  createQuote(): void {
    if (this.quoteForm.invalid) return;
    const v = this.quoteForm.getRawValue();
    this.api
      .createSalesQuote({
        customer: v.customer,
        quoted_at: new Date().toISOString().slice(0, 10),
        status: 'SENT',
        notes: '',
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
          this.msg.set(`Devis ${q.number} créé.`);
          this.form.set('');
          this.quoteForm.patchValue({
            description: '',
            unit_price_xof: '0',
            product: '',
            animal: '',
            batch: '',
            quantity: '1',
          });
          this.reload();
        },
        error: (e) =>
          this.msg.set(e?.error?.detail || 'Création devis impossible.'),
      });
  }

  convert(quote: SalesQuote): void {
    this.busy.set(quote.id);
    this.api.createSalesOrderFromQuote(quote.customer, quote.id).subscribe({
      next: (o) => {
        this.msg.set(`Commande ${o.number} créée.`);
        this.busy.set(null);
        this.reload();
      },
      error: (e) => {
        this.msg.set(e?.error?.detail || 'Conversion refusée.');
        this.busy.set(null);
      },
    });
  }

  deliver(order: SalesOrder): void {
    this.busy.set(order.id);
    this.api.deliverSalesOrder(order.id).subscribe({
      next: (d) => {
        this.msg.set(`Livraison ${d.number} confirmée.`);
        this.busy.set(null);
        this.reload();
      },
      error: (e) => {
        this.msg.set(e?.error?.detail || 'Livraison refusée.');
        this.busy.set(null);
      },
    });
  }

  invoice(order: SalesOrder): void {
    this.busy.set(order.id);
    this.api.createInvoiceFromSalesOrder(order.id).subscribe({
      next: (inv) => {
        this.msg.set(`Facture ${inv.number} créée.`);
        this.busy.set(null);
        this.reload();
        this.openPay(inv);
      },
      error: (e) => {
        this.msg.set(e?.error?.detail || 'Facturation refusée.');
        this.busy.set(null);
      },
    });
  }

  openPay(inv: Invoice): void {
    this.payingInvoice.set(inv);
    this.payForm.reset({
      amount_xof: String(inv.balance_due_xof),
      method: 'CASH',
      cash_account_id: this.accounts()[0]?.id ?? '',
      notes: '',
    });
  }

  cancelPay(): void {
    this.payingInvoice.set(null);
  }

  confirmPay(): void {
    const inv = this.payingInvoice();
    if (!inv || this.payForm.invalid) return;
    const v = this.payForm.getRawValue();
    this.busy.set(inv.id);
    this.api
      .payInvoice(inv.id, {
        amount_xof: v.amount_xof,
        method: v.method,
        cash_account_id: v.cash_account_id || undefined,
        notes: v.notes,
      })
      .subscribe({
        next: () => {
          this.msg.set(`Encaissement sur ${inv.number}.`);
          this.payingInvoice.set(null);
          this.busy.set(null);
          this.reload();
        },
        error: (e) => {
          this.msg.set(e?.error?.detail || 'Encaissement refusé.');
          this.busy.set(null);
        },
      });
  }

  partnerName(id: string | null | undefined): string {
    if (!id) return '—';
    return this.partnerById.get(id) || id.slice(0, 8);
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

  completeTask(task: FarmTask): void {
    this.busy.set(task.id);
    this.api.updateTaskStatus(task.id, 'COMPLETED').subscribe({
      next: () => {
        this.msg.set(`Tâche terminée : ${task.title}`);
        this.busy.set(null);
        this.reload();
      },
      error: () => {
        this.msg.set('Action impossible.');
        this.busy.set(null);
      },
    });
  }
}
