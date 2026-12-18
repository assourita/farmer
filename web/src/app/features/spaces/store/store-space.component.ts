import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  FarmTask,
  InventoryItem,
  PurchaseOrder,
  StockMovement,
} from '../../../core/models';
import {
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';

@Component({
  selector: 'app-store-space',
  standalone: true,
  imports: [
    LabelPipe,
    NgIf,
    NgFor,
    ReactiveFormsModule,
    DatePipe,
    DecimalPipe,
    RouterLink,
    IconComponent,
    KpiComponent,
    LoadingStateComponent,
  ],
  templateUrl: './store-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './store-space.component.scss'],
})
export class StoreSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly lowStock = signal<InventoryItem[]>([]);
  readonly items = signal<InventoryItem[]>([]);
  readonly itemsCount = signal(0);
  readonly orders = signal<PurchaseOrder[]>([]);
  readonly movements = signal<StockMovement[]>([]);
  readonly tasks = signal<FarmTask[]>([]);
  readonly busy = signal<string | null>(null);
  readonly form = signal<'' | 'move' | 'item'>('');
  readonly lowTotal = signal(0);
  /** Pas encore sous le seuil, mais épuisés dans 7 jours au rythme actuel. */
  readonly soonOut = computed(() =>
    this.items()
      .filter((i) => !i.is_low_stock && i.days_left != null && i.days_left <= 7)
      .sort((a, b) => (a.days_left ?? 0) - (b.days_left ?? 0))
      .slice(0, 5)
  );
  readonly firstName = computed(
    () => this.auth.user()?.first_name || this.auth.user()?.username || ''
  );
  /** Valeur indicative du stock (quantité × prix d'achat indicatif). */
  readonly stockValue = computed(() =>
    this.items().reduce(
      (n, i) =>
        n + Number(i.quantity_on_hand || 0) * Number(i.indicative_purchase_price || 0),
      0
    )
  );

  isPartial(o: PurchaseOrder): boolean {
    return o.status === 'PARTIALLY_RECEIVED';
  }

  openMove(type: 'IN' | 'OUT'): void {
    this.moveForm.patchValue({ movement_type: type });
    this.form.set('move');
  }

  orderLines(o: PurchaseOrder): string {
    const items = o.items || [];
    if (!items.length) return o.notes || '';
    const first = items[0];
    return (
      `${first.description} · ${Number(first.quantity_ordered)} ${first.unit}` +
      (items.length > 1 ? ` + ${items.length - 1} autre(s)` : '')
    );
  }

  readonly moveForm = this.fb.nonNullable.group({
    item: ['', Validators.required],
    movement_type: ['OUT', Validators.required],
    quantity: ['1', Validators.required],
    reason: [''],
  });

  readonly itemForm = this.fb.nonNullable.group({
    code: ['', Validators.required],
    name: ['', Validators.required],
    category: ['FEED'],
    unit: ['kg'],
    alert_threshold: ['10'],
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
    this.loading.set(true);
    forkJoin({
      inventory: this.api
        .listInventory()
        .pipe(catchError(() => of({ count: 0, results: [] as InventoryItem[] }))),
      low: this.api
        .lowStock()
        .pipe(catchError(() => of({ results: [] as InventoryItem[] }))),
      orders: this.api
        .listPurchaseOrders()
        .pipe(catchError(() => of({ results: [] as PurchaseOrder[] }))),
      movements: this.api
        .listStockMovements()
        .pipe(catchError(() => of({ results: [] as StockMovement[] }))),
      tasks: this.api
        .listTasks('TODO')
        .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
    }).subscribe({
      next: (res) => {
        const list = res.inventory.results || [];
        this.items.set(list);
        this.itemsCount.set(res.inventory.count ?? list.length);
        this.lowStock.set((res.low.results || []).slice(0, 10));
        this.lowTotal.set((res.low.results || []).length);
        this.orders.set(
          (res.orders.results || [])
            .filter((o) => ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(o.status))
            .slice(0, 8)
        );
        this.movements.set((res.movements.results || []).slice(0, 8));
        this.tasks.set((res.tasks.results || []).slice(0, 5));
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Chargement impossible.');
        this.loading.set(false);
      },
    });
  }

  receive(order: PurchaseOrder): void {
    this.busy.set(order.id);
    this.api.receivePurchaseOrder(order.id).subscribe({
      next: (receipt) => {
        this.msg.set(
          `Commande ${order.number} réceptionnée` +
            (receipt?.number ? ` (${receipt.number})` : '') +
            ' — stock mis à jour.'
        );
        this.busy.set(null);
        this.reload();
      },
      error: (err) => {
        this.msg.set(err?.error?.detail || 'Réception impossible.');
        this.busy.set(null);
      },
    });
  }

  createItem(): void {
    if (this.itemForm.invalid) return;
    const v = this.itemForm.getRawValue();
    this.api
      .createInventoryItem({
        code: v.code,
        name: v.name,
        category: v.category,
        unit: v.unit,
        alert_threshold: v.alert_threshold,
      })
      .subscribe({
        next: () => {
          this.msg.set(`Article ${v.code} créé.`);
          this.itemForm.patchValue({ code: '', name: '' });
          this.form.set('');
          this.reload();
        },
        error: (err) =>
          this.msg.set(err?.error?.detail || 'Création article impossible.'),
      });
  }

  /** Quantité proposée : 30 jours de consommation, au moins deux fois le seuil. */
  suggested(item: InventoryItem): number {
    return Math.max(1, item.suggested_qty || Number(item.alert_threshold || 1) * 2);
  }

  requestRestockAll(): void {
    this.requestRestock(...this.lowStock());
  }

  /** Une seule demande d'achat pour un ou plusieurs articles, envoyée au gérant. */
  requestRestock(...list: InventoryItem[]): void {
    if (!list.length) return;
    const cats = new Set(list.map((i) => i.category || 'OTHER'));
    const label = list.length === 1 ? list[0].code : `${list.length} articles`;
    this.busy.set(list.length === 1 ? list[0].id : 'all');
    this.api
      .createPurchaseRequest({
        category: cats.size === 1 ? [...cats][0] : 'OTHER',
        notes:
          '[Magasin] Réapprovisionnement : ' +
          list
            .map(
              (i) =>
                `${i.name} ${Number(i.quantity_on_hand)} ${i.unit} (seuil ${Number(i.alert_threshold)}` +
                (i.days_left != null ? `, ${i.days_left} j restants)` : ')')
            )
            .join(' ; '),
        items: list.map((item) => ({
          description: `${item.name} (${item.code})`,
          quantity: String(this.suggested(item)),
          unit: item.unit || 'u',
          unit_price_xof: String(Math.round(Number(item.indicative_purchase_price || 0))),
        })),
      })
      .subscribe({
        next: (pr) => {
          this.api.submitPurchaseRequest(pr.id).subscribe({
            next: () => {
              this.msg.set(`Demande d'achat envoyée au gérant (${label}).`);
              this.busy.set(null);
            },
            error: () => {
              this.msg.set('Demande créée mais non soumise.');
              this.busy.set(null);
            },
          });
        },
        error: (err) => {
          this.msg.set(err?.error?.detail || 'Demande impossible.');
          this.busy.set(null);
        },
      });
  }

  moveStock(): void {
    if (this.moveForm.invalid) return;
    const v = this.moveForm.getRawValue();
    this.api
      .createStockMovement({
        item: v.item,
        movement_type: v.movement_type,
        quantity: v.quantity,
        reason: v.reason || 'Mouvement depuis espace magasin',
        moved_at: new Date().toISOString(),
      })
      .subscribe({
        next: () => {
          this.msg.set('Mouvement de stock enregistré.');
          this.moveForm.patchValue({ quantity: '1', reason: '' });
          this.form.set('');
          this.reload();
        },
        error: (err) =>
          this.msg.set(err?.error?.detail || 'Mouvement impossible.'),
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
