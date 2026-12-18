import { Injectable, WritableSignal, effect, inject, signal, untracked } from '@angular/core';

export type Toast = { id: number; text: string; kind: 'ok' | 'error' };

@Injectable({ providedIn: 'root' })
export class ToastService {
  readonly toasts = signal<Toast[]>([]);
  private nextId = 1;

  ok(text: string): void {
    this.push(text, 'ok', 4500);
  }

  error(text: string): void {
    this.push(text, 'error', 9000);
  }

  dismiss(id: number): void {
    this.toasts.update((list) => list.filter((t) => t.id !== id));
  }

  private push(text: string, kind: Toast['kind'], ms: number): void {
    const id = this.nextId++;
    // Un même message répété (double clic, rechargement) ne s'empile pas.
    this.toasts.update((list) => [
      ...list.filter((t) => t.text !== text).slice(-2),
      { id, text, kind },
    ]);
    setTimeout(() => this.dismiss(id), ms);
  }
}

/**
 * Affiche en notification ce qu'une page écrit dans ses signaux `message` et
 * `error`, puis les vide. À appeler dans un initialiseur de champ.
 */
export function toastSignals(
  message: WritableSignal<string>,
  error: WritableSignal<string>
): void {
  const toast = inject(ToastService);
  effect(() => {
    const ok = message();
    const ko = error();
    untracked(() => {
      if (ok) {
        toast.ok(ok);
        message.set('');
      }
      if (ko) {
        toast.error(ko);
        error.set('');
      }
    });
  });
}
