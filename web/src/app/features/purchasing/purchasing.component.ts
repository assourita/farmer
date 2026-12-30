import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { Partner, PurchaseOrder, PurchaseRequest } from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';
import { ListToolsComponent } from '../../shared/list-tools.component';
import { PagerComponent } from '../../shared/pager.component';

@Component({
  selector: 'app-purchasing',
  standalone: true,
  imports: [
    LabelPipe,
    TonePipe,
    NgFor,
    NgIf,
    ReactiveFormsModule,
    DecimalPipe,
    DrawerComponent,
    IconComponent,
    ListToolsComponent,
    PagerComponent,
  ],
  templateUrl: './purchasing.component.html',
  styleUrl: './purchasing.component.scss',
})
export class PurchasingComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly label = new LabelPipe();

  readonly requests = new ListStore<PurchaseRequest>((q) =>
    this.api.list('purchasing/requests', q)
  );
  readonly orders = new ListStore<PurchaseOrder>((q) =>
    this.api.list('purchasing/orders', q)
  );
  readonly tab = signal<'requests' | 'orders'>('requests');
  readonly partners = signal<Partner[]>([]);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);
  readonly adding = signal(false);
  readonly saving = signal(false);

  readonly requestStatuses = [
    'DRAFT',
    'PENDING_APPROVAL',
    'APPROVED',
    'ORDERED',
    'REJECTED',
    'CANCELLED',
  ];
  readonly orderStatuses = ['CONFIRMED', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED'];

  readonly requestColumns: CsvColumn<PurchaseRequest>[] = [
    { title: 'N°', value: (r) => r.number },
    { title: 'Date', value: (r) => r.created_at?.slice(0, 10) },
    { title: 'Demandé par', value: (r) => r.requested_by_name },
    { title: 'Besoin', value: (r) => this.summary(r) },
    { title: 'Catégorie', value: (r) => this.label.transform(r.category) },
    { title: 'Fournisseur', value: (r) => r.supplier_name },
    { title: 'Statut', value: (r) => this.label.transform(r.status, 'f') },
    { title: 'Total estimé (FCFA)', value: (r) => r.total_estimated_xof },
  ];
  readonly orderColumns: CsvColumn<PurchaseOrder>[] = [
    { title: 'N°', value: (o) => o.number },
    { title: 'Date', value: (o) => o.ordered_at?.slice(0, 10) },
    { title: 'Fournisseur', value: (o) => o.supplier_name },
    {
      title: 'Articles',
      value: (o) => o.items.map((i) => `${i.description} (${+i.quantity_ordered})`).join(', '),
    },
    { title: 'Statut', value: (o) => this.label.transform(o.status, 'f') },
    { title: 'Total (FCFA)', value: (o) => o.total_xof },
  ];

  readonly canApprove = computed(() => this.auth.canApproveFinancial());
  readonly canRequest = computed(() =>
    this.auth.hasAnyPermission('purchases.request', 'purchases.approve')
  );
  readonly canViewPurchases = computed(() =>
    this.auth.hasAnyPermission(
      'purchases.view',
      'purchases.approve',
      'purchases.receive'
    )
  );
  readonly canSeeOrders = computed(() => this.canViewPurchases() || this.canDoReceive());
  readonly canDoReceive = computed(() =>
    this.auth.hasAnyPermission('purchases.receive', 'inventory.receive')
  );
  /** Demande seule : signaler un besoin, pas le circuit commercial. */
  readonly needOnly = computed(
    () => this.canRequest() && !this.canViewPurchases()
  );

  readonly form = this.fb.nonNullable.group({
    category: ['MEDICINE'],
    supplier: [''],
    description: ['', Validators.required],
    quantity: ['1', Validators.required],
    unit_price_xof: ['0'],
    notes: [''],
  });

  ngOnInit(): void {
    if (this.needOnly()) {
      this.form.patchValue({ category: 'MEDICINE', supplier: '', unit_price_xof: '0' });
    } else {
      this.form.patchValue({ category: 'FEED' });
      this.api.list<Partner>('partners', { page_size: 500 }).subscribe({
        next: (res) =>
          this.partners.set(
            res.results.filter((p) =>
              ['SUPPLIER', 'CLIENT_SUPPLIER'].includes(p.partner_type)
            )
          ),
        error: () => undefined,
      });
    }
    this.reload();
  }

  reload(): void {
    this.requests.reload();
    if (!this.needOnly() && this.canSeeOrders()) this.orders.reload();
  }

  summary(request: PurchaseRequest): string {
    return (request.items ?? []).map((i) => i.description).join(', ') || request.notes || '—';
  }

  create(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    const v = this.form.getRawValue();
    const notes = this.needOnly()
      ? `[Besoin matériel] ${v.notes || v.description}`.trim()
      : v.notes;
    this.api
      .createPurchaseRequest({
        category: v.category,
        supplier: this.needOnly() ? null : v.supplier || null,
        notes,
        items: [
          {
            description: v.description,
            quantity: v.quantity,
            unit_price_xof: this.needOnly() ? '0' : v.unit_price_xof || '0',
            unit: 'unité',
          },
        ],
      })
      .subscribe({
        next: (pr) => {
          this.saving.set(false);
          this.adding.set(false);
          this.form.patchValue({ description: '', notes: '', quantity: '1' });
          if (this.needOnly()) {
            this.api.submitPurchaseRequest(pr.id).subscribe({
              next: () => {
                this.message.set('Besoin envoyé au propriétaire.');
                this.reload();
              },
              error: () => {
                this.message.set('Brouillon créé. Utilisez « Soumettre » pour l’envoyer au propriétaire.');
                this.reload();
              },
            });
          } else {
            this.message.set('Demande créée (brouillon).');
            this.reload();
          }
        },
        error: () => {
          this.saving.set(false);
          this.error.set('Création de la demande impossible.');
        },
      });
  }

  submit(id: string): void {
    this.api.submitPurchaseRequest(id).subscribe({
      next: () => {
        this.message.set('Demande envoyée au propriétaire.');
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Soumission refusée.'),
    });
  }

  approve(id: string): void {
    this.api.approvePurchaseRequest(id).subscribe({
      next: () => {
        this.message.set('Demande approuvée.');
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Approbation refusée.'),
    });
  }

  reject(id: string): void {
    this.api.rejectPurchaseRequest(id, 'Rejet depuis l’interface web').subscribe({
      next: () => {
        this.message.set('Demande rejetée.');
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Rejet refusé.'),
    });
  }

  createOrder(id: string): void {
    this.api.createOrderFromRequest(id).subscribe({
      next: (order) => {
        this.message.set(`Commande ${order.number} créée.`);
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Création commande refusée.'),
    });
  }

  receive(order: PurchaseOrder): void {
    this.api.receivePurchaseOrder(order.id).subscribe({
      next: (receipt) => {
        this.message.set(`Réception ${receipt.number} validée.`);
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Réception refusée.'),
    });
  }

  invoice(order: PurchaseOrder): void {
    this.api.createInvoiceFromOrder(order.id).subscribe({
      next: (inv) => {
        this.message.set(`Facture fournisseur ${inv.number} créée.`);
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Facturation refusée.'),
    });
  }

  canReceive(order: PurchaseOrder): boolean {
    return (
      this.canDoReceive() &&
      ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(order.status)
    );
  }

  canInvoice(order: PurchaseOrder): boolean {
    return (
      this.auth.hasPermission('invoices.manage') && order.status !== 'CANCELLED'
    );
  }

  canCreateOrder(): boolean {
    return this.auth.hasAnyPermission('purchases.request', 'purchases.approve');
  }
}
