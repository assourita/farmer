import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { TwoFactorChallenge } from '../../core/models';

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

  /* ---- Double authentification ---- */
  readonly tfaForm = this.fb.nonNullable.group({
    phone: ['', Validators.required],
    channel: ['WHATSAPP' as 'SMS' | 'WHATSAPP'],
    code: [''],
    password: [''],
  });
  readonly tfaChallenge = signal<TwoFactorChallenge | null>(null);
  readonly tfaError = signal('');
  readonly tfaMessage = signal('');
  readonly tfaBusy = signal(false);

  startTwoFactor(): void {
    const { phone, channel } = this.tfaForm.getRawValue();
    if (!phone.trim() || this.tfaBusy()) return;
    this.tfaBusy.set(true);
    this.tfaError.set('');
    this.auth.setupTwoFactor(phone.trim(), channel).subscribe({
      next: (c) => {
        this.tfaBusy.set(false);
        this.tfaChallenge.set(c);
        if (!c.sent) this.tfaError.set("Le code n'a pas pu être envoyé : vérifiez le numéro.");
      },
      error: (err) => {
        this.tfaBusy.set(false);
        this.tfaError.set(apiErrorMessage(err, 'Envoi du code impossible.'));
      },
    });
  }

  confirmTwoFactor(): void {
    const c = this.tfaChallenge();
    const code = this.tfaForm.getRawValue().code.trim();
    if (!c || !code || this.tfaBusy()) return;
    this.tfaBusy.set(true);
    this.tfaError.set('');
    this.auth.confirmTwoFactor(c.challenge, code).subscribe({
      next: () => {
        this.tfaBusy.set(false);
        this.tfaChallenge.set(null);
        this.tfaForm.patchValue({ code: '' });
        this.tfaMessage.set('Double authentification activée : un code vous sera demandé à chaque connexion.');
      },
      error: (err) => {
        this.tfaBusy.set(false);
        this.tfaError.set(apiErrorMessage(err, 'Code refusé.'));
      },
    });
  }

  disableTwoFactor(): void {
    const password = this.tfaForm.getRawValue().password;
    if (!password || this.tfaBusy()) return;
    this.tfaBusy.set(true);
    this.tfaError.set('');
    this.auth.disableTwoFactor(password).subscribe({
      next: () => {
        this.tfaBusy.set(false);
        this.tfaForm.patchValue({ password: '' });
        this.tfaMessage.set('Double authentification désactivée.');
      },
      error: (err) => {
        this.tfaBusy.set(false);
        this.tfaError.set(apiErrorMessage(err, 'Désactivation impossible.'));
      },
    });
  }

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
      this.tfaForm.patchValue({
        phone: u.phone || '',
        channel: u.two_factor_channel || 'WHATSAPP',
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
