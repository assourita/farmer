import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { pendingApproval } from '../../core/operations-api.service';
import { FarmApiService } from '../../core/farm-api.service';
import { CashAccount } from '../../core/models';
import { PremiumApiService, ReceiptDraft } from '../../core/premium-api.service';
import { toastSignals } from '../../core/toast.service';
import { IconComponent } from '../../shared/icon.component';

const CATEGORY_LABEL: Record<string, string> = { FEED: 'Aliment', HEALTH: 'Soins', OTHER: 'Divers' };

/** Lecteur de reçus : photo d'une facture d'aliment → dépense préremplie. */
@Component({
  selector: 'app-receipts',
  standalone: true,
  imports: [NgFor, NgIf, DecimalPipe, ReactiveFormsModule, IconComponent],
  templateUrl: './receipts.component.html',
  styleUrl: './receipts.component.scss',
})
export class ReceiptsComponent implements OnInit {
  private readonly premium = inject(PremiumApiService);
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly preview = signal<string | null>(null);
  readonly reading = signal(false);
  readonly draft = signal<ReceiptDraft | null>(null);
  readonly sandbox = signal(false);
  readonly accounts = signal<CashAccount[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);
  readonly categories = Object.entries(CATEGORY_LABEL);

  /** Le gérant prépare la dépense ; elle sort de la caisse après l’accord du propriétaire. */
  readonly canRecord = computed(() =>
    this.auth.hasAnyPermission('treasury.manage', 'finance.approve')
  );
  readonly needsApproval = computed(() => !this.auth.canApproveFinancial());

  readonly form = this.fb.nonNullable.group({
    account_id: ['', Validators.required],
    amount_xof: [0, [Validators.required, Validators.min(1)]],
    category: ['FEED', Validators.required],
    reference: [''],
    notes: [''],
  });

  ngOnInit(): void {
    this.api.listCashAccounts().subscribe({ next: (res) => this.accounts.set(res.results) });
  }

  pick(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (this.preview()) URL.revokeObjectURL(this.preview()!);
    this.preview.set(URL.createObjectURL(file));
    this.draft.set(null);
    this.reading.set(true);
    this.premium.readReceipt(file).subscribe({
      next: (res) => {
        this.reading.set(false);
        this.sandbox.set(res.sandbox);
        this.draft.set(res.draft);
        const d = res.draft;
        this.form.reset({
          account_id: this.accounts()[0]?.id ?? '',
          amount_xof: d.total_xof ?? 0,
          category: d.category,
          reference: [d.supplier, d.number].filter(Boolean).join(' · ').slice(0, 120),
          notes: [d.description, d.date ? `facture du ${d.date}` : ''].filter(Boolean).join(' — '),
        });
      },
      error: (err) => {
        this.reading.set(false);
        this.error.set(apiErrorMessage(err, 'Lecture impossible. Reprenez la photo bien à plat.'));
      },
    });
  }

  record(): void {
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.api
      .createTreasuryMovement({
        account_id: v.account_id,
        tx_type: 'OUT',
        amount_xof: String(v.amount_xof),
        category: v.category,
        reference: v.reference,
        notes: v.notes,
      })
      .subscribe({
        next: (res) => {
          this.saving.set(false);
          this.message.set(
            pendingApproval(res)?.detail ??
              `Dépense de ${v.amount_xof.toLocaleString('fr-FR')} FCFA enregistrée.`
          );
          this.draft.set(null);
          this.preview.set(null);
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Dépense refusée.'));
        },
      });
  }

  confidenceLabel(c: number): string {
    return c >= 0.75 ? 'Lecture fiable' : c >= 0.5 ? 'À vérifier' : 'Lecture partielle : vérifiez chaque champ';
  }
}
