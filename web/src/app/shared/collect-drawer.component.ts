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
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { FarmApiService } from '../core/farm-api.service';
import { CashAccount, Invoice } from '../core/models';
import { ToastService } from '../core/toast.service';
import { DrawerComponent } from './drawer.component';

type Method = 'CASH' | 'MOBILE_MONEY' | 'BANK_TRANSFER' | 'CHECK';

/**
 * Encaissement client : un client, une ou plusieurs factures ouvertes,
 * le montant reçu est réparti de la plus ancienne à la plus récente.
 */
@Component({
  selector: 'app-collect-drawer',
  standalone: true,
  imports: [NgIf, NgFor, DecimalPipe, DatePipe, DrawerComponent],
  template: `
    <app-drawer
      title="Nouvel encaissement"
      subtitle="Paiement d'un client sur ses factures"
      [open]="open"
      (closed)="closed.emit()"
    >
      <p class="muted" *ngIf="loading()">Chargement…</p>
      <form class="drawer-form" *ngIf="!loading()" (submit)="$event.preventDefault(); save()">
        <label>
          Client
          <select [value]="partnerSel()" (change)="pickPartner($any($event.target).value)">
            <option value="">Choisir un client…</option>
            <option *ngFor="let c of clients()" [value]="c.id" [selected]="c.id === partnerSel()">
              {{ c.name }} · {{ c.due | number: '1.0-0' }} FCFA
            </option>
          </select>
        </label>
        <p class="muted" *ngIf="!clients().length">Aucune facture client à encaisser.</p>

        <fieldset class="inv-pick" *ngIf="partnerInvoices().length">
          <legend>Factures concernées</legend>
          <label class="inv" *ngFor="let inv of partnerInvoices()">
            <input type="checkbox" [checked]="checked().has(inv.id)" (change)="toggle(inv.id)" />
            <span class="inv-main">
              <strong>{{ inv.number }}</strong>
              <small [class.late]="inv.days_overdue">
                {{ inv.days_overdue ? 'En retard de ' + inv.days_overdue + ' j' : inv.due_at ? 'Échéance ' + (inv.due_at | date: 'dd/MM/yyyy') : 'Émise ' + (inv.issued_at | date: 'dd/MM/yyyy') }}
              </small>
            </span>
            <span class="inv-amt">{{ inv.balance_due_xof | number: '1.0-0' }}</span>
          </label>
        </fieldset>

        <ng-container *ngIf="partnerSel()">
          <label>
            Montant reçu (FCFA)
            <input inputmode="numeric" [value]="amount()" (input)="amount.set($any($event.target).value)" />
          </label>
          <p class="hint" *ngIf="amountNum() > 0 && amountNum() < selectedDue()">
            Paiement partiel : {{ selectedDue() - amountNum() | number: '1.0-0' }} FCFA resteront dus.
          </p>
          <p class="error" *ngIf="amountNum() > selectedDue()">
            Le montant dépasse le reste dû des factures cochées ({{ selectedDue() | number: '1.0-0' }} FCFA).
          </p>
          <div class="field">
            <span>Mode de paiement</span>
            <div class="segmented wrap">
              <button type="button" *ngFor="let m of methods" [class.active]="method() === m.code" (click)="pickMethod(m.code)">
                {{ m.label }}
              </button>
            </div>
          </div>
          <div class="two">
            <label>
              Compte
              <select [value]="accountId()" (change)="accountId.set($any($event.target).value)">
                <option *ngFor="let a of accounts()" [value]="a.id" [selected]="a.id === accountId()">{{ a.name }}</option>
              </select>
            </label>
            <label>
              Référence
              <input
                [placeholder]="method() === 'MOBILE_MONEY' ? 'N° de transaction' : method() === 'CHECK' ? 'N° de chèque' : 'Facultatif'"
                [value]="reference()"
                (input)="reference.set($any($event.target).value)"
              />
            </label>
          </div>
          <button type="submit" [disabled]="!canSave() || busy()">
            {{ busy() ? 'Enregistrement…' : 'Enregistrer l’encaissement' }}
          </button>
        </ng-container>
      </form>
    </app-drawer>
  `,
  styles: [
    `
      .inv-pick {
        border: 1px solid var(--line);
        border-radius: var(--radius-sm);
        padding: 0.5rem 0.75rem;
        margin: 0;
      }
      legend {
        font-size: 0.8rem;
        color: var(--muted);
        padding: 0 0.3rem;
      }
      .inv {
        display: flex;
        flex-direction: row;
        align-items: center;
        text-align: left;
        gap: 0.65rem;
        padding: 0.45rem 0;
        cursor: pointer;
      }
      .inv + .inv {
        border-top: 1px solid var(--line);
      }
      .inv input {
        width: auto;
      }
      .inv-main {
        flex: 1;
        display: flex;
        flex-direction: column;
        min-width: 0;
      }
      .inv-main small {
        color: var(--muted);
      }
      .inv-main small.late {
        color: var(--danger, #b42318);
        font-weight: 600;
      }
      .inv-amt {
        font-weight: 700;
        white-space: nowrap;
      }
      .field {
        display: flex;
        flex-direction: column;
        gap: 0.35rem;
      }
      .field > span {
        font-size: 0.85rem;
        font-weight: 600;
      }
      .segmented.wrap {
        flex-wrap: wrap;
        border-radius: var(--radius-sm);
      }
      .hint {
        margin: -0.5rem 0 0;
        color: var(--muted);
        font-size: 0.85rem;
      }
    `,
  ],
})
export class CollectDrawerComponent implements OnChanges {
  private readonly api = inject(FarmApiService);
  private readonly toast = inject(ToastService);

