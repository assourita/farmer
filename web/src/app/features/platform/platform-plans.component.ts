import { Component, OnInit, inject, signal } from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { apiErrorMessage } from '../../core/api-errors';
import { PlatformApiService, PlatformPlan } from '../../core/platform-api.service';

/** Formules d’abonnement et prix proposés aux propriétaires. */
@Component({
  selector: 'app-platform-plans',
  standalone: true,
  imports: [NgIf, NgFor, DecimalPipe, ReactiveFormsModule],
  styleUrls: ['./platform-pages.scss'],
  template: `
    <section class="plat-page">
      <header class="plat-head">
        <h1>Formules et prix</h1>
        <p>Ce que les propriétaires voient dans « Abonnement ».</p>
      </header>
      <p class="plat-msg ok" role="status" *ngIf="msg()">{{ msg() }}</p>
      <p class="plat-msg err" role="alert" *ngIf="error()">{{ error() }}</p>

      <div class="plat-panel">
        <table class="stack plat-table">
          <thead><tr><th>Formule</th><th>Période</th><th>Prix</th><th>Limites</th><th>Visible</th><th></th></tr></thead>
          <tbody>
            <tr *ngFor="let p of plans()">
              <td data-label="Formule"><strong>{{ p.name }}</strong><div class="plat-muted">{{ p.description }}</div></td>
              <td data-label="Période">{{ periods[p.billing_period] || p.billing_period }}</td>
              <td data-label="Prix">{{ +p.price_xof | number: '1.0-0' }} FCFA</td>
              <td data-label="Limites">{{ p.max_users ? p.max_users + ' comptes' : 'Comptes illimités' }}, {{ p.max_animals ? p.max_animals + ' animaux' : 'animaux illimités' }}</td>
              <td data-label="Visible">{{ p.is_active ? 'Oui' : 'Non' }}</td>
              <td><button type="button" class="plat-btn" (click)="edit(p)">Modifier</button></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="plat-panel">
        <h2>{{ editing() ? 'Modifier ' + editing()!.name : 'Nouvelle formule' }}</h2>
        <form class="plat-form" [formGroup]="form" (ngSubmit)="save()">
          <label>Nom <input formControlName="name" /></label>
          <label>
            Période
            <select formControlName="billing_period">
              <option value="MONTHLY">Mensuelle</option>
              <option value="YEARLY">Annuelle</option>
              <option value="CUSTOM">Sur mesure</option>
            </select>
          </label>
          <label>Prix (FCFA) <input type="number" min="0" formControlName="price_xof" /></label>
          <label>Comptes, au plus <input type="number" min="1" formControlName="max_users" placeholder="Sans limite" /></label>
          <label>Animaux, au plus <input type="number" min="1" formControlName="max_animals" placeholder="Sans limite" /></label>
          <label>
            Visible
            <select formControlName="is_active">
              <option [ngValue]="true">Oui</option>
              <option [ngValue]="false">Non</option>
            </select>
          </label>
          <label class="wide">Description <input formControlName="description" /></label>
          <div class="wide plat-foot">
            <button type="submit" class="plat-btn primary" [disabled]="form.invalid || busy()">Enregistrer</button>
            <button type="button" class="plat-btn" *ngIf="editing()" (click)="edit(null)">Annuler</button>
          </div>
        </form>
      </div>
    </section>
  `,
})
export class PlatformPlansComponent implements OnInit {
  private readonly api = inject(PlatformApiService);
  private readonly fb = inject(FormBuilder);
  readonly periods: Record<string, string> = { MONTHLY: 'Mensuelle', YEARLY: 'Annuelle', CUSTOM: 'Sur mesure' };
  readonly plans = signal<PlatformPlan[]>([]);
  readonly editing = signal<PlatformPlan | null>(null);
  readonly busy = signal(false);
  readonly msg = signal('');
  readonly error = signal('');
  readonly form = this.fb.group({
    name: ['', Validators.required],
    billing_period: ['MONTHLY', Validators.required],
    price_xof: [0, [Validators.required, Validators.min(0)]],
    max_users: [null as number | null],
    max_animals: [null as number | null],
    is_active: [true],
    description: [''],
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.api.listPlans().subscribe({
      next: (list) => this.plans.set(list),
      error: (err) => this.error.set(apiErrorMessage(err, 'Chargement impossible.')),
    });
  }

  edit(p: PlatformPlan | null): void {
    this.editing.set(p);
    this.form.reset(
      p
        ? { ...p, price_xof: Number(p.price_xof) }
        : { name: '', billing_period: 'MONTHLY', price_xof: 0, max_users: null, max_animals: null, is_active: true, description: '' }
    );
  }

  save(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    const plan = this.editing();
    const slug = (v.name ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    this.busy.set(true);
    this.msg.set('');
    this.error.set('');
    this.api
      .savePlan({
        ...(plan ? { id: plan.id } : { code: slug }),
        name: v.name ?? '',
        description: v.description ?? '',
        billing_period: v.billing_period ?? 'MONTHLY',
        price_xof: String(v.price_xof ?? 0),
        max_users: v.max_users || null,
        max_animals: v.max_animals || null,
        is_active: !!v.is_active,
      })
      .subscribe({
        next: () => {
          this.busy.set(false);
          this.msg.set('Formule enregistrée.');
          this.edit(null);
          this.reload();
        },
        error: (err) => {
          this.busy.set(false);
          this.error.set(apiErrorMessage(err, 'Enregistrement impossible. Une formule porte peut-être déjà ce nom.'));
        },
      });
  }
}
