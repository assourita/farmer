import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { Partner, PurchaseOrder, PurchaseRequest } from '../../core/models';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-purchasing',
  standalone: true,
  imports: [LabelPipe, TonePipe, NgFor, NgIf, ReactiveFormsModule, DecimalPipe],
  templateUrl: './purchasing.component.html',
  styleUrl: './purchasing.component.scss',
})
export class PurchasingComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly requests = signal<PurchaseRequest[]>([]);
  readonly orders = signal<PurchaseOrder[]>([]);
  readonly partners = signal<Partner[]>([]);
  readonly error = signal('');
  readonly message = signal('');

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
  readonly canDoReceive = computed(() =>
    this.auth.hasAnyPermission('purchases.receive', 'inventory.receive')
  );
  /** Véto / employé : signaler un besoin, pas le circuit commercial. */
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
      this.api.listPartners().subscribe({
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
    this.error.set('');
    this.api.listPurchaseRequests().subscribe({
      next: (res) => this.requests.set(res.results),
      error: () => this.error.set('Chargement des demandes impossible.'),
    });
    if (this.canViewPurchases() || this.canDoReceive()) {
      this.api.listPurchaseOrders().subscribe({
        next: (res) => this.orders.set(res.results),
        error: () => this.error.set('Chargement des commandes impossible.'),
      });
    } else {
      this.orders.set([]);
    }
  }

  supplierName(id: string | null | undefined): string {
    if (!id) return '—';
    return this.partners().find((p) => p.id === id)?.name || id.slice(0, 8);
  }

  create(): void {
    if (this.form.invalid) return;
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
          if (this.needOnly()) {
            this.api.submitPurchaseRequest(pr.id).subscribe({
              next: () => {
                this.message.set('Besoin soumis au gérant.');
                this.form.patchValue({ description: '', notes: '', quantity: '1' });
                this.reload();
              },
              error: () => {
                this.message.set('Brouillon créé — soumission manuelle requise.');
                this.reload();
              },
            });
          } else {
            this.message.set('Demande créée (brouillon).');
            this.form.patchValue({ description: '', notes: '' });
            this.reload();
          }
        },
        error: () => this.error.set('Création demande impossible.'),
      });
  }

  submit(id: string): void {
    this.api.submitPurchaseRequest(id).subscribe({
      next: () => {
        this.message.set('Demande soumise au gérant.');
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
    return this.canApprove() || this.auth.hasPermission('purchases.approve');
  }

  statusLabel(s: string): string {
    const map: Record<string, string> = {
      DRAFT: 'Brouillon',
      PENDING_APPROVAL: 'Chez le gérant',
      APPROVED: 'Approuvée',
      REJECTED: 'Rejetée',
      CANCELLED: 'Annulée',
    };
    return map[s] || s;
  }
}
