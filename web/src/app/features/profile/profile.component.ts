import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [ReactiveFormsModule, NgIf, RouterLink],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss',
})
export class ProfileComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly error = signal('');
  readonly message = signal('');
  readonly loading = signal(false);

  readonly form = this.fb.nonNullable.group({
    username: [{ value: '', disabled: true }],
    email: ['', [Validators.required, Validators.email]],
    first_name: [''],
    last_name: [''],
    phone: [''],
  });

  readonly passwordForm = this.fb.nonNullable.group({
    current: ['', Validators.required],
    password: ['', [Validators.required, Validators.minLength(8)]],
    confirm: ['', Validators.required],
  });
  readonly passwordError = signal('');
  readonly passwordMessage = signal('');
  readonly passwordLoading = signal(false);

  changePassword(): void {
    if (this.passwordForm.invalid || this.passwordLoading()) return;
    const { current, password, confirm } = this.passwordForm.getRawValue();
    this.passwordMessage.set('');
    if (password !== confirm) {
      this.passwordError.set('Les deux mots de passe sont différents.');
      return;
    }
    this.passwordLoading.set(true);
    this.passwordError.set('');
    this.auth.changePassword(current, password).subscribe({
      next: () => {
        this.passwordLoading.set(false);
        this.passwordForm.reset();
        this.passwordMessage.set(
          'Mot de passe modifié. Les autres appareils sont déconnectés.'
        );
      },
      error: (err) => {
        this.passwordLoading.set(false);
        this.passwordError.set(apiErrorMessage(err, 'Modification impossible.'));
      },
    });
  }

  ngOnInit(): void {
    const fill = () => {
      const u = this.auth.user();
      if (!u) return;
      this.form.patchValue({
        username: u.username,
        email: u.email || '',
        first_name: u.first_name || '',
        last_name: u.last_name || '',
        phone: u.phone || '',
      });
    };

    if (this.auth.user()) {
      fill();
    } else {
      this.auth.loadSession().subscribe({
        next: fill,
        error: () => this.error.set('Impossible de charger le profil.'),
      });
    }
  }

  save(): void {
    if (this.form.invalid) return;
    this.loading.set(true);
    this.error.set('');
    this.message.set('');
    const v = this.form.getRawValue();
    this.auth
      .updateProfile({
        email: v.email,
        first_name: v.first_name,
        last_name: v.last_name,
        phone: v.phone,
      })
      .subscribe({
        next: () => {
          this.loading.set(false);
          this.message.set('Profil mis à jour.');
        },
        error: () => {
          this.loading.set(false);
          this.error.set('Enregistrement impossible.');
        },
      });
  }
}
