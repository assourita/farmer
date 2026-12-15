import { Component, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgIf } from '@angular/common';
import { switchMap } from 'rxjs/operators';
import { AuthService } from '../../core/auth.service';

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
    const { username, password } = this.form.getRawValue();
    this.auth
      .login(username, password)
      .pipe(
        switchMap(() => this.auth.loadSession()),
        switchMap(() => this.auth.loadFarms())
      )
      .subscribe({
        next: () => {
          this.loading.set(false);
          const user = this.auth.user();
          const hasFarm = this.auth.memberships().length > 0;
          if (user?.is_platform_admin && !hasFarm) {
            void this.router.navigateByUrl('/platform');
            return;
          }
          void this.router.navigateByUrl('/app');
        },
        error: () => {
          this.loading.set(false);
          this.error.set('Identifiants invalides ou serveur indisponible.');
        },
      });
  }
}
