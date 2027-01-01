import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { Observable, of } from 'rxjs';
import { switchMap } from 'rxjs/operators';
import { TwoFactorChallenge } from '../../core/models';
import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService, safeNextUrl } from '../../core/auth.service';
import { IconComponent } from '../../shared/icon.component';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, NgIf, IconComponent],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** Comptes d'essai : visibles seulement sur un poste de développement. */
  readonly showDemo = !environment.production;
  readonly slow = signal(false);
  readonly showPassword = signal(false);

  readonly error = signal('');
  readonly loading = signal(false);

  readonly form = this.fb.nonNullable.group({
    username: ['', Validators.required],
    password: ['', Validators.required],
  });

  /** Défi en cours quand la double authentification est active. */
  readonly challenge = signal<TwoFactorChallenge | null>(null);
  readonly codeForm = this.fb.nonNullable.group({
    code: ['', [Validators.required, Validators.pattern(/^\s*\d{6}\s*$/)]],
  });
  readonly resent = signal(false);

  channelLabel(c: TwoFactorChallenge): string {
    return c.channel === 'SMS' ? 'SMS' : 'WhatsApp';
  }

  verifyCode(): void {
    const c = this.challenge();
    if (!c || this.codeForm.invalid || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.finish(
      this.auth.verifyTwoFactor(c.challenge, this.codeForm.getRawValue().code.trim())
    );
  }

  resendCode(): void {
    const c = this.challenge();
    if (!c) return;
    this.auth.resendTwoFactor(c.challenge).subscribe({
      next: (next) => {
        this.challenge.set(next);
        this.resent.set(true);
        this.codeForm.reset();
      },
      error: (err) => this.error.set(apiErrorMessage(err, 'Renvoi impossible pour le moment.')),
    });
  }

  cancelChallenge(): void {
    this.challenge.set(null);
    this.codeForm.reset();
    this.error.set('');
    this.resent.set(false);
  }


  submit(): void {
    if (this.form.invalid) {
      return;
    }
    this.loading.set(true);
    this.error.set('');
    const slowTimer = setTimeout(() => this.slow.set(true), 5000);
    const done = () => {
      clearTimeout(slowTimer);
      this.slow.set(false);
      this.loading.set(false);
    };
    const { username, password } = this.form.getRawValue();
    this.finish(
      this.auth.login(username.trim(), password).pipe(
        switchMap((res): Observable<unknown> => {
          if ('challenge' in res) {
            // Mot de passe correct : on attend le code reçu par SMS / WhatsApp.
            this.challenge.set(res);
            return of('challenge');
          }
          return of(res);
        })
      ),
      done
    );
  }

  /** Charge la session puis redirige ; s'arrête si un code est demandé. */
  private finish(first: Observable<unknown>, done: () => void = () => this.loading.set(false)): void {
    first
      .pipe(
        switchMap((res) =>
          res === 'challenge'
            ? of('challenge')
            : this.auth.loadSession().pipe(switchMap(() => this.auth.loadFarms()))
        )
      )
      .subscribe({
        next: (res) => {
          done();
          if (res === 'challenge') return;
          const user = this.auth.user();
          const hasFarm = this.auth.memberships().length > 0;
          const next = safeNextUrl(this.route.snapshot.queryParamMap.get('next'));
          if (next) {
            void this.router.navigateByUrl(next);
            return;
          }
          if (user?.is_platform_admin && !hasFarm) {
            void this.router.navigateByUrl('/platform');
            return;
          }
          void this.router.navigateByUrl('/app');
        },
        error: (err) => {
          done();
          const wrongLogin =
            err instanceof HttpErrorResponse && err.status === 401;
          this.error.set(
            wrongLogin
              ? 'Adresse e-mail ou mot de passe incorrect.'
              : apiErrorMessage(err, 'Connexion impossible pour le moment.')
          );
        },
      });
  }
}
