import { Injectable, signal } from '@angular/core';

export type Theme = 'light' | 'dark';
const KEY = 'fm_theme';

/** Thème de l'espace connecté. Les pages publiques restent claires. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(this.initial());

  toggle(): void {
    this.theme.update((t) => (t === 'dark' ? 'light' : 'dark'));
    localStorage.setItem(KEY, this.theme());
    this.apply();
  }

  apply(): void {
    document.documentElement.dataset['theme'] = this.theme();
  }

  clear(): void {
    delete document.documentElement.dataset['theme'];
  }

  private initial(): Theme {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark') return saved;
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
}