  @Input() open = false;
  /** Client présélectionné (fiche client, relance). */
  @Input() partnerId: string | null = null;
  @Output() closed = new EventEmitter<void>();
  @Output() done = new EventEmitter<void>();

  readonly methods: { code: Method; label: string }[] = [
    { code: 'CASH', label: 'Espèces' },
    { code: 'MOBILE_MONEY', label: 'Mobile Money' },
    { code: 'BANK_TRANSFER', label: 'Virement' },
    { code: 'CHECK', label: 'Chèque' },
  ];

  readonly loading = signal(false);
  readonly busy = signal(false);
  readonly invoices = signal<Invoice[]>([]);
  readonly accounts = signal<CashAccount[]>([]);
  readonly partnerSel = signal('');
  readonly checked = signal<Set<string>>(new Set());
  readonly amount = signal('');
  readonly method = signal<Method>('CASH');
  readonly accountId = signal('');
  readonly reference = signal('');

  readonly clients = computed(() => {
    const map = new Map<string, { id: string; name: string; due: number }>();
    for (const inv of this.invoices()) {
      const c = map.get(inv.partner) ?? { id: inv.partner, name: inv.partner_name || 'Client', due: 0 };
      c.due += Number(inv.balance_due_xof || 0);
      map.set(inv.partner, c);
    }
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  });

  /** Factures du client, la plus ancienne d'abord (ordre de répartition). */
  readonly partnerInvoices = computed(() =>
    this.invoices()
      .filter((i) => i.partner === this.partnerSel())
      .sort((a, b) =>
        String(a.due_at || a.issued_at || '').localeCompare(String(b.due_at || b.issued_at || ''))
      )
  );
  readonly selectedDue = computed(() =>
    this.partnerInvoices()
      .filter((i) => this.checked().has(i.id))
      .reduce((s, i) => s + Number(i.balance_due_xof || 0), 0)
  );
  readonly amountNum = computed(() => Math.round(Number(String(this.amount()).replace(/\s/g, '')) || 0));
  readonly canSave = computed(
    () =>
      !!this.partnerSel() &&
      this.checked().size > 0 &&
      this.amountNum() > 0 &&
      this.amountNum() <= this.selectedDue()
  );

  ngOnChanges(): void {
    if (this.open) this.load();
  }

  private load(): void {
    this.loading.set(true);
    forkJoin({
      invoices: this.api
        .openInvoices({ invoice_type: 'CUSTOMER' })
        .pipe(catchError(() => of({ results: [] as Invoice[] }))),
      accounts: this.api
        .listCashAccounts()
        .pipe(catchError(() => of({ results: [] as CashAccount[] }))),
    }).subscribe((res) => {
      this.invoices.set(res.invoices.results || []);
      this.accounts.set(res.accounts.results || []);
      this.loading.set(false);
      this.method.set('CASH');
      this.reference.set('');
      this.pickPartner(
        this.partnerId && this.clients().some((c) => c.id === this.partnerId) ? this.partnerId : ''
      );
    });
  }

  pickPartner(id: string): void {
    this.partnerSel.set(id);
    this.checked.set(new Set(this.partnerInvoices().map((i) => i.id)));
    this.amount.set(this.selectedDue() ? String(this.selectedDue()) : '');
    this.pickMethod(this.method());
  }

  toggle(id: string): void {
    const next = new Set(this.checked());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.checked.set(next);
    this.amount.set(String(this.selectedDue()));
  }

  /** Propose le compte qui correspond au mode (Mobile Money, banque, caisse). */
  pickMethod(m: Method): void {
    this.method.set(m);
    const want = m === 'MOBILE_MONEY' ? 'MOBILE' : m === 'CASH' ? 'CASH' : 'BANK';
    const acc =
      this.accounts().find((a) => (a.account_type || '').toUpperCase().includes(want)) ??
      this.accounts()[0];
    this.accountId.set(acc?.id ?? '');
  }

  save(): void {
    if (!this.canSave()) return;
    let rest = this.amountNum();
    const allocations: { invoice_id: string; amount_xof: string }[] = [];
    for (const inv of this.partnerInvoices()) {
      if (!this.checked().has(inv.id) || rest <= 0) continue;
      const part = Math.min(rest, Number(inv.balance_due_xof || 0));
      if (part > 0) allocations.push({ invoice_id: inv.id, amount_xof: String(part) });
      rest -= part;
    }
    const ref = this.reference().trim();
    this.busy.set(true);
    this.api
      .recordPayment({
        direction: 'INBOUND',
        method: this.method(),
        amount_xof: String(this.amountNum()),
        paid_at: new Date().toISOString(),
        partner_id: this.partnerSel(),
        cash_account_id: this.accountId() || undefined,
        reference: ref,
        mm_transaction_ref: this.method() === 'MOBILE_MONEY' ? ref : '',
        check_number: this.method() === 'CHECK' ? ref : '',
        allocations,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          const name = this.clients().find((c) => c.id === this.partnerSel())?.name ?? 'client';
          this.toast.ok(`Encaissement de ${this.amountNum().toLocaleString('fr-FR')} FCFA enregistré (${name}).`);
          this.done.emit();
          this.closed.emit();
        },
        error: (err) => {
          this.busy.set(false);
          this.toast.error(err?.error?.detail || 'Encaissement refusé.');
        },
      });
  }
}
