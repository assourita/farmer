import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { downloadCsv, toCsv } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { CashAccount, CatalogProduct, Partner, SalesOrder } from '../../core/models';
import {
  Courier,
  Mission,
  MissionLine,
  MissionSummary,
  OperationsApiService,
  quantityLabel,
} from '../../core/operations-api.service';
import { RegionalFormatService } from '../../core/regional-format.service';
import { toastSignals } from '../../core/toast.service';
import {
  DrawerComponent,
  EmptyStateComponent,
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
  QuantityInputComponent,
} from '../../shared';

type Tab = 'check' | 'open' | 'closed' | 'all';
type DraftLine = { product: string; quantity: number; price: string };
type CloseLine = { line: MissionLine; delivered: number; lost: number };

/** Livraisons : le gérant confie, vérifie et clôture ; le propriétaire suit. */
@Component({
  selector: 'app-deliveries',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    DrawerComponent,
    EmptyStateComponent,
    IconComponent,
    KpiComponent,
    LoadingStateComponent,
    QuantityInputComponent,
  ],
  templateUrl: './deliveries.component.html',
  styleUrl: './deliveries.component.scss',
})
export class DeliveriesComponent implements OnInit {
  private readonly ops = inject(OperationsApiService);
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  readonly regional = inject(RegionalFormatService);

  readonly canManage = computed(() => this.auth.hasPermission('missions.manage'));
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly missions = signal<Mission[]>([]);
  readonly summary = signal<MissionSummary | null>(null);
  readonly couriers = signal<Courier[]>([]);
  readonly tab = signal<Tab>('all');
  readonly courierFilter = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly selected = computed(() => this.missions().find((m) => m.id === this.selectedId()) ?? null);

  readonly counts = computed(() => {
    const m = this.missions();
    return {
      check: m.filter((x) => x.status === 'DELIVERED').length,
      open: m.filter((x) => x.status === 'ASSIGNED' || x.status === 'PICKED_UP').length,
      closed: m.filter((x) => x.status === 'CLOSED').length,
      all: m.length,
    };
  });
  readonly rows = computed(() => {
    const t = this.tab();
    const c = this.courierFilter();
    return this.missions().filter(
      (m) =>
        (!c || m.courier === c) &&
        (t === 'all' ||
          (t === 'check' && m.status === 'DELIVERED') ||
          (t === 'open' && (m.status === 'ASSIGNED' || m.status === 'PICKED_UP')) ||
          (t === 'closed' && m.status === 'CLOSED'))
    );
  });

  /* ---- Nouvelle livraison ---- */
  readonly creating = signal(false);
  readonly customers = signal<Partner[]>([]);
  readonly products = signal<CatalogProduct[]>([]);
  readonly orders = signal<SalesOrder[]>([]);
  readonly draft = signal<DraftLine[]>([{ product: '', quantity: 0, price: '' }]);
  readonly draftTotal = computed(() =>
    this.draft().reduce((sum, l) => sum + l.quantity * (Number(l.price) || 0), 0)
  );
  readonly form = this.fb.nonNullable.group({
    courier: ['', Validators.required],
    sales_order: [''],
    customer: [''],
    scheduled_for: [today(), Validators.required],
    address: [''],
    contact_phone: [''],
    instructions: [''],
  });

  /* ---- Vérification et clôture ---- */
  readonly accounts = signal<CashAccount[]>([]);
  readonly closing = signal<CloseLine[] | null>(null);
  readonly cancelling = signal(false);
  readonly closeForm = this.fb.nonNullable.group({
    cash_received_xof: [''],
    method: ['CASH'],
    cash_account: [''],
    note: [''],
  });

