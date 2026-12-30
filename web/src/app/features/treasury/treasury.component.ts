import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { pendingApproval } from '../../core/operations-api.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { CashAccount, TreasuryTransaction } from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';
import { ListToolsComponent } from '../../shared/list-tools.component';
import { PagerComponent } from '../../shared/pager.component';

type Drawer = 'in' | 'out' | 'transfer' | 'account' | null;

const ACCOUNT_TYPES: Record<string, string> = {
  CASH: 'Caisse',
  BANK: 'Banque',
  MOBILE_MONEY: 'Mobile Money',
  OTHER: 'Autre',
};

@Component({
  selector: 'app-treasury',
  standalone: true,
  imports: [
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
  templateUrl: './treasury.component.html',
  styleUrl: './treasury.component.scss',
})
export class TreasuryComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly canManage = computed(() => this.auth.hasPermission('treasury.manage'));
  /** Le gérant prépare la dépense ; elle sort de la caisse après l’accord du propriétaire. */
  readonly canPayOut = computed(() =>
    this.auth.hasAnyPermission('treasury.manage', 'finance.approve')
  );
  readonly needsApproval = computed(() => !this.auth.canApproveFinancial());

  readonly accounts = signal<CashAccount[]>([]);
  readonly journal = new ListStore<TreasuryTransaction>((q) =>
    this.api.list('treasury/transactions', q)
  );
  readonly drawer = signal<Drawer>(null);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);
  readonly accountTypes = Object.entries(ACCOUNT_TYPES);

  readonly total = computed(() =>
    this.accounts().reduce((sum, a) => sum + Number(a.balance_xof || 0), 0)
  );
  readonly activeAccount = computed(() => String(this.journal.filters()['account'] ?? ''));

  readonly columns: CsvColumn<TreasuryTransaction>[] = [
    { title: 'Date', value: (t) => t.occurred_at.slice(0, 16).replace('T', ' ') },
    { title: 'Compte', value: (t) => this.accountName(t.account) },
    { title: 'Libellé', value: (t) => this.wording(t) },
    { title: 'Type', value: (t) => this.kind(t) },
    { title: 'Montant (FCFA)', value: (t) => this.signed(t) },
    { title: 'Solde après (FCFA)', value: (t) => t.balance_after_xof },
    { title: 'Pièce', value: (t) => t.reference },
  ];

  readonly moveForm = this.fb.nonNullable.group({
    account_id: ['', Validators.required],
    amount_xof: ['', [Validators.required, Validators.min(1)]],
    category: [''],
    reference: [''],
    notes: [''],
  });

  readonly transferForm = this.fb.nonNullable.group({
    from_account_id: ['', Validators.required],
    to_account_id: ['', Validators.required],
    amount_xof: ['', [Validators.required, Validators.min(1)]],
    notes: [''],
  });

  readonly accountForm = this.fb.nonNullable.group({
    code: ['', Validators.required],
    name: ['', Validators.required],
    account_type: ['CASH'],
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.journal.reload();
    this.api.listCashAccounts().subscribe({
      next: (res) => {
        this.accounts.set(res.results);
        if (!this.moveForm.value.account_id) {
          this.moveForm.patchValue({ account_id: res.results[0]?.id ?? '' });
        }
      },
      error: () => this.error.set('Chargement des comptes impossible.'),
    });
  }

  showAccount(id: string): void {
    this.journal.setFilter('account', id);
  }

  open(kind: Exclude<Drawer, null>): void {
    const account = this.activeAccount() || this.accounts()[0]?.id || '';
    if (kind === 'in' || kind === 'out') {
      this.moveForm.reset({ account_id: account, amount_xof: '', category: '', reference: '', notes: '' });
    } else if (kind === 'transfer') {
      this.transferForm.reset({ from_account_id: account, to_account_id: '', amount_xof: '', notes: '' });
    }
    this.drawer.set(kind);
  }

  move(): void {
    const kind = this.drawer();
    if (this.moveForm.invalid || this.saving() || (kind !== 'in' && kind !== 'out')) return;
    this.saving.set(true);
    this.api
      .createTreasuryMovement({ ...this.moveForm.getRawValue(), tx_type: kind === 'in' ? 'IN' : 'OUT' })
      .subscribe({
        next: (res) =>
          this.done(
            pendingApproval(res)?.detail ??
              (kind === 'in' ? 'Entrée enregistrée.' : 'Sortie enregistrée.')
          ),
        error: (e) => this.failed(e?.error?.detail || 'Opération refusée.'),
      });
  }

  transfer(): void {
    if (this.transferForm.invalid || this.saving()) return;
    const v = this.transferForm.getRawValue();
    if (v.from_account_id === v.to_account_id) {
      this.error.set('Choisissez deux comptes différents.');
      return;
    }
    this.saving.set(true);
    this.api.transferTreasury(v).subscribe({
      next: () => this.done('Transfert effectué.'),
      error: (e) => this.failed(e?.error?.detail || 'Transfert refusé.'),
    });
  }

  createAccount(): void {
    if (this.accountForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.api.createCashAccount(this.accountForm.getRawValue()).subscribe({
      next: () => {
        this.accountForm.reset({ code: '', name: '', account_type: 'CASH' });
        this.done('Compte créé, avec un solde de 0 FCFA.');
      },
      error: () => this.failed('Création impossible. Vérifiez que le code n’existe pas déjà.'),
    });
  }

  private done(text: string): void {
    this.saving.set(false);
    this.drawer.set(null);
    this.message.set(text);
    this.reload();
  }

  private failed(text: string): void {
    this.saving.set(false);
    this.error.set(text);
  }

  typeLabel(type: string): string {
    return ACCOUNT_TYPES[type] || type;
  }

  accountName(id: string): string {
    return this.accounts().find((a) => a.id === id)?.name || '';
  }

  isTransfer(t: TreasuryTransaction): boolean {
    return t.category === 'TRANSFER' || t.tx_type === 'TRANSFER';
  }

  kind(t: TreasuryTransaction): string {
    if (this.isTransfer(t)) return 'Transfert';
    return t.tx_type === 'OUT' ? 'Sortie' : 'Entrée';
  }

  /** Montant signé : négatif pour une sortie, transferts sortants compris. */
  signed(t: TreasuryTransaction): number {
    const amount = Number(t.amount_xof || 0);
    return t.tx_type === 'OUT' ? -amount : amount;
  }

  wording(t: TreasuryTransaction): string {
    if (t.notes) return t.notes;
    if (this.isTransfer(t)) return t.tx_type === 'OUT' ? 'Transfert sortant' : 'Transfert entrant';
    return t.category || (t.tx_type === 'OUT' ? 'Sortie' : 'Entrée');
  }
}
