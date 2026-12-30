import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { FarmApiService } from '../core/farm-api.service';
import { Partner, QuickSaleResult, SalesCatalog } from '../core/models';
import { ToastService } from '../core/toast.service';
import { invoiceMessage, whatsappLink } from '../core/whatsapp';
import { DrawerComponent } from './drawer.component';

type Line = { key: string; qty: string; price: string };
type Option = {
  key: string;
  label: string;
  unit: string;
  price: string;
  /** Quantité vendable ; null = pas de stock suivi. */
  available: number | null;
};

/** Vente en un écran : client, articles, total ; commande, livraison et facture d'un coup. */
@Component({
  selector: 'app-quick-sale-drawer',
  standalone: true,
  imports: [NgIf, NgFor, DecimalPipe, DrawerComponent],
  template: `
    <app-drawer
      title="Vente rapide"
      subtitle="Commande, livraison et facture en une fois"
      [open]="open"
      (closed)="closed.emit()"
    >
      <p class="muted" *ngIf="loading()">Chargement…</p>

      <div class="done" *ngIf="result() as r">
        <p class="done-title">Vente enregistrée</p>
        <p>
          Commande {{ r.order.number }}, livraison {{ r.delivery_number }} et facture
          <strong>{{ r.invoice.number }}</strong> de {{ r.invoice.total_xof | number: '1.0-0' }} FCFA.
        </p>
        <p class="muted">Le stock est déjà diminué. Enregistrez l’encaissement depuis la facture.</p>
        <div class="done-acts">
          <a class="btn-p" [href]="shareLink()" target="_blank" rel="noopener">Envoyer par WhatsApp</a>
          <button type="button" class="btn-o" (click)="pdf()">PDF</button>
          <button type="button" class="btn-o" (click)="restart()">Nouvelle vente</button>
        </div>
      </div>

      <form class="drawer-form" *ngIf="!loading() && !result()" (submit)="$event.preventDefault(); save()">
        <label>
          Client
          <select [value]="customer()" (change)="customer.set($any($event.target).value)">
            <option value="">Choisir un client…</option>
            <option *ngFor="let c of clients()" [value]="c.id">{{ c.name }}</option>
          </select>
        </label>

        <div class="lines">
          <div class="line" *ngFor="let l of lines(); let i = index">
            <select [value]="l.key" (change)="setKey(i, $any($event.target).value)">
              <option value="">Article, produit ou lot…</option>
              <option *ngFor="let o of options()" [value]="o.key" [disabled]="o.available === 0">
                {{ o.label }}{{ o.available !== null ? ' · ' + (o.available | number: '1.0-0') + ' dispo.' : '' }}
              </option>
            </select>
            <div class="line-nums">
              <label>Qté <input inputmode="decimal" [value]="l.qty" (input)="set(i, 'qty', $any($event.target).value)" /></label>
              <label>Prix <input inputmode="numeric" [value]="l.price" (input)="set(i, 'price', $any($event.target).value)" /></label>
              <span class="line-total">{{ lineTotal(l) | number: '1.0-0' }}</span>
              <button type="button" class="ghost rm" aria-label="Retirer la ligne" (click)="remove(i)" *ngIf="lines().length > 1">×</button>
            </div>
            <small class="err" *ngIf="overStock(l)">Plus que le stock disponible ({{ opt(l.key)?.available }}).</small>
          </div>
          <button type="button" class="ghost add" (click)="add()">+ Ajouter une ligne</button>
        </div>

        <div class="two">
          <label>
            Paiement
            <select [value]="dueDays()" (change)="dueDays.set(+$any($event.target).value)">
              <option [value]="0">Comptant</option>
              <option [value]="7">À 7 jours</option>
              <option [value]="15">À 15 jours</option>
              <option [value]="30">À 30 jours</option>
            </select>
          </label>
          <div class="total">
            <span>Total</span>
            <strong>{{ total() | number: '1.0-0' }} FCFA</strong>
          </div>
        </div>
        <button type="submit" [disabled]="!canSave() || busy()">
          {{ busy() ? 'Enregistrement…' : 'Valider la vente' }}
        </button>
      </form>
    </app-drawer>
  `,
  styles: [
    `
      .lines {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }
      .line {
        display: flex;
        flex-direction: column;
        gap: 0.4rem;
        padding: 0.65rem;
        border: 1px solid var(--line);
        border-radius: var(--radius-sm);
      }
      .line-nums {
        display: grid;
        grid-template-columns: 1fr 1.3fr auto auto;
        gap: 0.5rem;
        align-items: end;
      }
      .line-nums label {
        font-size: 0.8rem;
      }
      .line-total {
        font-weight: 700;
        padding-bottom: 0.6rem;
        white-space: nowrap;
      }
      .rm {
        padding: 0.4rem 0.6rem;
        font-size: 1.1rem;
      }
      .add {
        align-self: flex-start;
      }
      .err {
        color: var(--danger, #b42318);
      }
      .total {
        display: flex;
        flex-direction: column;
        justify-content: flex-end;
        align-items: flex-end;
      }
      .total span {
        font-size: 0.85rem;
        color: var(--muted);
      }
      .total strong {
        font-size: 1.25rem;
      }
      .done {
        display: flex;
        flex-direction: column;
        gap: 0.6rem;
      }
      .done-title {
        font-size: 1.15rem;
        font-weight: 700;
        color: var(--brand, #166534);
        margin: 0;
      }
      .done-acts {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
      }
    `,
  ],
})
export class QuickSaleDrawerComponent implements OnChanges {
  private readonly api = inject(FarmApiService);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(AuthService);

