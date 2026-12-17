import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf, SlicePipe } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { InventoryItem, StockMovement } from '../../core/models';
import { LabelPipe } from '../../shared/label.pipe';

const REASON_PRESETS = [
  'Réception fournisseur',
  'Consommation aliment (lot)',
  'Vente / livraison',
  'Perte / casse',
  'Inventaire physique',
  'Ajustement stock',
  'Autre',
];

@Component({
  selector: 'app-inventory',
  standalone: true,
  imports: [LabelPipe, NgFor, NgIf, ReactiveFormsModule, SlicePipe, DecimalPipe],
  templateUrl: './inventory.component.html',
  styleUrl: './inventory.component.scss',
})
export class InventoryComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly reasonPresets = REASON_PRESETS;
  readonly canManageItems = computed(() =>
    this.auth.hasPermission('inventory.manage')
  );
  readonly canMove = computed(() =>
    this.auth.hasAnyPermission(
      'inventory.manage',
      'inventory.receive',
      'inventory.issue'
    )
  );

  readonly items = signal<InventoryItem[]>([]);
  readonly lowStock = signal<InventoryItem[]>([]);
  readonly movements = signal<StockMovement[]>([]);
  readonly filterItemId = signal('');
  readonly error = signal('');
  readonly message = signal('');

  readonly estimatedValue = computed(() => {
    let total = 0;
    for (const i of this.items()) {
      const qty = Number(i.quantity_on_hand) || 0;
      const price = Number(i.indicative_purchase_price) || 0;
      total += qty * price;
    }
    return Math.round(total);
  });

  readonly itemForm = this.fb.nonNullable.group({
    code: ['', Validators.required],
    name: ['', Validators.required],
    category: ['FEED'],
    unit: ['kg'],
    alert_threshold: ['10'],
    indicative_purchase_price: [''],
    location: [''],
  });

  readonly moveForm = this.fb.nonNullable.group({
    item: ['', Validators.required],
    movement_type: ['IN'],
    quantity: ['', Validators.required],
    unit_cost_xof: [''],
    reference: [''],
    reason: [''],
  });

  readonly inventoryForm = this.fb.nonNullable.group({
    item: ['', Validators.required],
    counted_quantity: ['', Validators.required],
    notes: [''],
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.error.set('');
    this.api.listInventory().subscribe({
      next: (res) => this.items.set(res.results),
      error: () => this.error.set('Chargement stock impossible.'),
    });
    this.api.lowStock().subscribe({
      next: (res) => this.lowStock.set(res.results),
      error: () => this.lowStock.set([]),
    });
    this.loadMovements();
  }

  loadMovements(): void {
    this.api.listStockMovements(this.filterItemId()).subscribe({
      next: (res) => this.movements.set(res.results),
      error: () => this.error.set('Chargement historique impossible.'),
    });
  }

  filterByItem(itemId: string): void {
    this.filterItemId.set(itemId);
    this.moveForm.patchValue({ item: itemId });
    this.inventoryForm.patchValue({ item: itemId });
    this.loadMovements();
  }

  clearFilter(): void {
    this.filterItemId.set('');
    this.loadMovements();
  }

  createItem(): void {
    if (this.itemForm.invalid) return;
    const raw = this.itemForm.getRawValue();
    this.api
      .createInventoryItem({
        code: raw.code,
        name: raw.name,
        category: raw.category,
        unit: raw.unit,
        alert_threshold: raw.alert_threshold,
        location: raw.location,
        indicative_purchase_price: raw.indicative_purchase_price || null,
      })
      .subscribe({
        next: () => {
          this.message.set('Article créé (stock à 0 — utiliser un mouvement).');
          this.itemForm.patchValue({
            code: '',
            name: '',
            location: '',
            indicative_purchase_price: '',
          });
          this.reload();
        },
        error: () => this.error.set('Création article impossible.'),
      });
  }

  move(): void {
    if (this.moveForm.invalid) return;
    const raw = this.moveForm.getRawValue();
    this.api
      .createStockMovement({
        item: raw.item,
        movement_type: raw.movement_type,
        quantity: raw.quantity,
        unit_cost_xof: raw.unit_cost_xof || null,
        reference: raw.reference,
        reason: raw.reason,
        moved_at: new Date().toISOString(),
      })
      .subscribe({
        next: (m) => {
          this.message.set(
            `Mouvement ${m.movement_type} enregistré — stock après : ${m.quantity_after}`
          );
          this.moveForm.patchValue({
            quantity: '',
            reference: '',
            reason: '',
            unit_cost_xof: '',
          });
          this.reload();
        },
        error: (err) =>
          this.error.set(
            err?.error?.detail || 'Mouvement refusé (stock insuffisant ?).'
          ),
      });
  }

  applyInventory(): void {
    if (this.inventoryForm.invalid) return;
    const raw = this.inventoryForm.getRawValue();
    this.api
      .physicalInventory({
        item: raw.item,
        counted_quantity: raw.counted_quantity,
        notes: raw.notes,
      })
      .subscribe({
        next: (m) => {
          this.message.set(
            `Inventaire OK — stock fixé à ${m.quantity_after} (Δ ${m.quantity_delta}).`
          );
          this.inventoryForm.patchValue({ counted_quantity: '', notes: '' });
          this.reload();
        },
        error: (err) =>
          this.error.set(err?.error?.detail || 'Inventaire impossible.'),
      });
  }

  typeLabel(type: string): string {
    const map: Record<string, string> = {
      IN: 'Entrée',
      OUT: 'Sortie',
      ADJUSTMENT: 'Ajustement',
      INVENTORY: 'Inventaire',
      TRANSFER: 'Transfert',
      RETURN: 'Retour',
    };
    return map[type] || type;
  }
}
