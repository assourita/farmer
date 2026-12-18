import { Injectable, signal } from '@angular/core';

/** clair, sombre, ou « plein soleil » (fort contraste pour le terrain). */
export type Theme = 'light' | 'dark' | 'sun';
const KEY = 'fm_theme';
const TEXT_KEY = 'fm_text_large';

/** Thème et taille de texte de l'espace connecté. Les pages publiques restent claires. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly theme = signal<Theme>(this.initial());
  readonly largeText = signal<boolean>(localStorage.getItem(TEXT_KEY) === '1');

  set(theme: Theme): void {
    this.theme.set(theme);
    localStorage.setItem(KEY, theme);
    this.apply();
  }

  /** Bascule clair ↔ sombre (raccourci historique du menu). */
  toggle(): void {
    this.set(this.theme() === 'dark' ? 'light' : 'dark');
  }

  toggleLargeText(): void {
    this.largeText.update((v) => !v);
    localStorage.setItem(TEXT_KEY, this.largeText() ? '1' : '0');
    this.apply();
  }

  apply(): void {
    const root = document.documentElement;
    root.dataset['theme'] = this.theme();
    if (this.largeText()) root.dataset['text'] = 'large';
    else delete root.dataset['text'];
  }

  clear(): void {
    delete document.documentElement.dataset['theme'];
    delete document.documentElement.dataset['text'];
  }

  private initial(): Theme {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'sun') return saved;
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
}
