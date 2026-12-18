import { Component, Input } from '@angular/core';
import { NgIf } from '@angular/common';

@Component({
  selector: 'app-empty-state',
  standalone: true,
  imports: [NgIf],
  template: `
    <div class="empty-state">
      <img *ngIf="illustration" class="ill" [src]="'/illustrations/' + illustration + '.svg'" alt="" aria-hidden="true" />
      <strong *ngIf="title">{{ title }}</strong>
      <p>{{ message }}</p>
      <ng-content></ng-content>
    </div>
  `,
  styles: [
    `
      .empty-state {
        padding: 1.75rem 1rem;
        text-align: center;
        color: var(--muted);
        border: 1px dashed var(--line);
        border-radius: var(--radius);
        background: var(--surface-2);
      }
      .ill {
        display: block;
        width: 150px;
        height: auto;
        margin: 0 auto 0.75rem;
      }
      strong {
        display: block;
        color: var(--ink);
        margin-bottom: 0.35rem;
      }
      p {
        margin: 0;
        font-size: 0.9rem;
      }
    `,
  ],
})
export class EmptyStateComponent {
  @Input() title = '';
  @Input({ required: true }) message = '';
  /** Illustration de l'app (public/illustrations), vide pour la masquer. */
  @Input() illustration: 'empty-farm' | 'welcome-farm' | '' = 'empty-farm';
}
