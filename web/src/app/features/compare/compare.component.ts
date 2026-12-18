import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { apiErrorMessage } from '../../core/api-errors';
import { FarmApiService } from '../../core/farm-api.service';
import { ConsolidationFarmRow, OwnerConsolidation } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';

interface Metric {
  key: string;
  label: string;
  unit: string;
  /** Vrai si une valeur haute est une bonne nouvelle. */
  higherIsBetter: boolean;
  value: (f: ConsolidationFarmRow) => number;
}

const n = (v: string | number | undefined | null) => Number(v || 0);

const METRICS: Metric[] = [
  { key: 'result', label: 'Résultat du mois', unit: 'FCFA', higherIsBetter: true, value: (f) => n(f.month_result_xof) },
  { key: 'in', label: 'Encaissements du mois', unit: 'FCFA', higherIsBetter: true, value: (f) => n(f.month_in_xof) },
  { key: 'treasury', label: 'Trésorerie', unit: 'FCFA', higherIsBetter: true, value: (f) => n(f.treasury_xof) },
  { key: 'receivable', label: 'Créances clients', unit: 'FCFA', higherIsBetter: false, value: (f) => n(f.receivable_xof) },
  { key: 'animals', label: 'Animaux', unit: 'têtes', higherIsBetter: true, value: (f) => f.animals_total },
  {
    key: 'sick', label: 'Taux d’animaux malades', unit: '%', higherIsBetter: false,
    value: (f) => (f.animals_total ? Math.round((f.animals_sick / f.animals_total) * 1000) / 10 : 0),
  },
  { key: 'stock', label: 'Articles en stock bas', unit: '', higherIsBetter: false, value: (f) => f.low_stock_count },
  { key: 'tasks', label: 'Tâches en retard', unit: '', higherIsBetter: false, value: (f) => f.overdue_tasks },
];

/** Comparateur de fermes pour les propriétaires multi-sites. */
@Component({
  selector: 'app-compare',
  standalone: true,
  imports: [NgFor, NgIf, DecimalPipe, IconComponent],
  templateUrl: './compare.component.html',
  styleUrl: './compare.component.scss',
})
export class CompareComponent implements OnInit {
  private readonly api = inject(FarmApiService);

  readonly metrics = METRICS;
  readonly data = signal<OwnerConsolidation | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly metricKey = signal('result');

  readonly metric = computed(() => METRICS.find((m) => m.key === this.metricKey()) ?? METRICS[0]);

  readonly ranking = computed(() => {
    const d = this.data();
    if (!d) return [];
    const m = this.metric();
    const rows = d.farms.map((f) => ({ farm: f, value: m.value(f) }));
    rows.sort((a, b) => (m.higherIsBetter ? b.value - a.value : a.value - b.value));
    const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
    return rows.map((r, i) => ({ ...r, rank: i + 1, pct: (Math.abs(r.value) / max) * 100 }));
  });

  /** Pour chaque indicateur, la ferme la mieux placée. */
  readonly champions = computed(() => {
    const d = this.data();
    if (!d || d.farms.length < 2) return [];
    return METRICS.map((m) => {
      const sorted = [...d.farms].sort((a, b) => (m.higherIsBetter ? m.value(b) - m.value(a) : m.value(a) - m.value(b)));
      return { metric: m, farm: sorted[0], value: m.value(sorted[0]) };
    });
  });

  ngOnInit(): void {
    this.api.ownerConsolidation().subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Comparaison indisponible.'));
      },
    });
  }

  cell(m: Metric, f: ConsolidationFarmRow): number {
    return m.value(f);
  }

  isBest(m: Metric, f: ConsolidationFarmRow): boolean {
    const d = this.data();
    if (!d || d.farms.length < 2) return false;
    const values = d.farms.map((x) => m.value(x));
    const best = m.higherIsBetter ? Math.max(...values) : Math.min(...values);
    return m.value(f) === best;
  }
}
