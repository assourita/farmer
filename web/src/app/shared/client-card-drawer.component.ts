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
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { OperatorFunction, forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { FarmApiService } from '../core/farm-api.service';
import { Invoice, Partner, PartnerBalance } from '../core/models';
import { invoiceMessage, telLink, whatsappLink } from '../core/whatsapp';
import { DrawerComponent } from './drawer.component';
import { LabelPipe } from './label.pipe';

type Doc = { kind: string; number: string; date: string; amount: string; status: string; invoice?: Invoice };
type Paged<T> = { results: T[] };

/** Fiche client : solde, chiffre d'affaires, documents, appeler, WhatsApp, nouvelle vente. */
@Component({
  selector: 'app-client-card-drawer',
  standalone: true,
  imports: [NgIf, NgFor, DecimalPipe, DatePipe, LabelPipe, DrawerComponent],
  template: `
    <app-drawer [title]="partner()?.name || 'Client'" [subtitle]="subtitle()" [open]="open" (closed)="closed.emit()">
      <p class="muted" *ngIf="loading()">Chargement…</p>
      <ng-container *ngIf="!loading() && partner() as p">
        <div class="stats">
          <div><span>Ventes {{ year }}</span><strong>{{ salesYear() | number: '1.0-0' }}</strong></div>
          <div [class.due]="due() > 0"><span>Solde dû</span><strong>{{ due() | number: '1.0-0' }}</strong></div>
          <div [class.due]="late() > 0"><span>En retard</span><strong>{{ late() | number: '1.0-0' }}</strong></div>
        </div>

        <div class="acts">
          <a class="btn-o" *ngIf="tel()" [href]="tel()">Appeler</a>
          <a class="btn-o" [href]="waLink()" target="_blank" rel="noopener">WhatsApp</a>
          <button type="button" class="btn-p" *ngIf="canSell" (click)="newSale.emit(p.id)">Nouvelle vente</button>
          <button type="button" class="btn-p" *ngIf="canCollect && due() > 0" (click)="collect.emit(p.id)">Encaisser</button>
        </div>

        <h3>Documents</h3>
        <div class="doc" *ngFor="let d of docs()">
          <span class="doc-main">
            <strong>{{ d.number }} · {{ d.kind }}</strong>
            <small>{{ d.date | date: 'dd/MM/yyyy' }} · {{ d.amount | number: '1.0-0' }} FCFA</small>
          </span>
          <span class="badge" [class.amber]="d.status === 'PARTIALLY_PAID' || d.status === 'ISSUED'" [class.green]="d.status === 'PAID' || d.status === 'DELIVERED'">
            {{ d.invoice?.days_overdue ? 'Retard ' + d.invoice?.days_overdue + ' j' : (d.status | label) }}
          </span>
          <a
            class="ghost remind"
            *ngIf="d.invoice && d.invoice.days_overdue"
            [href]="remindLink(d.invoice)"
            target="_blank"
            rel="noopener"
            >Relancer</a
          >
        </div>
        <p class="muted" *ngIf="!docs().length">Aucun document pour ce client.</p>
      </ng-container>
    </app-drawer>
  `,
  styles: [
    `
      .stats {
        display: grid;
        grid-template-columns: repeat(3, minmax(0, 1fr));
        gap: 0.5rem;
      }
      .stats div {
        padding: 0.6rem;
        border-radius: var(--radius-sm);
        background: var(--surface-3);
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .stats span {
        font-size: 0.75rem;
        color: var(--muted);
      }
      .stats strong {
        font-size: 1.05rem;
      }
      .stats .due strong {
        color: var(--danger, #b42318);
      }
      .acts {
        display: flex;
        flex-wrap: wrap;
        gap: 0.5rem;
        margin: 1rem 0;
      }
      h3 {
        font-size: 0.95rem;
        margin: 0.5rem 0;
      }
      .doc {
        display: flex;
        align-items: center;
        gap: 0.5rem;
        padding: 0.55rem 0;
        border-top: 1px solid var(--line);
      }
      .doc-main {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .doc-main small {
        color: var(--muted);
      }
      .remind {
        font-size: 0.85rem;
      }
    `,
  ],
})
export class ClientCardDrawerComponent implements OnChanges {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);

  @Input() open = false;
  @Input() partnerId: string | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() newSale = new EventEmitter<string>();
  @Output() collect = new EventEmitter<string>();

  readonly year = new Date().getFullYear();
  readonly canSell = this.auth.hasAnyPermission('sales.manage');
  readonly canCollect = this.auth.hasAnyPermission('payments.record');
  readonly loading = signal(false);
  readonly partner = signal<Partner | null>(null);
  readonly balance = signal<PartnerBalance | null>(null);
  readonly invoices = signal<Invoice[]>([]);
  readonly docs = signal<Doc[]>([]);

  readonly subtitle = computed(() => {
    const p = this.partner();
    return p ? [p.phone, p.city].filter(Boolean).join(' · ') : '';
  });
  readonly tel = computed(() => telLink(this.partner()?.phone));
  readonly openInv = computed(() =>
    this.invoices().filter((i) => ['ISSUED', 'PARTIALLY_PAID'].includes(i.status))
  );
  readonly due = computed(() => {
    const b = this.balance();
    if (b) return Number(b.receivable_xof || 0);
    return this.openInv().reduce((s, i) => s + Number(i.balance_due_xof || 0), 0);
  });
  readonly late = computed(() =>
    this.openInv()
      .filter((i) => i.days_overdue)
      .reduce((s, i) => s + Number(i.balance_due_xof || 0), 0)
  );
  readonly salesYear = computed(() =>
    this.invoices()
      .filter((i) => i.status !== 'CANCELLED' && String(i.issued_at || '').startsWith(String(this.year)))
      .reduce((s, i) => s + Number(i.total_xof || 0), 0)
  );

  ngOnChanges(): void {
    if (this.open && this.partnerId) this.load(this.partnerId);
  }

  private load(id: string): void {
    this.loading.set(true);
    const q = { page_size: 100 };
    const none = <T>(): OperatorFunction<Paged<T>, Paged<T>> =>
      catchError(() => of({ results: [] as T[] }));
    forkJoin({
      one: this.api.getPartner(id).pipe(catchError(() => of(null))),
      balance: this.api.partnerBalance(id).pipe(catchError(() => of(null))),
      invoices: this.api.list<Invoice>('invoices', { ...q, partner: id, invoice_type: 'CUSTOMER' }).pipe(none<Invoice>()),
      orders: this.api
        .list<{ number: string; ordered_at: string; total_xof: string; status: string }>('sales/orders', { ...q, customer: id })
        .pipe(none<{ number: string; ordered_at: string; total_xof: string; status: string }>()),
      quotes: this.api
        .list<{ number: string; quoted_at: string; total_xof: string; status: string }>('sales/quotes', { ...q, customer: id })
        .pipe(none<{ number: string; quoted_at: string; total_xof: string; status: string }>()),
    }).subscribe((r) => {
      this.partner.set(r.one);
      this.balance.set(r.balance);
      this.invoices.set(r.invoices.results || []);
      const docs: Doc[] = [
        ...(r.invoices.results || []).map((i) => ({
          kind: 'Facture',
          number: i.number,
          date: String(i.issued_at || ''),
          amount: i.total_xof,
          status: i.status,
          invoice: i,
        })),
        ...(r.orders.results || []).map((o) => ({
          kind: 'Commande',
          number: o.number,
          date: o.ordered_at,
          amount: o.total_xof,
          status: o.status,
        })),
        ...(r.quotes.results || []).map((d) => ({
          kind: 'Devis',
          number: d.number,
          date: d.quoted_at,
          amount: d.total_xof,
          status: d.status,
        })),
      ].sort((a, b) => b.date.localeCompare(a.date));
      this.docs.set(docs.slice(0, 15));
      this.loading.set(false);
    });
  }

  waLink(): string {
    const p = this.partner();
    const farm = this.auth.activeFarm()?.name || 'La ferme';
    return whatsappLink(p?.phone, `Bonjour ${p?.name ?? ''}, ici ${farm}.`);
  }

  remindLink(inv: Invoice): string {
    return whatsappLink(this.partner()?.phone, invoiceMessage(inv, this.auth.activeFarm()?.name || 'La ferme'));
  }
}
