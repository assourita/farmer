import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { apiErrorMessage } from '../../core/api-errors';
import { SaasPayment } from '../../core/operations-api.service';
import { PlatformApiService } from '../../core/platform-api.service';

/** Paiements d’abonnement déclarés par les propriétaires. */
@Component({
  selector: 'app-platform-payments',
  standalone: true,
  imports: [NgIf, NgFor, DatePipe, DecimalPipe],
  styleUrls: ['./platform-pages.scss'],
  template: `
    <section class="plat-page">
      <header class="plat-head">
        <h1>Paiements d’abonnement</h1>
        <p>Vérifiez la somme reçue avant de confirmer : l’abonnement est alors prolongé.</p>
      </header>
      <p class="plat-msg ok" role="status" *ngIf="msg()">{{ msg() }}</p>
      <p class="plat-msg err" role="alert" *ngIf="error()">{{ error() }}</p>
      <div class="plat-panel">
        <table class="stack plat-table" *ngIf="payments().length; else none">
          <thead><tr><th>Ferme</th><th>Formule</th><th>Montant</th><th>Moyen</th><th>Déclaré le</th><th>Statut</th><th></th></tr></thead>
          <tbody>
            <tr *ngFor="let p of payments()">
              <td data-label="Ferme"><strong>{{ p.farm_name }}</strong></td>
              <td data-label="Formule">{{ p.plan_name || '—' }}{{ p.duration_days ? ' · ' + p.duration_days + ' jours' : '' }}</td>
              <td data-label="Montant">{{ +p.amount_xof | number: '1.0-0' }} FCFA</td>
              <td data-label="Moyen">{{ p.method_label }}<div class="plat-muted">{{ p.reference }}</div></td>
              <td data-label="Déclaré le">{{ p.created_at | date: 'dd/MM/yyyy' }}</td>
              <td data-label="Statut">{{ p.status_label }}</td>
              <td>
                <div class="actions" *ngIf="p.status === 'PENDING'">
                  <button type="button" class="plat-btn ok" [disabled]="busy()" (click)="decide(p, true)">Confirmer</button>
                  <button type="button" class="plat-btn warn" [disabled]="busy()" (click)="decide(p, false)">Refuser</button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
        <ng-template #none><p class="plat-muted">{{ loading() ? 'Chargement…' : 'Aucun paiement.' }}</p></ng-template>
      </div>
    </section>
  `,
})
export class PlatformPaymentsComponent implements OnInit {
  private readonly api = inject(PlatformApiService);
  readonly payments = signal<SaasPayment[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly msg = signal('');
  readonly error = signal('');

  ngOnInit(): void {
    this.api.listPayments().subscribe({
      next: (list) => {
        this.payments.set(
          [...list].sort((a, b) => Number(b.status === 'PENDING') - Number(a.status === 'PENDING'))
        );
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Chargement impossible.'));
      },
    });
  }

  decide(p: SaasPayment, accept: boolean): void {
    this.busy.set(true);
    this.msg.set('');
    this.error.set('');
    this.api.decidePayment(p.id, accept).subscribe({
      next: (fresh) => {
        this.busy.set(false);
        this.payments.update((l) => l.map((x) => (x.id === fresh.id ? fresh : x)));
        this.msg.set(accept ? `Abonnement de ${p.farm_name} prolongé.` : `Paiement de ${p.farm_name} refusé.`);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Opération impossible.'));
      },
    });
  }
}
