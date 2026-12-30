import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../core/auth.service';
import { FarmApiService } from '../core/farm-api.service';
import { IconComponent } from './icon.component';

type Step = {
  key: string;
  title: string;
  hint: string;
  link: string;
  icon: string;
  done: boolean;
};

/**
 * Démonstration guidée : étapes de mise en route d'une ferme, cochées
 * automatiquement à partir des données réelles. Masquable par ferme.
 */
@Component({
  selector: 'app-getting-started',
  standalone: true,
  imports: [NgFor, NgIf, RouterLink, IconComponent],
  template: `
    <section class="card gs" *ngIf="visible()">
      <div class="card-h">
        <img class="gs-ill" src="/illustrations/welcome-farm.svg" alt="" aria-hidden="true" />
        <div class="gs-title">
          <h2>Bien démarrer avec FARM MANAGER</h2>
          <p class="muted">{{ doneCount() }} étape{{ doneCount() > 1 ? 's' : '' }} sur {{ steps().length }} — la suite se coche toute seule.</p>
        </div>
        <button type="button" class="ghost" (click)="dismiss()">Masquer</button>
      </div>
      <div class="meter"><span [style.width.%]="(doneCount() / steps().length) * 100"></span></div>
      <ol class="gs-steps">
        <li *ngFor="let s of steps()" [class.done]="s.done">
          <span class="tile sm" [class.grey]="!s.done">
            <app-icon [name]="s.done ? 'check' : s.icon" [size]="16"></app-icon>
          </span>
          <div>
            <strong>{{ s.title }}</strong>
            <small>{{ s.hint }}</small>
          </div>
          <a *ngIf="!s.done" [routerLink]="s.link" (click)="visited(s.key)">Commencer</a>
        </li>
      </ol>
    </section>
  `,
  styles: [
    `
      .gs { margin-bottom: 1rem; }
      .gs .card-h { align-items: center; gap: 1rem; }
      .gs-ill { width: 132px; height: auto; flex: none; border-radius: 12px; }
      .gs-title { flex: 1; }
      @media (max-width: 640px) { .gs-ill { display: none; } }
      .gs h2 { margin: 0; }
      .gs .muted { margin: 0.2rem 0 0; }
      .gs-steps { list-style: none; margin: 1rem 0 0; padding: 0; display: grid; gap: 0.6rem; grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr)); }
      .gs-steps li { display: flex; gap: 0.6rem; align-items: center; padding: 0.6rem 0.7rem; border: 1px solid var(--line, #e5e7eb); border-radius: 0.75rem; }
      .gs-steps li div { flex: 1; display: grid; gap: 0.1rem; min-width: 0; }
      .gs-steps li small { color: var(--muted); font-size: 0.78rem; }
      .gs-steps li.done { opacity: 0.6; }
      .gs-steps li.done strong { text-decoration: line-through; }
      .gs-steps a { font-weight: 600; font-size: 0.85rem; white-space: nowrap; }
    `,
  ],
})
export class GettingStartedComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);

  private readonly counts = signal<Record<string, number> | null>(null);
  private readonly hidden = signal(false);

  readonly steps = computed<Step[]>(() => {
    const c = this.counts() ?? {};
    const u = this.auth.user();
    const has = (...p: string[]) => this.auth.hasAnyPermission(...p);
    const all: Array<Step & { allowed: boolean }> = [
      { key: 'settings', title: 'Régler la ferme', hint: 'Devise, moyens de paiement, œufs par plateau', link: '/app/settings/regional', icon: 'settings', done: !!localStorage.getItem(this.key('settings')), allowed: has('farm.settings') },
      { key: 'batches', title: 'Créer un premier lot', hint: 'Volailles, ovins… avec leur effectif', link: '/app/batches', icon: 'layers', done: (c['batches'] ?? 0) > 0, allowed: has('batches.manage') },
      { key: 'stock', title: 'Enregistrer l’aliment en stock', hint: 'Pour suivre les jours restants', link: '/app/inventory', icon: 'package', done: (c['items'] ?? 0) > 0, allowed: has('inventory.manage', 'inventory.receive') },
      { key: 'eggs', title: 'Saisir une collecte', hint: 'Œufs ou plateaux du jour', link: '/app/eggs', icon: 'egg', done: (c['eggs'] ?? 0) > 0, allowed: has('eggs.record', 'batches.manage') },
      { key: 'milk', title: 'Saisir une traite', hint: 'Litres du matin ou du soir', link: '/app/milk', icon: 'milk', done: (c['milk'] ?? 0) > 0, allowed: has('milk.record') },
      { key: 'partners', title: 'Ajouter un client', hint: 'Avec son numéro WhatsApp', link: '/app/partners', icon: 'users', done: (c['partners'] ?? 0) > 0, allowed: has('partners.manage') },
      { key: 'cash', title: 'Ouvrir une caisse', hint: 'Caisse, banque ou compte Mobile Money', link: '/app/treasury', icon: 'wallet', done: (c['accounts'] ?? 0) > 0, allowed: has('treasury.manage') },
      { key: 'team', title: 'Créer le compte du gérant', hint: 'Puis celui du coursier, si la ferme livre', link: '/app/team', icon: 'user', done: (c['members'] ?? 0) > 1, allowed: has('users.manage') },
      { key: 'security', title: 'Protéger votre compte', hint: 'Code par SMS ou WhatsApp à la connexion', link: '/app/profile', icon: 'shield-check', done: !!u?.two_factor_enabled, allowed: !!u?.two_factor_suggested || !!u?.two_factor_enabled },
    ];
    return all.filter((s) => s.allowed).map(({ allowed, ...s }) => s);
  });

  readonly doneCount = computed(() => this.steps().filter((s) => s.done).length);
  readonly visible = computed(
    () => !this.hidden() && this.counts() !== null && this.steps().length > 0 && this.doneCount() < this.steps().length
  );

  ngOnInit(): void {
    this.hidden.set(!!localStorage.getItem(this.key('hidden')));
    if (this.hidden()) return;
    const count = (path: string, perm: string[]) =>
      this.auth.hasAnyPermission(...perm)
        ? this.api.list<unknown>(path, { page_size: 1 }).pipe(
            map((r) => {
              const raw = r as unknown;
              if (Array.isArray(raw)) return raw.length;
              return r.count ?? r.results?.length ?? 0;
            }),
            catchError(() => of(0))
          )
        : of(0);
    forkJoin({
      batches: count('batches', ['batches.view']),
      items: count('inventory/items', ['inventory.view']),
      eggs: count('eggs/collections', ['eggs.view']),
      milk: count('milk/collections', ['milk.view']),
      partners: count('partners', ['partners.view']),
      accounts: count('treasury/accounts', ['finance.view', 'treasury.manage']),
      members: count('farms/members', ['users.manage']),
    }).subscribe((c) => this.counts.set(c));
  }

  /** Étapes sans donnée vérifiable (réglages) : cochées à la première visite. */
  visited(key: string): void {
    if (key === 'settings') localStorage.setItem(this.key('settings'), '1');
  }

  dismiss(): void {
    localStorage.setItem(this.key('hidden'), '1');
    this.hidden.set(true);
  }

  private key(name: string): string {
    return `fm_gs_${name}_${this.auth.activeFarmId() ?? ''}`;
  }
}
