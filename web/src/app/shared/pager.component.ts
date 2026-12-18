import { Component, Input } from '@angular/core';
import { NgIf } from '@angular/common';
import { ListStore } from '../core/list-store';
import { IconComponent } from './icon.component';

/** Pied de liste : chargement, erreur, liste vide et changement de page. */
@Component({
  selector: 'app-pager',
  standalone: true,
  imports: [NgIf, IconComponent],
  template: `
    <div class="state" *ngIf="store.failed(); else ready">
      <p>Chargement impossible.</p>
      <button type="button" class="ghost" (click)="store.reload()">Réessayer</button>
    </div>
    <ng-template #ready>
      <div class="state" *ngIf="!store.total(); else pages">
        <p>{{ store.loading() ? 'Chargement…' : store.filtered() ? 'Aucun résultat.' : empty }}</p>
      </div>
      <ng-template #pages>
        <nav class="pager" aria-label="Pages">
          <span>{{ store.from() }}–{{ store.to() }} sur {{ store.total() }}</span>
          <ng-container *ngIf="store.pages() > 1">
            <button
              type="button"
              class="ghost"
              aria-label="Page précédente"
              [disabled]="store.page() <= 1 || store.loading()"
              (click)="store.setPage(store.page() - 1)"
            >
              <app-icon name="chevrons-left" [size]="16"></app-icon>
            </button>
            <span>{{ store.page() }} / {{ store.pages() }}</span>
            <button
              type="button"
              class="ghost"
              aria-label="Page suivante"
              [disabled]="store.page() >= store.pages() || store.loading()"
              (click)="store.setPage(store.page() + 1)"
            >
              <app-icon name="chevrons-right" [size]="16"></app-icon>
            </button>
          </ng-container>
        </nav>
      </ng-template>
    </ng-template>
  `,
  styles: [
    `
      .state {
        padding: 2rem 1rem;
        text-align: center;
        color: var(--muted);
      }
      p {
        margin: 0 0 0.5rem;
      }
      .pager {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 0.6rem;
        padding: 0.65rem 1rem;
        color: var(--muted);
        font-size: 0.85rem;
      }
      .pager span:first-child {
        margin-right: auto;
      }
      .pager button {
        display: grid;
        place-items: center;
        padding: 0.45rem 0.6rem;
      }
    `,
  ],
})
export class PagerComponent {
  @Input({ required: true }) store!: ListStore<any>;
  @Input() empty = 'Rien à afficher.';
}
