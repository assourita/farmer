import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { ConsolidationFarmRow, OwnerConsolidation } from '../../core/models';
import { downloadCsv, toCsv } from '../../core/csv';
import { IconComponent } from '../../shared/icon.component';

@Component({
  selector: 'app-consolidation',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    DecimalPipe,
    RouterLink,
    IconComponent,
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

  num(value: string | number | undefined | null): number {
    return Number(value ?? 0);
  }

  export(): void {
    const d = this.data();
    if (!d) return;
    downloadCsv(
      'fermes',
      toCsv(
        [
          { title: 'Ferme', value: (f: ConsolidationFarmRow) => f.farm_name },
          { title: 'Lieu', value: (f: ConsolidationFarmRow) => f.city || f.region },
          { title: 'Formule', value: (f: ConsolidationFarmRow) => f.plan_label },
          { title: 'Animaux', value: (f: ConsolidationFarmRow) => f.animals_total },
          { title: 'Poules', value: (f: ConsolidationFarmRow) => f.poultry_total },
          { title: 'Membres', value: (f: ConsolidationFarmRow) => f.members_count },
          { title: 'Résultat du mois (FCFA)', value: (f: ConsolidationFarmRow) => f.month_result_xof },
          { title: 'Trésorerie (FCFA)', value: (f: ConsolidationFarmRow) => f.treasury_xof },
          { title: 'Créances (FCFA)', value: (f: ConsolidationFarmRow) => f.receivable_xof },
          { title: 'Dettes (FCFA)', value: (f: ConsolidationFarmRow) => f.payable_xof },
          { title: 'Statut', value: (f: ConsolidationFarmRow) => this.statusLabel(f.farm_status) },
        ],
        d.farms
      )
    );
  }

  statusLabel(s: string): string {
    return ({ ACTIVE: 'Active', SUSPENDED: 'Suspendue', ARCHIVED: 'Archivée' } as Record<string, string>)[s] ?? s;
  }

  isActive(row: ConsolidationFarmRow): boolean {
    return this.auth.activeFarmId() === row.farm_id;
  }
}
