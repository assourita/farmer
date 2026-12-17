import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf, SlicePipe } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { CashAccount, TreasuryTransaction } from '../../core/models';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-treasury',
  standalone: true,
  imports: [LabelPipe, TonePipe, NgFor, NgIf, ReactiveFormsModule, DecimalPipe, SlicePipe],
  templateUrl: './treasury.component.html',
  styleUrl: './treasury.component.scss',
})
export class TreasuryComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly canManage = computed(() =>
    this.auth.hasPermission('treasury.manage')
  );
  /** Sortie hors facture : gérant uniquement. */
  readonly canPayOut = computed(() => this.auth.canApproveFinancial());

  readonly accounts = signal<CashAccount[]>([]);
  readonly transactions = signal<TreasuryTransaction[]>([]);
  readonly filterAccountId = signal('');
  readonly message = signal('');
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    code: ['', Validators.required],
    name: ['', Validators.required],
    account_type: ['CASH'],
  });

  readonly moveForm = this.fb.nonNullable.group({
    account_id: ['', Validators.required],
    tx_type: ['IN'],
    amount_xof: ['', Validators.required],
    category: [''],
    reference: [''],
    notes: [''],
  });

  readonly transferForm = this.fb.nonNullable.group({
    from_account_id: ['', Validators.required],
    to_account_id: ['', Validators.required],
    amount_xof: ['', Validators.required],
    notes: [''],
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.api.listCashAccounts().subscribe({
      next: (res) => this.accounts.set(res.results),
      error: () => this.error.set('Chargement trésorerie impossible.'),
    });
    this.loadTransactions();
  }

  loadTransactions(): void {
    this.api.listTreasuryTransactions(this.filterAccountId()).subscribe({
      next: (res) => this.transactions.set(res.results),
      error: () => this.error.set('Chargement journal impossible.'),
    });
  }

  filterAccount(id: string): void {
    this.filterAccountId.set(id);
    this.moveForm.patchValue({ account_id: id });
    this.loadTransactions();
  }

  clearFilter(): void {
    this.filterAccountId.set('');
    this.loadTransactions();
  }

  create(): void {
    if (this.form.invalid) return;
    this.api.createCashAccount(this.form.getRawValue()).subscribe({
      next: () => {
        this.message.set('Compte créé (solde 0).');
        this.form.patchValue({ code: '', name: '' });
        this.reload();
      },
      error: () => this.error.set('Création compte impossible.'),
    });
  }

  move(): void {
    if (this.moveForm.invalid) return;
    this.api.createTreasuryMovement(this.moveForm.getRawValue()).subscribe({
      next: () => {
        this.message.set('Mouvement de trésorerie enregistré.');
        this.moveForm.patchValue({ amount_xof: '', category: '', reference: '', notes: '' });
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Mouvement refusé.'),
    });
  }

  transfer(): void {
    if (this.transferForm.invalid) return;
    const v = this.transferForm.getRawValue();
    if (v.from_account_id === v.to_account_id) {
      this.error.set('Comptes source et destination doivent différer.');
      return;
    }
    this.api.transferTreasury(v).subscribe({
      next: () => {
        this.message.set('Transfert effectué.');
        this.transferForm.patchValue({ amount_xof: '', notes: '' });
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Transfert refusé.'),
    });
  }

  accountLabel(id: string): string {
    const a = this.accounts().find((x) => x.id === id);
    return a ? `${a.code} ${a.name}` : id.slice(0, 8);
  }

  totalBalance(): number {
    return this.accounts().reduce((s, a) => s + Number(a.balance_xof || 0), 0);
  }
}
