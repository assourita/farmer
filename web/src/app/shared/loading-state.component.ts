import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-loading-state',
  standalone: true,
  template: `
    <div class="loading" role="status" aria-live="polite">
      <span class="spinner"></span>
      <span>{{ message }}</span>
    </div>
  `,
  styles: [
    `
      .loading {
        display: flex;
        align-items: center;
        gap: 0.75rem;
        padding: 1.5rem 0;
        color: var(--muted);
      }
      .spinner {
        width: 1.1rem;
        height: 1.1rem;
        border: 2px solid var(--line);
        border-top-color: var(--green-secondary);
        border-radius: 50%;
        animation: spin 0.7s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
export class LoadingStateComponent {
  @Input() message = 'Chargement…';
}
