import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { BatchCost, PremiumApiService } from '../../core/premium-api.service';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';

/** Prix de revient en temps réel par lot et prix de vente minimum conseillé. */
@Component({
  selector: 'app-costs',
  standalone: true,
  imports: [NgFor, NgIf, DecimalPipe, ReactiveFormsModule, DrawerComponent, IconComponent],
  templateUrl: './costs.component.html',
  styleUrl: './costs.component.scss',
})
export class CostsComponent implements OnInit {
  private readonly premium = inject(PremiumApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly rows = signal<BatchCost[]>([]);
  readonly loading = signal(true);
  readonly editing = signal<BatchCost | null>(null);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly canEdit = computed(() => this.auth.hasAnyPermission('finance.approve', 'batches.manage'));
  readonly total = computed(() => this.rows().reduce((s, r) => s + r.costs.total_xof, 0));
  readonly missingPurchase = computed(() => this.rows().filter((r) => !r.has_acquisition_cost).length);

  readonly form = this.fb.nonNullable.group({
    acquisition_cost_xof: [0, [Validators.required, Validators.min(0)]],
    other_costs_xof: [0, [Validators.required, Validators.min(0)]],
    target_margin_pct: [20, [Validators.required, Validators.min(0), Validators.max(500)]],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.premium.listCosts().subscribe({
      next: (res) => {
        this.rows.set(res.results);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Coûts indisponibles.'));
      },
    });
  }

  share(r: BatchCost, part: keyof BatchCost['costs']): number {
    return r.costs.total_xof ? (r.costs[part] / r.costs.total_xof) * 100 : 0;
  }

  edit(r: BatchCost): void {
    this.editing.set(r);
    this.form.reset({
      acquisition_cost_xof: r.costs.acquisition_xof,
      other_costs_xof: r.costs.other_xof,
      target_margin_pct: r.target_margin_pct,
    });
  }

  save(): void {
    const r = this.editing();
    if (!r || this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.premium.updateEconomics(r.batch, this.form.getRawValue()).subscribe({
      next: (fresh) => {
        this.saving.set(false);
        this.rows.update((rows) => rows.map((x) => (x.batch === fresh.batch ? fresh : x)));
        this.editing.set(null);
        this.message.set(`Prix de revient de ${fresh.code} mis à jour.`);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Enregistrement refusé.'));
      },
    });
  }
}
