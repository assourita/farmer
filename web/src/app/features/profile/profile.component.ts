import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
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
