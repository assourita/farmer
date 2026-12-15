import { Component, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { FarmOnboardPayload } from '../../core/models';

const EXPLOITATION_TYPES = [
  { value: 'CATTLE', label: 'Élevage bovin' },
  { value: 'SHEEP', label: 'Élevage ovin' },
  { value: 'GOAT', label: 'Élevage caprin' },
  { value: 'POULTRY', label: 'Aviculture' },
  { value: 'MIXED', label: 'Exploitation mixte' },
  { value: 'OTHER', label: 'Autre' },
];

const SPECIES = [
  { value: 'BOVINS', label: 'Bovins', hint: 'Vaches / zébus' },
  { value: 'OVINS', label: 'Ovins', hint: 'Moutons' },
  { value: 'CAPRINS', label: 'Caprins', hint: 'Chèvres' },
  { value: 'VOLAILLES', label: 'Volailles', hint: 'Poules (pondeuses = œufs)' },
];

const ACTIVITIES = [
  { value: 'ELEVAGE_REPRO', label: 'Élevage et reproduction' },
  { value: 'LAIT', label: 'Production laitière' },
  { value: 'OEUFS', label: 'Production d’œufs' },
  { value: 'VIANDE', label: 'Production de viande' },
  { value: 'VENTE_ANIMAUX', label: 'Vente d’animaux' },
  { value: 'VENTE_PRODUITS', label: 'Vente de produits agricoles' },
  { value: 'AUTRES', label: 'Autres activités' },
];

const MALI_REGIONS = [
  'Bamako',
  'Kayes',
  'Koulikoro',
  'Sikasso',
  'Ségou',
  'Mopti',
  'Tombouctou',
  'Gao',
  'Kidal',
  'Taoudénit',
  'Ménaka',
];

const PAYMENT_METHODS = [
  { value: 'CASH', label: 'Espèces' },
  { value: 'MOBILE_MONEY', label: 'Mobile Money' },
  { value: 'BANK', label: 'Banque' },
  { value: 'CHECK', label: 'Chèque' },
];

const STEP_TITLES = [
  'Informations générales',
  'Propriétaire',
  'Localisation',
  'Caractéristiques',
  'Comptes responsables',
  'Paramètres régionaux',
];

@Component({
  selector: 'app-register',
  standalone: true,
  imports: [ReactiveFormsModule, RouterLink, NgIf, NgFor],
  templateUrl: './register.component.html',
  styleUrl: './register.component.scss',
})
export class RegisterComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly step = signal(1);
  readonly error = signal('');
  readonly loading = signal(false);

  readonly exploitationTypes = EXPLOITATION_TYPES;
  readonly speciesOptions = SPECIES;
  readonly activityOptions = ACTIVITIES;
  readonly maliRegions = MALI_REGIONS;
  readonly paymentOptions = PAYMENT_METHODS;

  readonly stepTitle = computed(() => STEP_TITLES[this.step() - 1] || '');
  readonly canSkip = computed(() => this.step() === 4 || this.step() === 6);

  readonly general = this.fb.nonNullable.group({
    name: ['', Validators.required],
    exploitation_type: ['MIXED', Validators.required],
    founded_at: [new Date().toISOString().slice(0, 10), Validators.required],
    status: ['ACTIVE', Validators.required],
    description: [''],
  });

  readonly owner = this.fb.nonNullable.group({
    owner_full_name: ['', Validators.required],
    owner_phone: ['', Validators.required],
    owner_phone_secondary: [''],
    owner_email: ['', [Validators.email]],
    owner_address: [''],
    owner_kind: ['INDIVIDUAL', Validators.required],
    company_name: [''],
    legal_rep_name: [''],
    registration_number: [''],
    tax_id: [''],
  });

  readonly location = this.fb.nonNullable.group({
    country: ['ML', Validators.required],
    region: ['Bamako', Validators.required],
    cercle: [''],
    commune: [''],
    locality: [''],
    address: [''],
    latitude: [''],
    longitude: [''],
    area_value: [''],
    area_unit: ['HA'],
  });

  readonly characteristics = this.fb.nonNullable.group({
    species: this.fb.nonNullable.control<string[]>([]),
    approx_animals: [''],
    buildings_total: [''],
    buildings_livestock: [''],
    workers_count: [''],
    activities_primary: this.fb.nonNullable.control<string[]>([]),
    activities_secondary: this.fb.nonNullable.control<string[]>([]),
  });

  readonly staff = this.fb.nonNullable.group({
    manager_same_as_owner: [true],
    admin_same_as_owner: [true],
    admin_same_as_manager: [false],
    include_accountant: [false],
    include_livestock: [false],
    owner_username: ['', Validators.required],
    owner_password: ['', [Validators.required, Validators.minLength(8)]],
    owner_email: [''],
    owner_first_name: [''],
    owner_last_name: [''],
    manager_username: [''],
    manager_password: [''],
    manager_email: [''],
    manager_first_name: [''],
    manager_last_name: [''],
    admin_username: [''],
    admin_password: [''],
    admin_email: [''],
    accountant_username: [''],
    accountant_password: [''],
    livestock_username: [''],
    livestock_password: [''],
  });

  readonly regional = this.fb.nonNullable.group({
    currency: ['XOF'],
    language: ['fr'],
    country: ['ML'],
    timezone: ['Africa/Bamako'],
    date_format: ['DD/MM/YYYY'],
    payment_methods: this.fb.nonNullable.control<string[]>([
      'CASH',
      'MOBILE_MONEY',
      'BANK',
      'CHECK',
    ]),
    invoice_numbering_auto: [true],
    quote_numbering_auto: [true],
  });

  isCompany(): boolean {
    return this.owner.controls.owner_kind.value === 'COMPANY';
  }

  toggleMulti(
    controlName: 'species' | 'activities_primary' | 'activities_secondary' | 'payment_methods',
    value: string,
    group: 'characteristics' | 'regional' = 'characteristics'
  ): void {
    const ctrl =
      group === 'regional'
        ? this.regional.controls.payment_methods
        : this.characteristics.controls[
            controlName as 'species' | 'activities_primary' | 'activities_secondary'
          ];
    const current = [...(ctrl.value as string[])];
    const idx = current.indexOf(value);
    if (idx >= 0) current.splice(idx, 1);
    else current.push(value);
    ctrl.setValue(current);
  }

  hasMulti(
    controlName: 'species' | 'activities_primary' | 'activities_secondary' | 'payment_methods',
    value: string,
    group: 'characteristics' | 'regional' = 'characteristics'
  ): boolean {
    const ctrl =
      group === 'regional'
        ? this.regional.controls.payment_methods
        : this.characteristics.controls[
            controlName as 'species' | 'activities_primary' | 'activities_secondary'
          ];
    return (ctrl.value as string[]).includes(value);
  }

  private validateCurrentStep(): boolean {
    this.error.set('');
    const s = this.step();
    if (s === 1 && this.general.invalid) {
      this.general.markAllAsTouched();
      this.error.set('Complétez les informations générales obligatoires.');
      return false;
    }
    if (s === 2) {
      if (this.owner.invalid) {
        this.owner.markAllAsTouched();
        this.error.set('Nom et téléphone du propriétaire sont obligatoires.');
        return false;
      }
      if (this.isCompany() && !this.owner.value.company_name?.trim()) {
        this.error.set('La dénomination sociale est obligatoire pour une entreprise.');
        return false;
      }
    }
    if (s === 3 && this.location.invalid) {
      this.location.markAllAsTouched();
      this.error.set('La région est obligatoire.');
      return false;
    }
    if (s === 5) {
      if (this.staff.controls.owner_username.invalid || this.staff.controls.owner_password.invalid) {
        this.staff.markAllAsTouched();
        this.error.set('Identifiant et mot de passe propriétaire (min. 8 caractères).');
        return false;
      }
      if (!this.staff.value.manager_same_as_owner) {
        if (
          !this.staff.value.manager_username?.trim() ||
          (this.staff.value.manager_password || '').length < 8
        ) {
          this.error.set('Compte gérant : identifiant + mot de passe (min. 8), ou cochez « même personne ».');
          return false;
        }
      }
      if (
        !this.staff.value.admin_same_as_owner &&
        !this.staff.value.admin_same_as_manager
      ) {
        if (
          this.staff.value.admin_username?.trim() &&
          (this.staff.value.admin_password || '').length < 8
        ) {
          this.error.set('Mot de passe admin trop court (min. 8).');
          return false;
        }
      }
    }
    return true;
  }

  next(): void {
    if (!this.validateCurrentStep()) return;
    if (this.step() < 6) this.step.update((n) => n + 1);
  }

  back(): void {
    this.error.set('');
    if (this.step() > 1) this.step.update((n) => n - 1);
  }

  skip(): void {
    if (!this.canSkip()) return;
    this.error.set('');
    if (this.step() === 6) {
      this.submit();
      return;
    }
    this.step.update((n) => n + 1);
  }

  private buildPayload(): FarmOnboardPayload {
    const g = this.general.getRawValue();
    const o = this.owner.getRawValue();
    const loc = this.location.getRawValue();
    const c = this.characteristics.getRawValue();
    const st = this.staff.getRawValue();
    const reg = this.regional.getRawValue();

    const nameParts = (o.owner_full_name || '').trim().split(/\s+/);
    const first = st.owner_first_name || nameParts[0] || '';
    const last = st.owner_last_name || nameParts.slice(1).join(' ') || '';

    const staff: Record<string, unknown> = {
      manager_same_as_owner: !!st.manager_same_as_owner,
      admin_same_as_owner: !!st.admin_same_as_owner,
      admin_same_as_manager: !!st.admin_same_as_manager,
      owner: {
        username: st.owner_username.trim(),
        password: st.owner_password,
        email: st.owner_email || o.owner_email || '',
        first_name: first,
        last_name: last,
        phone: o.owner_phone,
      },
    };

    if (!st.manager_same_as_owner) {
      staff['manager'] = {
        username: st.manager_username.trim(),
        password: st.manager_password,
        email: st.manager_email || '',
        first_name: st.manager_first_name || '',
        last_name: st.manager_last_name || '',
      };
    }

    if (!st.admin_same_as_owner && !st.admin_same_as_manager && st.admin_username.trim()) {
      staff['admin'] = {
        username: st.admin_username.trim(),
        password: st.admin_password,
        email: st.admin_email || '',
      };
    }

    if (st.include_accountant && st.accountant_username.trim()) {
      staff['accountant'] = {
        username: st.accountant_username.trim(),
        password: st.accountant_password,
      };
    }
    if (st.include_livestock && st.livestock_username.trim()) {
      staff['livestock'] = {
        username: st.livestock_username.trim(),
        password: st.livestock_password,
      };
    }

    return {
      general: {
        name: g.name.trim(),
        exploitation_type: g.exploitation_type,
        founded_at: g.founded_at,
        status: g.status,
        description: g.description,
      },
      owner: { ...o },
      location: {
        ...loc,
        latitude: loc.latitude || null,
        longitude: loc.longitude || null,
        area_value: loc.area_value || null,
      },
      characteristics: {
        species: c.species,
        approx_animals: c.approx_animals || null,
        buildings_total: c.buildings_total || null,
        buildings_livestock: c.buildings_livestock || null,
        workers_count: c.workers_count || null,
        activities_primary: c.activities_primary,
        activities_secondary: c.activities_secondary,
      },
      staff,
      regional: {
        ...reg,
        payment_methods: reg.payment_methods,
      },
    };
  }

  submit(): void {
    if (this.step() < 6) {
      // Allow finish from step 5 if user jumps? No — only from 6 or skip 6
    }
    if (this.step() === 5 && !this.validateCurrentStep()) return;
    if (this.step() === 6 && !this.validateCurrentStep()) return;
    // When finishing from step 6, ensure staff was valid (already passed)
    if (this.step() < 5) return;

    this.loading.set(true);
    this.error.set('');
    const payload = this.buildPayload();
    this.auth.onboardFarm(payload).subscribe({
      next: () => {
        this.auth.loadFarms().subscribe({
          next: () => {
            this.loading.set(false);
            void this.router.navigateByUrl('/app');
          },
          error: () => {
            this.loading.set(false);
            void this.router.navigateByUrl('/app');
          },
        });
      },
      error: (err) => {
        this.loading.set(false);
        const detail =
          err?.error?.detail ||
          (typeof err?.error === 'object'
            ? JSON.stringify(err.error)
            : null) ||
          'Impossible de créer la ferme.';
        this.error.set(String(detail));
      },
    });
  }

  finish(): void {
    if (this.step() !== 6) return;
    this.submit();
  }
}
