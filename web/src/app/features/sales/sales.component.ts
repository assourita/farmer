import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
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
import { ToastService } from '../../core/toast.service';
import {
  DrawerComponent,
  IconComponent,
  LabelPipe,
  ListToolsComponent,
  PagerComponent,
  TonePipe,
} from '../../shared';

type Tab = 'quotes' | 'orders' | 'deliveries' | 'invoices';

import { QuickSaleDrawerComponent } from '../../shared/quick-sale-drawer.component';

@Component({
  selector: 'app-sales',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    DrawerComponent,
    IconComponent,
    LabelPipe,
    TonePipe,
    ListToolsComponent,
    PagerComponent,
    QuickSaleDrawerComponent,
  ],
  templateUrl: './sales.component.html',
})
export class SalesComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  readonly canManage = computed(() => this.auth.hasPermission('sales.manage'));
  readonly canPay = computed(() => this.auth.hasPermission('payments.record'));

  readonly quotes = new ListStore<SalesQuote>((q) => this.api.list('sales/quotes', q));
  readonly quickSale = signal(false);

  /** Après une vente rapide : ouvrir les factures, où elle apparaît en premier. */
  afterQuickSale(): void {
    this.show('invoices');
    this.invoices.reload();
  }

  readonly orders = new ListStore<SalesOrder>((q) => this.api.list('sales/orders', q));
  readonly deliveries = new ListStore<DeliveryNote>((q) => this.api.list('deliveries', q));
  readonly invoices = new ListStore<Invoice>((q) =>
    this.api.list('invoices', { ...q, invoice_type: 'CUSTOMER' })
  );

  readonly tab = signal<Tab>('orders');
  readonly tabs: Array<{ code: Tab; label: string }> = [
    { code: 'quotes', label: 'Devis' },
    { code: 'orders', label: 'Commandes' },
    { code: 'deliveries', label: 'Livraisons' },
    { code: 'invoices', label: 'Factures clients' },
  ];

  readonly customers = signal<Partner[]>([]);
  readonly products = signal<CatalogProduct[]>([]);
  readonly animals = signal<Animal[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly accounts = signal<CashAccount[]>([]);
  readonly adding = signal(false);
  readonly paying = signal<Invoice | null>(null);
  readonly busy = signal('');

  readonly quoteColumns: CsvColumn<SalesQuote>[] = [
    { title: 'N°', value: (q) => q.number },
    { title: 'Client', value: (q) => q.customer_name },
    { title: 'Date', value: (q) => q.quoted_at },
    { title: 'Total (FCFA)', value: (q) => q.total_xof },
  ];
  readonly orderColumns: CsvColumn<SalesOrder>[] = [
    { title: 'N°', value: (o) => o.number },
    { title: 'Client', value: (o) => o.customer_name },
    { title: 'Date', value: (o) => o.ordered_at },
    { title: 'Total (FCFA)', value: (o) => o.total_xof },
    { title: 'Facturée', value: (o) => (o.is_invoiced ? 'Oui' : 'Non') },
  ];
  readonly deliveryColumns: CsvColumn<DeliveryNote>[] = [
    { title: 'N°', value: (d) => d.number },
    { title: 'Commande', value: (d) => d.order_number },
    { title: 'Client', value: (d) => d.customer_name },
    { title: 'Date', value: (d) => d.delivered_at },
  ];
  readonly invoiceColumns: CsvColumn<Invoice>[] = [
    { title: 'N°', value: (i) => i.number },
    { title: 'Client', value: (i) => i.partner_name },
    { title: 'Total (FCFA)', value: (i) => i.total_xof },
    { title: 'Reste dû (FCFA)', value: (i) => i.balance_due_xof },
  ];

  /** Ce qui est vendu : un produit, un lot, un animal ou une ligne libre. */
  readonly kinds = [
    { code: 'product', label: 'Produit' },
    { code: 'batch', label: 'Lot' },
    { code: 'animal', label: 'Animal' },
    { code: 'free', label: 'Autre' },
  ];

  readonly form = this.fb.nonNullable.group({
    customer: ['', Validators.required],
    kind: ['product'],
    product: [''],
    animal: [''],
    batch: [''],
    description: ['', Validators.required],
    quantity: [1, [Validators.required, Validators.min(0.01)]],
    unit: ['unité'],
    unit_price_xof: [0, [Validators.required, Validators.min(0)]],
    notes: [''],
  });
  readonly payForm = this.fb.nonNullable.group({
    amount_xof: ['', Validators.required],
    method: ['CASH', Validators.required],
    cash_account_id: [''],
    notes: [''],
  });

  ngOnInit(): void {
    const tab = this.route.snapshot.queryParamMap.get('tab') as Tab | null;
    this.show(this.tabs.some((t) => t.code === tab) ? tab! : 'orders');
    if (this.canPay()) {
      this.api.listCashAccounts().subscribe({ next: (res) => this.accounts.set(res.results) });
    }
  }

  show(tab: Tab): void {
    this.tab.set(tab);
    this[tab].reload();
  }

  startQuote(): void {
    this.adding.set(true);
    if (this.customers().length) return;
    this.api.listPartners().subscribe({
      next: (res) =>
        this.customers.set(
          res.results.filter((p) => ['CLIENT', 'CLIENT_SUPPLIER'].includes(p.partner_type))
        ),
      error: () => this.toast.error('La liste des clients n’a pas pu être chargée.'),
    });
    this.api.listProducts().subscribe({
      next: (res) => this.products.set(res.results.filter((p) => p.is_active !== false)),
    });
    this.loadLivestock();
  }

  setKind(kind: string): void {
    this.form.patchValue({ kind, product: '', animal: '', batch: '', description: '' });
  }

  onProductPick(): void {
    const p = this.products().find((x) => x.id === this.form.value.product);
    if (!p) return;
    this.form.patchValue({
      description: p.name,
      unit: p.unit || 'unité',
      unit_price_xof: Number(p.sale_price_xof || 0),
    });
  }

  onAnimalPick(): void {
    const a = this.animals().find((x) => x.id === this.form.value.animal);
    if (!a) return;
    this.form.patchValue({
      description: a.name ? `${a.internal_id} · ${a.name}` : a.internal_id,
      quantity: 1,
      unit: 'tête',
    });
  }

  onBatchPick(): void {
    const b = this.batches().find((x) => x.id === this.form.value.batch);
    if (!b) return;
    this.form.patchValue({ description: `Lot ${b.code} — ${b.name}`, unit: 'tête' });
  }

  total(): number {
    const v = this.form.getRawValue();
    return Number(v.quantity || 0) * Number(v.unit_price_xof || 0);
  }

  /** Montant que ce client doit déjà. */
  debt(): number {
    const c = this.customers().find((x) => x.id === this.form.value.customer);
    return Number(c?.receivable_xof || 0);
  }

  createQuote(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.run(
      'quote',
      this.api.createSalesQuote({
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
            quantity: String(v.quantity),
            unit: v.unit,
            unit_price_xof: String(v.unit_price_xof),
          },
        ],
      }),
      'Création du devis impossible.',
      (q) => {
        this.toast.ok(`Devis ${q.number} créé.`);
        this.form.reset();
        this.adding.set(false);
        this.show('quotes');
      }
    );
  }

  convert(quote: SalesQuote): void {
    this.run(
      quote.id,
      this.api.createSalesOrderFromQuote(quote.customer, quote.id),
      'Conversion refusée.',
      (o) => {
        this.toast.ok(`Commande ${o.number} créée.`);
        this.show('orders');
      }
    );
  }

  deliver(order: SalesOrder): void {
    if (!confirm(`Confirmer la livraison de tout ce qui reste sur ${order.number} ?`)) return;
    this.run(order.id, this.api.deliverSalesOrder(order.id), 'Livraison refusée.', (d) => {
      this.toast.ok(`Livraison ${d.number} confirmée.`);
      this.orders.reload();
      if (this.batches().length || this.animals().length) this.loadLivestock();
    });
  }

  invoice(order: SalesOrder): void {
    this.run(
      order.id,
      this.api.createInvoiceFromSalesOrder(order.id),
      'Facturation refusée.',
      (inv) => {
        this.toast.ok(`Facture ${inv.number} créée.`);
        this.orders.reload();
        this.openPay(inv);
      }
    );
  }

  openPay(invoice: Invoice): void {
    if (!this.canPay()) return;
    this.payForm.reset({
      amount_xof: String(Number(invoice.balance_due_xof)),
      cash_account_id: this.accounts()[0]?.id ?? '',
    });
    this.paying.set(invoice);
  }

  confirmPay(invoice: Invoice): void {
    if (this.payForm.invalid) return;
    const v = this.payForm.getRawValue();
    this.run(
      'pay',
      this.api.payInvoice(invoice.id, {
        amount_xof: v.amount_xof,
        method: v.method,
        cash_account_id: v.cash_account_id || undefined,
        notes: v.notes,
      }),
      'Encaissement refusé.',
      () => {
        this.toast.ok(`Encaissement enregistré sur ${invoice.number}.`);
        this.paying.set(null);
        this[this.tab()].reload();
        this.customers.set([]);
      }
    );
  }

  canConvert(q: SalesQuote): boolean {
    return this.canManage() && !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status);
  }

  canDeliver(o: SalesOrder): boolean {
    return this.canManage() && ['CONFIRMED', 'PARTIALLY_DELIVERED'].includes(o.status);
  }

  canInvoice(o: SalesOrder): boolean {
    return this.canManage() && o.status !== 'CANCELLED' && !o.is_invoiced;
  }

  canCollect(i: Invoice): boolean {
    return this.canPay() && ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'].includes(i.status);
  }

  private loadLivestock(): void {
    this.api.listAnimals().subscribe({
      next: (res) =>
        this.animals.set(res.results.filter((a) => ['ACTIVE', 'QUARANTINE'].includes(a.status))),
      error: () => undefined,
    });
    this.api.listBatches().subscribe({
      next: (res) => this.batches.set(res.results.filter((b) => b.status === 'ACTIVE')),
      error: () => undefined,
    });
  }

  private run<T>(key: string, call: Observable<T>, failure: string, done: (res: T) => void): void {
    this.busy.set(key);
    call.subscribe({
      next: (res) => {
        this.busy.set('');
        done(res);
      },
      error: (e) => {
        this.busy.set('');
        this.toast.error(e?.error?.detail || failure);
      },
    });
  }
}