  ngOnInit(): void {
    const id = this.route.snapshot.queryParamMap.get('id');
    if (id) this.selectedId.set(id);
    this.reload(true);
    this.ops.couriers().subscribe({
      next: (list) => {
        this.couriers.set(list);
        if (!this.form.value.courier) this.form.patchValue({ courier: list[0]?.id ?? '' });
        if (this.route.snapshot.queryParamMap.has('saisir') && this.canManage()) this.openCreate();
      },
      error: () => undefined,
    });
    if (this.canManage()) {
      this.api.listCashAccounts().subscribe({
        next: (res) => this.accounts.set(res.results),
        error: () => undefined,
      });
    }
  }

  reload(first = false): void {
    this.ops.missions().subscribe({
      next: (res) => {
        this.missions.set(res.results);
        this.loading.set(false);
        if (first && this.canManage() && this.counts().check) this.tab.set('check');
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Chargement des livraisons impossible.'));
      },
    });
    this.ops.missionSummary(today(-29), today()).subscribe({
      next: (s) => this.summary.set(s),
      error: () => undefined,
    });
  }

  qty(value: string | number, line: MissionLine): string {
    return quantityLabel(value, line, this.regional.eggsPerTray());
  }

  content(m: Mission): string {
    return m.lines
      .map((l) => `${l.label} · ${this.qty(m.status === 'CLOSED' ? l.quantity_delivered : l.quantity_planned, l)}`)
      .join(', ');
  }

  amount(m: Mission): number {
    const done = m.status === 'DELIVERED' || m.status === 'CLOSED';
    return m.lines.reduce(
      (sum, l) => sum + Number(done ? l.quantity_delivered : l.quantity_planned) * Number(l.unit_price_xof),
      0
    );
  }

  tone(m: Mission): string {
    return { ASSIGNED: 'grey', PICKED_UP: 'blue', DELIVERED: 'amber', CLOSED: '', CANCELLED: 'red' }[m.status];
  }

  statusText(m: Mission): string {
    return m.status === 'DELIVERED' ? 'À vérifier' : m.status_label;
  }

  open(m: Mission): void {
    this.closing.set(null);
    this.cancelling.set(false);
    this.selectedId.set(m.id);
  }

  openCreate(): void {
    this.form.reset({
      courier: this.couriers()[0]?.id ?? '',
      sales_order: '',
      customer: '',
      scheduled_for: today(),
      address: '',
      contact_phone: '',
      instructions: '',
    });
    this.draft.set([{ product: '', quantity: 0, price: '' }]);
    this.creating.set(true);
    if (this.products().length) return;
    this.api.list<Partner>('partners', { page_size: 500 }).subscribe({
      next: (res) =>
        this.customers.set(res.results.filter((p) => ['CLIENT', 'CLIENT_SUPPLIER'].includes(p.partner_type))),
    });
    this.api.listProducts().subscribe({
      next: (res) =>
        this.products.set(
          res.results.filter((p) => p.is_active && !['ANIMAL', 'ANIMAL_BATCH', 'SERVICE'].includes(p.product_type))
        ),
    });
    this.api.listSalesOrders().subscribe({
      next: (res) =>
        this.orders.set(res.results.filter((o) => !['DELIVERED', 'CANCELLED', 'DRAFT'].includes(o.status))),
    });
  }

  pickCustomer(id: string): void {
    const c = this.customers().find((p) => p.id === id);
    this.form.patchValue({
      customer: id,
      address: c?.address || c?.city || '',
      contact_phone: c?.phone || '',
    });
  }

  product(id: string): CatalogProduct | undefined {
    return this.products().find((p) => p.id === id);
  }

