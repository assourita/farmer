import { Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { NgFor } from '@angular/common';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon.component';

@Component({
  selector: 'app-toasts',
  standalone: true,
  imports: [NgFor, IconComponent],
  template: `
    <div #outlet class="toasts" popover="manual" role="status" aria-live="polite">
      <div
        class="toast"
        *ngFor="let t of toast.toasts(); trackBy: byId"
        [class.error]="t.kind === 'error'"
      >
        <app-icon [name]="t.kind === 'error' ? 'alert-triangle' : 'check-circle'"></app-icon>
        <span>{{ t.text }}</span>
        <button type="button" aria-label="Fermer" (click)="toast.dismiss(t.id)">
          <app-icon name="x" [size]="16"></app-icon>
        </button>
      </div>
    </div>
  `,
  styles: [
    `
      .toasts {
        position: fixed;
        inset: auto 1rem 1.25rem auto;
        margin: 0;
        padding: 0;
        border: 0;
        background: none;
        overflow: visible;
        width: min(400px, calc(100vw - 2rem));
      }
      .toast {
        display: flex;
        align-items: center;
        gap: 0.65rem;
        margin-top: 0.5rem;
        padding: 0.75rem 0.5rem 0.75rem 1rem;
        border-radius: 16px;
        background: var(--night);
        color: var(--on-night);
        font-size: 0.9rem;
        font-weight: 600;
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.25);
        animation: pop 0.18s ease-out;
      }
      .toast.error {
        background: #8c2a22;
      }
      span {
        flex: 1;
      }
      button {
        display: grid;
        place-items: center;
        width: 2rem;
        height: 2rem;
        padding: 0;
        background: transparent;
        color: inherit;
      }
      @keyframes pop {
        from {
          transform: translateY(0.75rem);
          opacity: 0;
        }
      }
      @media (max-width: 900px) {
        .toasts {
          bottom: calc(4.75rem + env(safe-area-inset-bottom));
        }
      }
    `,
  ],
})
export class ToastsComponent {
  readonly toast = inject(ToastService);
  private readonly outlet = viewChild<ElementRef<HTMLElement>>('outlet');

  constructor() {
    // Popover : reste au-dessus d'un panneau de saisie ouvert.
    effect(() => {
      const count = this.toast.toasts().length;
      const el = this.outlet()?.nativeElement;
      if (!el?.showPopover) return;
      if (el.matches(':popover-open')) el.hidePopover();
      if (count) el.showPopover();
    });
  }

  byId(_: number, t: { id: number }): number {
    return t.id;
  }
}
