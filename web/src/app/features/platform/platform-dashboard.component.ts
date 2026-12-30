import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import {
  PlatformApiService,
  PlatformFarm,
  PlatformLicense,
  PlatformSubscription,
} from '../../core/platform-api.service';

@Component({
  selector: 'app-platform-dashboard',
  standalone: true,
  imports: [NgIf, RouterLink],
  templateUrl: './platform-dashboard.component.html',
  styleUrls: ['./platform-pages.scss'],
})
export class PlatformDashboardComponent implements OnInit {
  private readonly api = inject(PlatformApiService);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly farms = signal<PlatformFarm[]>([]);
  readonly licenses = signal<PlatformLicense[]>([]);
  readonly subscriptions = signal<PlatformSubscription[]>([]);

  readonly pendingPayments = signal(0);
  readonly openTickets = signal(0);

  readonly activeFarms = computed(
    () => this.farms().filter((f) => f.status === 'ACTIVE').length
  );
  readonly suspendedFarms = computed(
    () => this.farms().filter((f) => f.status === 'SUSPENDED').length
  );
  readonly lifetimeCount = computed(
    () =>
      this.licenses().filter(
        (l) => l.license_type === 'LIFETIME' && l.status === 'ACTIVE'
      ).length
  );
  readonly activeSubs = computed(
    () => this.subscriptions().filter((s) => s.status === 'ACTIVE').length
  );

  ngOnInit(): void {
    this.api.listPayments().subscribe((list) =>
      this.pendingPayments.set(list.filter((p) => p.status === 'PENDING').length)
    );
    this.api.listTickets().subscribe((list) =>
      this.openTickets.set(list.filter((t) => !t.reply).length)
    );
    forkJoin({
      farms: this.api.listFarms().pipe(catchError(() => of([] as PlatformFarm[]))),
      licenses: this.api
        .listLicenses()
        .pipe(catchError(() => of([] as PlatformLicense[]))),
      subscriptions: this.api
        .listSubscriptions()
        .pipe(catchError(() => of([] as PlatformSubscription[]))),
    }).subscribe({
      next: ({ farms, licenses, subscriptions }) => {
        this.farms.set(farms);
        this.licenses.set(licenses);
        this.subscriptions.set(subscriptions);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger le tableau de bord plateforme.');
        this.loading.set(false);
      },
    });
  }
}