  setLine(i: number, patch: Partial<DraftLine>): void {
    this.draft.update((list) => list.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  }

  pickProduct(i: number, id: string): void {
    this.setLine(i, { product: id, quantity: 0, price: String(Number(this.product(id)?.sale_price_xof || 0)) });
  }

  /** Garde le champ actif pendant la saisie. */
  byIndex(i: number): number {
    return i;
  }

  addLine(): void {
    this.draft.update((l) => [...l, { product: '', quantity: 0, price: '' }]);
  }

  removeLine(i: number): void {
    this.draft.update((l) => l.filter((_, n) => n !== i));
  }

  canCreate(): boolean {
    const v = this.form.getRawValue();
    if (this.form.invalid || this.saving()) return false;
    if (v.sales_order) return true;
    return !!v.customer && this.draft().every((l) => l.product && l.quantity > 0);
  }

  create(): void {
    if (!this.canCreate()) return;
    const { sales_order, customer, ...rest } = this.form.getRawValue();
    this.saving.set(true);
    this.ops
      .createMission({
        ...rest,
        ...(sales_order
          ? { sales_order }
          : {
              customer,
              lines: this.draft().map((l) => ({
                product: l.product,
                quantity: l.quantity,
                unit_price_xof: Number(l.price) || 0,
              })),
            }),
      })
      .subscribe({
        next: (m) => {
          this.saving.set(false);
          this.creating.set(false);
          this.message.set(`Livraison ${m.number} confiée à ${m.courier_name}.`);
          this.tab.set('open');
          this.reload();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Création de la livraison impossible.'));
        },
      });
  }

  startClose(m: Mission): void {
    this.closing.set(
      m.lines.map((line) => ({
        line,
        delivered: Number(line.quantity_delivered),
        lost: Number(line.quantity_lost),
      }))
    );
    this.closeForm.reset({
      cash_received_xof: String(Number(m.cash_collected_xof) || ''),
      method: 'CASH',
      cash_account: this.accounts()[0]?.id ?? '',
      note: '',
    });
  }

  setClose(i: number, patch: Partial<CloseLine>): void {
    this.closing.update((list) => list && list.map((l, n) => (n === i ? { ...l, ...patch } : l)));
  }

  returned(l: CloseLine): number {
    return Number(l.line.quantity_picked_up) - l.delivered - l.lost;
  }

  closeInvalid(): boolean {
    return (this.closing() ?? []).some((l) => this.returned(l) < 0);
  }

  close(m: Mission): void {
    const lines = this.closing();
    if (!lines || this.closeInvalid() || this.saving()) return;
    const v = this.closeForm.getRawValue();
    this.act(m, 'close', {
      lines: lines.map((l) => ({
        id: l.line.id,
        quantity_delivered: l.delivered,
        quantity_lost: l.lost,
        loss_reason: l.line.loss_reason,
      })),
      ...v,
      cash_received_xof: Number(v.cash_received_xof) || 0,
      cash_account: v.cash_account || null,
    }, `Livraison ${m.number} clôturée : retours en stock et vente enregistrée.`);
  }

  cancel(m: Mission, note: string): void {
    this.act(m, 'cancel', { note }, `Livraison ${m.number} annulée.`);
  }

  private act(m: Mission, action: 'close' | 'cancel', payload: Record<string, unknown>, done: string): void {
    this.saving.set(true);
    this.ops.missionAction(m.id, action, payload).subscribe({
      next: (fresh) => {
        this.saving.set(false);
        this.closing.set(null);
        this.cancelling.set(false);
        this.missions.update((list) => list.map((x) => (x.id === fresh.id ? fresh : x)));
        this.message.set(done);
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Opération impossible.'));
      },
    });
  }

  exportCsv(): void {
    downloadCsv(
      'livraisons',
      toCsv<Mission>(
        [
          { title: 'N°', value: (m) => m.number },
          { title: 'Date prévue', value: (m) => m.scheduled_for },
          { title: 'Client', value: (m) => m.customer_name },
          { title: 'Coursier', value: (m) => m.courier_name },
          { title: 'Produits', value: (m) => this.content(m) },
          { title: 'Statut', value: (m) => this.statusText(m) },
          { title: 'Montant (FCFA)', value: (m) => this.amount(m) },
          { title: 'Encaissé (FCFA)', value: (m) => m.cash_collected_xof },
          { title: 'Facture', value: (m) => m.invoice_number },
        ],
        this.rows()
      )
    );
  }
}

function today(shift = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + shift);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
