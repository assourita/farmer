import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-errors';
import {
  OperationsApiService,
  OwnerSubscription,
  SaasPayment,
  SaasPlan,
} from '../../core/operations-api.service';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent, IconComponent, KpiComponent, LoadingStateComponent } from '../../shared';
import { LabelPipe } from '../../shared/label.pipe';

/** Le propriétaire suit l’abonnement de sa ferme et déclare ses paiements. */
@Component({
  selector: 'app-subscription',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    DrawerComponent,
    IconComponent,
    KpiComponent,
    LoadingStateComponent,
    LabelPipe,
  ],
  templateUrl: './subscription.component.html',
})
export class SubscriptionComponent implements OnInit {
  private readonly ops = inject(OperationsApiService);
  private readonly fb = inject(FormBuilder);

  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);
  readonly data = signal<OwnerSubscription | null>(null);
  readonly chosen = signal<SaasPlan | null>(null);

  readonly endsAt = computed(() => this.data()?.subscription?.ends_at ?? this.data()?.license?.ends_at ?? null);
  readonly daysLeft = computed(() => {
    const end = this.endsAt();
    if (!end) return null;
    return Math.ceil((new Date(end).getTime() - Date.now()) / 86400000);
  });
  readonly waiting = computed(() => this.data()?.payments.find((p) => p.status === 'PENDING') ?? null);

  readonly form = this.fb.nonNullable.group({
    periods: [1, [Validators.required, Validators.min(1), Validators.max(24)]],
    method: ['MOBILE_MONEY', Validators.required],
    reference: [''],
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.ops.subscription().subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Chargement de l’abonnement impossible.'));
      },
    });
  }

  period(plan: SaasPlan): string {
    return { MONTHLY: 'par mois', QUARTERLY: 'par trimestre', YEARLY: 'par an', ANNUAL: 'par an' }[plan.billing_period] ?? '';
  }

  limits(plan: SaasPlan): string {
    return [
      plan.max_users ? `${plan.max_users} comptes` : '',
      plan.max_animals ? `${plan.max_animals.toLocaleString('fr-FR')} animaux` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  choose(plan: SaasPlan): void {
    this.form.reset({ periods: 1, method: 'MOBILE_MONEY', reference: '' });
    this.chosen.set(plan);
  }

  tone(p: SaasPayment): string {
    return { PENDING: 'amber', CONFIRMED: '', FAILED: 'red', REFUNDED: 'grey' }[p.status] ?? 'grey';
  }

  pay(plan: SaasPlan): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.ops.renew({ plan: plan.id, ...this.form.getRawValue() }).subscribe({
      next: () => {
        this.saving.set(false);
        this.chosen.set(null);
        this.message.set('Paiement déclaré. L’abonnement est prolongé dès sa confirmation.');
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Déclaration du paiement impossible.'));
      },
    });
  }
}
