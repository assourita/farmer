import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  ViewChild,
} from '@angular/core';
import { NgIf } from '@angular/common';
import { IconComponent } from './icon.component';

/**
 * Panneau de saisie : à droite sur ordinateur, en bas sur téléphone.
 * `<dialog>` natif : le clavier reste dans le panneau et Échap le ferme.
 */
@Component({
  selector: 'app-drawer',
  standalone: true,
  imports: [NgIf, IconComponent],
  template: `
    <dialog
      #dialog
      [attr.aria-label]="title"
      (close)="onClose()"
      (mousedown)="onPress($event, dialog)"
      (click)="onClick($event, dialog)"
    >
      <div class="sheet">
        <header>
          <div>
            <h2>{{ title }}</h2>
            <p *ngIf="subtitle">{{ subtitle }}</p>
          </div>
          <button type="button" class="close" aria-label="Fermer" (click)="dialog.close()">
            <app-icon name="x" [size]="18"></app-icon>
          </button>
        </header>
        <div class="body"><ng-content></ng-content></div>
      </div>
    </dialog>
  `,
  styles: [
    `
      dialog {
        position: fixed;
        inset: 0 0 0 auto;
        width: min(480px, 100vw);
        height: 100dvh;
        max-width: none;
        max-height: none;
        margin: 0;
        padding: 0;
        border: 0;
        background: var(--surface);
        color: var(--ink);
        box-shadow: -12px 0 40px rgba(0, 0, 0, 0.18);
      }
      dialog[open] {
        animation: slide-left 0.32s var(--ease);
      }
      dialog::backdrop {
        background: rgba(20, 18, 15, 0.5);
      }
      .sheet {
        height: 100%;
        display: flex;
        flex-direction: column;
      }
      header {
        display: flex;
        justify-content: space-between;
        align-items: flex-start;
        gap: 1rem;
        padding: 1.25rem 1.25rem 1rem;
        border-bottom: 1px solid var(--line);
      }
      h2 {
        margin: 0;
        font-size: 1.15rem;
      }
      p {
        margin: 0.25rem 0 0;
        color: var(--muted);
        font-size: 0.9rem;
      }
      .close {
        display: grid;
        place-items: center;
        flex-shrink: 0;
        width: 2.5rem;
        height: 2.5rem;
        padding: 0;
        border-radius: 999px;
        background: var(--surface-2);
        color: var(--ink);
      }
      .body {
        flex: 1;
        overflow-y: auto;
        padding: 1.25rem;
      }
      @keyframes slide-left {
        from {
          transform: translateX(2rem);
          opacity: 0;
        }
      }
      @keyframes slide-up {
        from {
          transform: translateY(2rem);
          opacity: 0;
        }
      }
      @media (max-width: 700px) {
        dialog {
          inset: auto 0 0 0;
          width: 100vw;
          height: auto;
          max-height: 92dvh;
          border-radius: 18px 18px 0 0;
        }
        dialog[open] {
          animation-name: slide-up;
        }
        .sheet {
          max-height: 92dvh;
        }
        .body {
          padding-bottom: calc(1.25rem + env(safe-area-inset-bottom));
        }
      }
    `,
  ],
})
export class DrawerComponent implements OnChanges, AfterViewInit {
  @Input({ required: true }) title = '';
  @Input() subtitle = '';
  @Input() open = false;
  @Output() closed = new EventEmitter<void>();
  @ViewChild('dialog') dialogRef?: ElementRef<HTMLDialogElement>;

  /** Un texte sélectionné puis relâché sur le fond ne doit pas fermer. */
  private pressed = false;

  // Renvoient void : un écouteur Angular qui renvoie `false` bloque l'envoi des formulaires.
  onPress(event: MouseEvent, dialog: HTMLDialogElement): void {
    this.pressed = event.target === dialog;
  }

  onClick(event: MouseEvent, dialog: HTMLDialogElement): void {
    if (this.pressed && event.target === dialog) dialog.close();
  }

  ngAfterViewInit(): void {
    this.sync();
  }

  ngOnChanges(): void {
    this.sync();
  }

  onClose(): void {
    if (this.open) this.closed.emit();
  }

  private sync(): void {
    const dialog = this.dialogRef?.nativeElement;
    if (!dialog || dialog.open === this.open) return;
    if (this.open) dialog.showModal();
    else dialog.close();
  }
}
