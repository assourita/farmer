import { Component, inject } from '@angular/core';
import { NgIf } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';

/** Page publique où l'opérateur Mobile Money renvoie le client après paiement. */
@Component({
  selector: 'app-payment-return',
  standalone: true,
  imports: [NgIf, RouterLink],
  template: `
    <main class="pr">
      <div class="pr-card">
        <span class="mark">FM</span>
        <ng-container *ngIf="ok; else ko">
          <h1>Merci pour votre paiement</h1>
          <p>
            L’opérateur confirme la transaction à la ferme dans quelques instants.
            Vous recevrez votre reçu par message.
          </p>
        </ng-container>
        <ng-template #ko>
          <h1>Paiement non abouti</h1>
          <p>
            Aucun montant n’a été prélevé. Vous pouvez réessayer depuis le lien reçu
            ou contacter la ferme.
          </p>
        </ng-template>
        <a routerLink="/login">FARM MANAGER</a>
      </div>
    </main>
  `,
  styles: [
    `
      .pr { min-height: 100vh; display: grid; place-items: center; background: var(--bg); padding: 1.5rem; }
      .pr-card { background: var(--surface); border-radius: var(--radius); padding: 2rem; max-width: 26rem; text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,.08); }
      .mark { display: inline-grid; place-items: center; width: 2.6rem; height: 2.6rem; border-radius: 999px; background: linear-gradient(145deg,#86efac,#22a06b); color: #052e16; font-weight: 800; }
      h1 { font-size: 1.3rem; margin: 1rem 0 .5rem; }
      p { color: var(--muted); line-height: 1.5; }
      a { color: var(--ok-ink); font-weight: 600; }
    `,
  ],
})
export class PaymentReturnComponent {
  readonly ok = inject(ActivatedRoute).snapshot.queryParamMap.get('etat') !== 'erreur';
}
