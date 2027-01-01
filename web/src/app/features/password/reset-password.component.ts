import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-reset-password',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, IconComponent],
  styleUrl: '../login/login.component.scss',
  template: `
    <div class="auth-page">
      <aside class="auth-aside">
        <a class="brand" routerLink="/login">
          <span class="mark"><app-icon name="leaf" [size]="20"></app-icon></span>
          <strong>FARM MANAGER</strong>
        </a>
        <div class="aside-body">
          <p class="eyebrow">Accès au compte</p>
          <h1>Nouveau mot de passe</h1>
        </div>
        <a routerLink="/login" class="back">← Retour à la connexion</a>
      </aside>
      <section class="auth-main">
        @if (username()) {
          <div class="auth-card" role="status">
            <h2>Mot de passe enregistré</h2>
            <p>
              Connectez-vous avec l’identifiant <strong>{{ username() }}</strong>.
            </p>
            <a routerLink="/login" class="link">Se connecter</a>
          </div>
        } @else {
          <form class="auth-card" [formGroup]="form" (ngSubmit)="submit()">
            <h2>Choisir un mot de passe</h2>
            <p class="hint">8 caractères au moins, pas un mot courant.</p>
            <label>
              Nouveau mot de passe
              <input
                type="password"
                formControlName="password"
                autocomplete="new-password"
              />
            </label>
            <label>
              Confirmer
              <input
                type="password"
                formControlName="confirm"
                autocomplete="new-password"
              />
            </label>
            @if (error()) {
              <p class="error" role="alert">{{ error() }}</p>
            }
            <button type="submit" [disabled]="loading() || form.invalid">
              {{ loading() ? 'Enregistrement…' : 'Enregistrer' }}
            </button>
            <a routerLink="/forgot-password" class="link">Demander un nouveau lien</a>
          </form>
        }
      </section>
    </div>
  `,
})
export class ResetPasswordComponent {
  private readonly auth = inject(AuthService);
  private readonly link = new URLSearchParams(
    inject(ActivatedRoute).snapshot.fragment || ''
  );
  readonly form = inject(FormBuilder).nonNullable.group({
    password: ['', [Validators.required, Validators.minLength(8)]],
    confirm: ['', Validators.required],
  });
  readonly loading = signal(false);
  readonly error = signal('');
  readonly username = signal('');

  submit(): void {
    if (this.form.invalid || this.loading()) return;
    const { password, confirm } = this.form.getRawValue();
    if (password !== confirm) {
      this.error.set('Les deux mots de passe sont différents.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    this.auth
      .resetPassword({
        uid: this.link.get('uid') || '-',
        token: this.link.get('token') || '-',
        password,
      })
      .subscribe({
        next: (res) => this.username.set(res.username),
        error: (err) => {
          this.loading.set(false);
          this.error.set(apiErrorMessage(err, 'Enregistrement impossible.'));
        },
      });
  }
}
