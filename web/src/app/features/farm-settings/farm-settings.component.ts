import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { FarmSettings } from '../../core/models';
import { IconComponent, LoadingStateComponent } from '../../shared';

const ALL_METHODS = [
  { code: 'CASH', label: 'Espèces' },
  { code: 'MOBILE_MONEY', label: 'Mobile Money' },
  { code: 'BANK', label: 'Virement / banque' },
  { code: 'CHECK', label: 'Chèque' },
];

const PROFILE_FIELDS = [
  'name', 'phone', 'email', 'region', 'city', 'commune', 'locality', 'address',
] as const;

@Component({
  selector: 'app-farm-settings',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    ReactiveFormsModule,
    RouterLink,
    IconComponent,
    LoadingStateComponent,
  ],
  templateUrl: './farm-settings.component.html',
  styleUrl: './farm-settings.component.scss',
})
export class FarmSettingsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly methods = ALL_METHODS;
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly selectedMethods = signal<string[]>(['CASH', 'MOBILE_MONEY', 'BANK', 'CHECK']);
  private saved: FarmSettings | null = null;

  readonly countries = [
    { code: 'ML', label: 'Mali' },
    { code: 'SN', label: 'Sénégal' },
    { code: 'CI', label: 'Côte d’Ivoire' },
    { code: 'BF', label: 'Burkina Faso' },
    { code: 'NE', label: 'Niger' },
    { code: 'GN', label: 'Guinée' },
  ];

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    phone: [''],
    email: ['', Validators.email],
    region: [''],
    city: [''],
    commune: [''],
    locality: [''],
    address: [''],
    currency: ['XOF', Validators.required],
    language: ['fr', Validators.required],
    country: ['ML', Validators.required],
    timezone: ['Africa/Bamako', Validators.required],
    date_format: ['DD/MM/YYYY', Validators.required],
    eggs_per_tray: [30, [Validators.required, Validators.min(1)]],
    invoice_numbering_auto: [true],
    quote_numbering_auto: [true],
  });

  ngOnInit(): void {
    if (!this.auth.hasPermission('farm.settings')) {
      this.loading.set(false);
      this.error.set('Seul le propriétaire règle les paramètres de la ferme.');
      return;
    }
    this.api.getFarmSettings().subscribe({
      next: (s) => {
        this.applySettings(s);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Chargement des paramètres impossible.');
        this.loading.set(false);
      },
    });
  }

  applySettings(s: FarmSettings): void {
    this.saved = s;
    const farm = this.auth.activeFarm();
    this.form.patchValue({
      ...Object.fromEntries(PROFILE_FIELDS.map((k) => [k, farm?.[k] ?? ''])),
      currency: s.currency || 'XOF',
      language: s.language || 'fr',
      country: s.country || 'ML',
      timezone: s.timezone || 'Africa/Bamako',
      date_format: s.date_format || 'DD/MM/YYYY',
      eggs_per_tray: s.eggs_per_tray || 30,
      invoice_numbering_auto: s.invoice_numbering_auto !== false,
      quote_numbering_auto: s.quote_numbering_auto !== false,
    });
    this.selectedMethods.set(
      s.payment_methods?.length
        ? [...s.payment_methods]
        : ['CASH', 'MOBILE_MONEY', 'BANK', 'CHECK']
    );
  }

  /** Annuler : revenir aux valeurs enregistrées. */
  cancel(): void {
    if (this.saved) this.applySettings(this.saved);
    this.message.set('');
    this.error.set('');
  }

  toggleMethod(code: string): void {
    this.selectedMethods.update((list) =>
      list.includes(code) ? list.filter((c) => c !== code) : [...list, code]
    );
  }

  isMethodOn(code: string): boolean {
    return this.selectedMethods().includes(code);
  }

  save(): void {
    if (this.form.invalid) return;
    if (!this.selectedMethods().length) {
      this.error.set('Sélectionnez au moins un mode de paiement.');
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.message.set('');
    const { name, phone, email, region, city, commune, locality, address, ...v } =
      this.form.getRawValue();
    this.api
      .updateFarmSettings({
        ...v,
        profile: { name, phone, email, region, city, commune, locality, address },
        payment_methods: this.selectedMethods(),
      })
      .subscribe({
        next: (s) => {
          this.message.set('Paramètres de la ferme enregistrés.');
          this.saving.set(false);
          // La ferme active porte le nom, l’adresse et les réglages.
          this.auth.loadFarms().subscribe(() => this.applySettings(s));
        },
        error: (err) => {
          this.error.set(
            err?.error?.detail ||
              err?.error?.eggs_per_tray?.[0] ||
              'Enregistrement impossible.'
          );
          this.saving.set(false);
        },
      });
  }
}
