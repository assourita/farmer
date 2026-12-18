import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { InventoryItem, StockMovement } from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';
import { LabelPipe } from '../../shared/label.pipe';
import { ListToolsComponent } from '../../shared/list-tools.component';
import { PagerComponent } from '../../shared/pager.component';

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
  imports: [
    LabelPipe,
    NgFor,
    NgIf,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    DrawerComponent,
    IconComponent,
    ListToolsComponent,
    PagerComponent,
  ],
  templateUrl: './inventory.component.html',
  styleUrl: './inventory.component.scss',
})
export class InventoryComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly label = new LabelPipe();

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

  /** Tous les articles : listes de choix et valeur du stock. */
  readonly items = signal<InventoryItem[]>([]);
  readonly lowCount = signal(0);
  /** Le filtre `low` (stock bas) correspond à une autre adresse du serveur. */
  readonly list = new ListStore<InventoryItem>(({ low, ...q }) =>
    this.api.list(low ? 'inventory/low-stock' : 'inventory/items', q)
  );
  readonly movements = new ListStore<StockMovement>((q) =>
    this.api.list('inventory/movements', q)
  );
  readonly tab = signal<'items' | 'movements'>('items');
  readonly drawer = signal<'item' | 'move' | 'count' | null>(null);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly categories = [
    'FEED',
    'MEDICINE',
    'VACCINE',
    'VET_MATERIAL',
    'EQUIPMENT',
    'LIVESTOCK_MATERIAL',
    'CLEANING',
    'AGRICULTURAL',
    'OTHER',
  ];
  readonly movementTypes = ['IN', 'OUT', 'ADJUSTMENT', 'INVENTORY', 'TRANSFER', 'RETURN'];

  readonly itemColumns: CsvColumn<InventoryItem>[] = [
    { title: 'Code', value: (i) => i.code },
    { title: 'Nom', value: (i) => i.name },
    { title: 'Catégorie', value: (i) => this.label.transform(i.category) },
    { title: 'Quantité', value: (i) => i.quantity_on_hand },
    { title: 'Unité', value: (i) => i.unit },
    { title: 'Seuil', value: (i) => i.alert_threshold },
    { title: 'Coût moyen (FCFA)', value: (i) => i.indicative_purchase_price },
    { title: 'Valeur (FCFA)', value: (i) => this.value(i) },
    { title: 'Lieu', value: (i) => i.location },
  ];
  readonly movementColumns: CsvColumn<StockMovement>[] = [
    { title: 'Date', value: (m) => m.moved_at.slice(0, 16).replace('T', ' ') },
    { title: 'Article', value: (m) => `${m.item_code} ${m.item_name}` },
    { title: 'Type', value: (m) => this.label.transform(m.movement_type) },
    { title: 'Variation', value: (m) => m.quantity_delta },
    { title: 'Stock après', value: (m) => m.quantity_after },
    { title: 'Coût unitaire (FCFA)', value: (m) => m.unit_cost_xof },
    { title: 'Référence', value: (m) => m.reference },
    { title: 'Motif', value: (m) => m.reason },
  ];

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
    // Le menu « Stocks bas » mène à cette même page, sans la recréer.
    this.route.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const low = params.get('filtre') === 'bas' ? '1' : '';
      if (low === (this.list.filters()['low'] ?? '')) return;
      this.tab.set('items');
      this.list.setFilter('low', low);
    });
  }

  reload(): void {
    this.list.reload();
    this.movements.reload();
    this.api.list<InventoryItem>('inventory/items', { page_size: 500 }).subscribe({
      next: (res) => this.items.set(res.results),
      error: () => this.error.set('Chargement du stock impossible.'),
    });
    this.api.lowStock().subscribe({
      next: (res) => this.lowCount.set(res.count),
      error: () => this.lowCount.set(0),
    });
  }

  /** Arrondi au franc ; null si l'article n'a pas encore de coût. */
  value(item: InventoryItem): number | null {
    if (item.indicative_purchase_price == null) return null;
    return Math.round(+item.quantity_on_hand * +item.indicative_purchase_price);
  }

  openMove(item?: InventoryItem): void {
    if (item) this.moveForm.patchValue({ item: item.id });
    this.drawer.set('move');
  }

  showHistory(item: InventoryItem): void {
    this.movements.setFilter('item', item.id);
    this.tab.set('movements');
  }

  createItem(): void {
    if (this.itemForm.invalid || this.saving()) return;
    this.saving.set(true);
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
          this.message.set('Article créé. Ajoutez son stock avec une entrée.');
          this.itemForm.patchValue({
            code: '',
            name: '',
            location: '',
            indicative_purchase_price: '',
          });
          this.saving.set(false);
          this.drawer.set(null);
          this.reload();
        },
        error: () => {
          this.saving.set(false);
          this.error.set('Création impossible. Vérifiez que le code n’existe pas déjà.');
        },
      });
  }

  move(): void {
    if (this.moveForm.invalid || this.saving()) return;
    this.saving.set(true);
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
            `Mouvement enregistré. Nouveau stock : ${+m.quantity_after}`
          );
          this.moveForm.patchValue({
            quantity: '',
            reference: '',
            reason: '',
            unit_cost_xof: '',
          });
          this.saving.set(false);
          this.drawer.set(null);
          this.reload();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.detail || 'Mouvement refusé. Vérifiez le stock disponible.');
        },
      });
  }

  applyInventory(): void {
    if (this.inventoryForm.invalid || this.saving()) return;
    this.saving.set(true);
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
            `Inventaire enregistré. Stock : ${+m.quantity_after} (écart ${+m.quantity_delta}).`
          );
          this.inventoryForm.patchValue({ counted_quantity: '', notes: '' });
          this.saving.set(false);
          this.drawer.set(null);
          this.reload();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(err?.error?.detail || 'Inventaire impossible.');
        },
      });
  }
}
