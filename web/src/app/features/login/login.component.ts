import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { switchMap } from 'rxjs/operators';
import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService, safeNextUrl } from '../../core/auth.service';
import { environment } from '../../../environments/environment';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, NgIf],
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

  readonly error = signal('');
  readonly loading = signal(false);

  readonly form = this.fb.nonNullable.group({
    username: ['', Validators.required],
    password: ['', Validators.required],
  });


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
    this.auth
      .login(username, password)
      .pipe(
        switchMap(() => this.auth.loadSession()),
        switchMap(() => this.auth.loadFarms())
      )
      .subscribe({
        next: () => {
          done();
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
              ? 'Nom d’utilisateur ou mot de passe incorrect.'
              : apiErrorMessage(err, 'Connexion impossible pour le moment.')
          );
        },
      });
  }
}