  @Input() open = false;
  @Input() customerId: string | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() done = new EventEmitter<QuickSaleResult>();

  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly catalog = signal<SalesCatalog>({ products: [], batches: [] });
  readonly clients = signal<Partner[]>([]);
  readonly customer = signal('');
  readonly lines = signal<Line[]>([{ key: '', qty: '1', price: '' }]);
  readonly dueDays = signal(0);
  readonly result = signal<QuickSaleResult | null>(null);

  readonly options = computed<Option[]>(() => [
    ...this.catalog().products.map((p) => ({
      key: 'p:' + p.id,
      label: p.name,
      unit: p.unit,
      price: String(Math.round(Number(p.sale_price_xof || 0)) || ''),
      available: p.available === null ? null : Number(p.available),
    })),
    ...this.catalog().batches.map((b) => ({
      key: 'b:' + b.id,
      label: `Lot ${b.code} · ${b.name}`,
      unit: 'tête',
      price: '',
      available: b.current_count,
    })),
  ]);
  readonly total = computed(() => this.lines().reduce((s, l) => s + this.lineTotal(l), 0));
  readonly canSave = computed(
    () =>
      !!this.customer() &&
      this.lines().length > 0 &&
      this.lines().every(
        (l) => l.key && Number(l.qty) > 0 && Number(l.price) >= 0 && l.price !== '' && !this.overStock(l)
      )
  );

  ngOnChanges(): void {
    if (this.open) this.load();
  }

  private load(): void {
    this.result.set(null);
    this.loading.set(true);
    forkJoin({
      catalog: this.api.salesCatalog().pipe(catchError(() => of({ products: [], batches: [] } as SalesCatalog))),
      partners: this.api.listPartners().pipe(catchError(() => of({ results: [] as Partner[] }))),
    }).subscribe((res) => {
      this.catalog.set(res.catalog);
      this.clients.set(
        (res.partners.results || []).filter((p) => ['CLIENT', 'CLIENT_SUPPLIER'].includes(p.partner_type))
      );
      this.customer.set(this.customerId ?? '');
      this.lines.set([{ key: '', qty: '1', price: '' }]);
      this.dueDays.set(0);
      this.loading.set(false);
    });
  }

  opt(key: string): Option | undefined {
    return this.options().find((o) => o.key === key);
  }

  lineTotal(l: Line): number {
    return Math.round((Number(l.qty) || 0) * (Number(l.price) || 0));
  }

  overStock(l: Line): boolean {
    const o = this.opt(l.key);
    return !!o && o.available !== null && Number(l.qty) > o.available;
  }

  setKey(i: number, key: string): void {
    const o = this.opt(key);
    this.lines.update((ls) => ls.map((l, j) => (j === i ? { ...l, key, price: o?.price || l.price } : l)));
  }

  set(i: number, field: 'qty' | 'price', value: string): void {
    this.lines.update((ls) => ls.map((l, j) => (j === i ? { ...l, [field]: value.replace(',', '.') } : l)));
  }

  add(): void {
    this.lines.update((ls) => [...ls, { key: '', qty: '1', price: '' }]);
  }

  remove(i: number): void {
    this.lines.update((ls) => ls.filter((_, j) => j !== i));
  }

  restart(): void {
    this.result.set(null);
    this.lines.set([{ key: '', qty: '1', price: '' }]);
  }

  save(): void {
    if (!this.canSave()) return;
    this.busy.set(true);
    const lines = this.lines().map((l) => {
      const [kind, id] = l.key.split(':');
      return {
        [kind === 'p' ? 'product' : 'batch']: id,
        quantity: l.qty,
        unit_price_xof: String(Math.round(Number(l.price))),
      };
    });
    this.api
      .quickSale({ customer: this.customer(), lines, due_days: this.dueDays() })
      .subscribe({
        next: (r) => {
          this.busy.set(false);
          this.result.set(r);
          this.toast.ok(`Vente enregistrée : facture ${r.invoice.number}.`);
          this.done.emit(r);
        },
        error: (err) => {
          this.busy.set(false);
          const e = err?.error;
          this.toast.error(e?.detail || (e && JSON.stringify(e).slice(0, 200)) || 'Vente refusée.');
        },
      });
  }

  shareLink(): string {
    const r = this.result();
    if (!r) return '';
    const phone = this.clients().find((c) => c.id === this.customer())?.phone;
    return whatsappLink(phone, invoiceMessage(r.invoice, this.auth.activeFarm()?.name || 'La ferme'));
  }

  pdf(): void {
    const r = this.result();
    if (!r) return;
    this.api.downloadInvoicePdf(r.invoice.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `facture-${r.invoice.number}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.toast.error('PDF impossible.'),
    });
  }
}
