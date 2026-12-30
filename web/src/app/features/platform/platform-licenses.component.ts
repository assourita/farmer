import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import {
  PlatformApiService,
  PlatformFarm,
  PlatformLicense,
  PlatformPlan,
  PlatformSubscription,
} from '../../core/platform-api.service';
import { LabelPipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-platform-licenses',
  standalone: true,
  imports: [DatePipe, LabelPipe, NgIf, NgFor, ReactiveFormsModule],
  templateUrl: './platform-licenses.component.html',
  styleUrls: ['./platform-pages.scss'],
})
export class PlatformLicensesComponent implements OnInit {
  private readonly api = inject(PlatformApiService);
  private readonly fb = inject(FormBuilder);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly farms = signal<PlatformFarm[]>([]);
  readonly licenses = signal<PlatformLicense[]>([]);
  readonly subscriptions = signal<PlatformSubscription[]>([]);
  readonly plans = signal<PlatformPlan[]>([]);
  readonly busy = signal(false);

  readonly lifetimeForm = this.fb.nonNullable.group({
    farm_id: ['', Validators.required],
    notes: [''],
  });

  readonly subForm = this.fb.nonNullable.group({
    farm_id: ['', Validators.required],
    plan_id: ['', Validators.required],
    duration_days: [30 as number | null],
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      farms: this.api.listFarms().pipe(catchError(() => of([] as PlatformFarm[]))),
      licenses: this.api
        .listLicenses()
        .pipe(catchError(() => of([] as PlatformLicense[]))),
      subscriptions: this.api
        .listSubscriptions()
        .pipe(catchError(() => of([] as PlatformSubscription[]))),
      plans: this.api.listPlans().pipe(catchError(() => of([] as PlatformPlan[]))),
    }).subscribe({
      next: ({ farms, licenses, subscriptions, plans }) => {
        this.farms.set(farms);
        this.licenses.set(licenses);
        this.subscriptions.set(subscriptions);
        this.plans.set(plans.filter((p) => p.is_active));
        this.loading.set(false);
        if (farms.length && !this.lifetimeForm.value.farm_id) {
          this.lifetimeForm.patchValue({ farm_id: farms[0].id });
          this.subForm.patchValue({ farm_id: farms[0].id });
        }
        if (plans.length && !this.subForm.value.plan_id) {
          const active = plans.find((p) => p.is_active) ?? plans[0];
          this.subForm.patchValue({ plan_id: active.id });
        }
      },
      error: () => {
        this.error.set('Impossible de charger les abonnements.');
        this.loading.set(false);
      },
    });
  }

  grantLifetime(): void {
    if (this.lifetimeForm.invalid) return;
    this.busy.set(true);
    this.msg.set('');
    const { farm_id, notes } = this.lifetimeForm.getRawValue();
    this.api.grantLifetime(farm_id, notes).subscribe({
      next: () => {
        this.msg.set('Accès permanent accordé.');
        this.busy.set(false);
        this.reload();
      },
      error: (err) => {
        this.error.set(
          err?.error?.detail || 'Accès permanent refusé.'
        );
        this.busy.set(false);
      },
    });
  }

  createSubscription(): void {
    if (this.subForm.invalid) return;
    this.busy.set(true);
    this.msg.set('');
    const { farm_id, plan_id, duration_days } = this.subForm.getRawValue();
    this.api
      .createSubscription(
        farm_id,
        plan_id,
        duration_days != null ? Number(duration_days) : undefined
      )
      .subscribe({
        next: () => {
          this.msg.set('Abonnement créé.');
          this.busy.set(false);
          this.reload();
        },
        error: (err) => {
          this.error.set(err?.error?.detail || 'Échec de création abonnement.');
          this.busy.set(false);
        },
      });
  }
}
