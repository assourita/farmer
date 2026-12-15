import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { ConsolidationFarmRow, OwnerConsolidation } from '../../core/models';
import {
  EmptyStateComponent,
  LoadingStateComponent,
  PageHeaderComponent,
  StatCardComponent,
} from '../../shared';

@Component({
  selector: 'app-consolidation',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    DecimalPipe,
    RouterLink,
    PageHeaderComponent,
    StatCardComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './consolidation.component.html',
  styleUrl: './consolidation.component.scss',
})
export class ConsolidationComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  readonly data = signal<OwnerConsolidation | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly switching = signal<string | null>(null);

  readonly farmCount = computed(() => this.data()?.totals.farms_count ?? 0);
  readonly multiSite = computed(() => this.farmCount() > 1);

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.api.ownerConsolidation().subscribe({
      next: (res) => {
        this.data.set(res);
        this.loading.set(false);
        this.error.set('');
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Chargement de la consolidation impossible.');
      },
    });
  }

  openFarm(row: ConsolidationFarmRow): void {
    this.switching.set(row.farm_id);
    this.auth.switchFarm(row.farm_id).subscribe({
      next: () => {
        void this.router.navigateByUrl('/app/spaces/owner').then(() => {
          location.reload();
        });
      },
      error: () => {
        this.switching.set(null);
        this.error.set('Impossible de basculer vers cette ferme.');
      },
    });
  }

  isActive(row: ConsolidationFarmRow): boolean {
    return this.auth.activeFarmId() === row.farm_id;
  }
}
