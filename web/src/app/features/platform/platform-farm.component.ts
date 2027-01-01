import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable } from 'rxjs';
import { apiErrorMessage } from '../../core/api-errors';
import { PlatformApiService, PlatformFarmSheet } from '../../core/platform-api.service';
import { LabelPipe } from '../../shared/label.pipe';

const PROFILE = [
  ['name', 'Nom de la ferme'],
  ['owner_full_name', 'Propriétaire'],
  ['owner_phone', 'Téléphone du propriétaire'],
  ['phone', 'Téléphone de la ferme'],
  ['email', 'Adresse e-mail'],
  ['region', 'Région'],
  ['city', 'Ville ou cercle'],
  ['commune', 'Commune'],
  ['address', 'Adresse ou repère'],
] as const;

/** Fiche d’une ferme : identité, réglages, comptes et accès. */
@Component({
  selector: 'app-platform-farm',
  standalone: true,
  imports: [NgIf, NgFor, DatePipe, RouterLink, ReactiveFormsModule, LabelPipe],
  styleUrls: ['./platform-pages.scss'],
  template: `
    <section class="plat-page">
      <header class="plat-head">
        <p><a class="plat-back" routerLink="/platform/farms">Toutes les fermes</a></p>
        <h1>{{ farm()?.name || 'Ferme' }}</h1>
        <p *ngIf="farm() as f">
          <span class="plat-status" [class]="f.status">{{ f.status | label: 'f' }}</span>
          {{ f.has_lifetime_license ? 'Accès permanent' : f.has_saas_access ? 'Abonnement en cours' : 'Sans abonnement valable' }}
        </p>
      </header>

      <p class="plat-msg ok" role="status" *ngIf="msg()">{{ msg() }}</p>
      <p class="plat-msg err" role="alert" *ngIf="error()">{{ error() }}</p>

      <ng-container *ngIf="farm() as f">
        <div class="plat-panel">
          <h2>Identité et réglages</h2>
          <form class="plat-form" [formGroup]="form" (ngSubmit)="save()">
            <label *ngFor="let p of profile">{{ p[1] }} <input [formControlName]="p[0]" /></label>
            <label>Œufs par plateau <input type="number" min="1" formControlName="eggs_per_tray" /></label>
            <label>
              Devise
              <select formControlName="currency">
                <option value="XOF">FCFA (XOF)</option>
                <option value="XAF">FCFA CEMAC (XAF)</option>
              </select>
            </label>
            <label>
              Format de date
              <select formControlName="date_format">
                <option value="DD/MM/YYYY">JJ/MM/AAAA</option>
                <option value="YYYY-MM-DD">AAAA-MM-JJ</option>
              </select>
            </label>
            <div class="wide plat-foot">
              <button type="submit" class="plat-btn primary" [disabled]="busy() || form.invalid">Enregistrer</button>
              <button type="button" class="plat-btn warn" *ngIf="f.status === 'ACTIVE'" [disabled]="busy()" (click)="setStatus('SUSPENDED')">Suspendre l’accès</button>
              <button type="button" class="plat-btn ok" *ngIf="f.status !== 'ACTIVE'" [disabled]="busy()" (click)="setStatus('ACTIVE')">Rétablir l’accès</button>
            </div>
          </form>
        </div>

        <div class="plat-panel">
          <h2>Comptes</h2>
          <p *ngIf="password() as p">
            Mot de passe provisoire de {{ p.username }} : <strong class="plat-code">{{ p.temporary_password }}</strong><br />
            <span class="plat-muted">Il ne sera plus affiché et devra être changé à la connexion.</span>
          </p>
          <table class="stack plat-table">
            <thead><tr><th>Nom</th><th>Rôle</th><th>Téléphone</th><th>Dernière connexion</th><th></th></tr></thead>
            <tbody>
              <tr *ngFor="let m of f.members">
                <td data-label="Nom"><strong>{{ m.name }}</strong><div class="plat-muted">{{ m.username }}</div></td>
                <td data-label="Rôle">{{ m.roles.join(', ') }}{{ m.is_active ? '' : ' (désactivé)' }}</td>
                <td data-label="Téléphone">{{ m.phone || '—' }}</td>
                <td data-label="Dernière connexion">{{ (m.last_login | date: 'dd/MM/yyyy HH:mm') || 'Jamais' }}</td>
                <td>
                  <button type="button" class="plat-btn" *ngIf="asking() !== m.id" (click)="asking.set(m.id)">Mot de passe oublié</button>
                  <button type="button" class="plat-btn warn" *ngIf="asking() === m.id" [disabled]="busy()" (click)="reset(m.id)">Confirmer le nouveau mot de passe</button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </ng-container>
    </section>
  `,
})
export class PlatformFarmComponent implements OnInit {
  private readonly api = inject(PlatformApiService);
  private readonly fb = inject(FormBuilder);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  readonly profile = PROFILE;
  readonly farm = signal<PlatformFarmSheet | null>(null);
  readonly busy = signal(false);
  readonly msg = signal('');
  readonly error = signal('');
  readonly asking = signal('');
  readonly password = signal<{ username: string; temporary_password: string } | null>(null);

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    owner_full_name: [''],
    owner_phone: [''],
    phone: [''],
    email: ['', Validators.email],
    region: [''],
    city: [''],
    commune: [''],
    address: [''],
    eggs_per_tray: [30, [Validators.required, Validators.min(1)]],
    currency: ['XOF'],
    date_format: ['DD/MM/YYYY'],
  });

  ngOnInit(): void {
    this.api.getFarm(this.id).subscribe({
      next: (f) => this.show(f),
      error: (err) => this.error.set(apiErrorMessage(err, 'Ferme introuvable.')),
    });
  }

  private show(f: PlatformFarmSheet): void {
    this.farm.set(f);
    this.form.patchValue({
      ...Object.fromEntries(PROFILE.map(([k]) => [k, (f.profile[k] as string) ?? ''])),
      eggs_per_tray: f.settings.eggs_per_tray,
      currency: f.settings.currency,
      date_format: f.settings.date_format,
    });
  }

  private run<T>(call: Observable<T>, ok: (res: T) => void): void {
    this.busy.set(true);
    this.msg.set('');
    this.error.set('');
    call.subscribe({
      next: (res) => {
        this.busy.set(false);
        ok(res);
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Opération impossible.'));
      },
    });
  }

  save(): void {
    const { eggs_per_tray, currency, date_format, ...profile } = this.form.getRawValue();
    this.run(
      this.api.updateFarm(this.id, { profile, settings: { eggs_per_tray, currency, date_format } }),
      (f) => {
        this.show(f);
        this.msg.set('Ferme enregistrée.');
      }
    );
  }

  setStatus(status: string): void {
    this.run(this.api.patchFarmStatus(this.id, status), (f) => {
      this.farm.update((cur) => cur && { ...cur, status: f.status, has_saas_access: f.has_saas_access });
      this.msg.set(status === 'ACTIVE' ? 'Accès rétabli.' : 'Accès suspendu : la ferme reste en consultation.');
    });
  }

  reset(memberId: string): void {
    this.run(this.api.resetPassword(this.id, memberId), (res) => {
      this.asking.set('');
      this.password.set(res);
    });
  }
}
