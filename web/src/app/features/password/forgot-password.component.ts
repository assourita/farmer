import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-forgot-password',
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
          <h1>Mot de passe oublié</h1>
        </div>
        <a routerLink="/login" class="back">← Retour à la connexion</a>
      </aside>
      <section class="auth-main">
        @if (emailEnabled() === null) {
          <form class="auth-card" [formGroup]="form" (ngSubmit)="submit()">
            <h2>Retrouver l’accès</h2>
            <p class="hint">Indiquez votre nom d’utilisateur ou votre e-mail.</p>
            <label>
              Nom d’utilisateur ou e-mail
              <input formControlName="identifier" autocomplete="username" />
            </label>
            @if (error()) {
              <p class="error" role="alert">{{ error() }}</p>
            }
            <button type="submit" [disabled]="loading() || form.invalid">
              {{ loading() ? 'Envoi…' : 'Continuer' }}
            </button>
          </form>
        } @else {
          <div class="auth-card" role="status">
            @if (emailEnabled()) {
              <h2>Vérifiez vos e-mails</h2>
              <p>
                Si ce compte existe et possède une adresse e-mail, un lien valable
                une heure vient d’être envoyé. Pensez aux courriers indésirables.
              </p>
            } @else {
              <h2>Contactez votre responsable</h2>
              <p>L’envoi par e-mail n’est pas activé.</p>
            }
            <p class="hint">
              Sans adresse e-mail, demandez au propriétaire
              de votre ferme un mot de passe provisoire (menu « Comptes d’accès »).
            </p>
            <a routerLink="/login" class="link">Retour à la connexion</a>
          </div>
        }
      </section>
    </div>
  `,
})
export class ForgotPasswordComponent {
  private readonly auth = inject(AuthService);
  readonly form = inject(FormBuilder).nonNullable.group({
    identifier: ['', Validators.required],
  });
  readonly loading = signal(false);
  readonly error = signal('');
  /** null tant que la demande n'est pas envoyée. */
  readonly emailEnabled = signal<boolean | null>(null);

  submit(): void {
    if (this.form.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.auth.forgotPassword(this.form.getRawValue().identifier).subscribe({
      next: (res) => this.emailEnabled.set(res.email_enabled),
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Demande impossible pour le moment.'));
      },
    });
  }
}
