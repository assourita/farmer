import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgClass, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { BreedingKpis, Forecasts, KpiAlert } from '../../core/models';
import { IconComponent } from '../../shared/icon.component';

type Period = 7 | 30 | 90;

/**
 * Indicateurs techniques d'élevage comparés aux références, alertes,
 * prévisions (aliment, trésorerie) et rapport mensuel PDF.
 */
@Component({
  selector: 'app-performance',
  standalone: true,
  imports: [NgIf, NgFor, NgClass, DecimalPipe, FormsModule, RouterLink, IconComponent],
  templateUrl: './performance.component.html',
  styleUrl: './performance.component.scss',
})
export class PerformanceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  readonly auth = inject(AuthService);

  readonly period = signal<Period>(30);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly kpis = signal<BreedingKpis | null>(null);
  readonly forecast = signal<Forecasts | null>(null);
  readonly month = signal(PerformanceComponent.previousMonth());
  readonly pdfBusy = signal(false);

  readonly canSeeMoney = computed(() =>
    this.auth.hasAnyPermission('finance.view', 'reports.view')
  );
  readonly canMonthly = computed(() =>
    this.auth.hasAnyPermission('finance.view', 'reports.view')
  );

  readonly alerts = computed<KpiAlert[]>(() => {
    const all = [...(this.kpis()?.alerts ?? []), ...(this.forecast()?.alerts ?? [])];
    return all.sort((a, b) => (a.level === b.level ? 0 : a.level === 'critical' ? -1 : 1));
  });

  readonly layers = computed(() => (this.kpis()?.batches ?? []).filter((b) => b.is_layer));
  readonly maxEggs = computed(() =>
    Math.max(1, ...(this.kpis()?.daily ?? []).map((d) => d.eggs))
  );
  /** Barres de la courbe : au plus 31 points pour rester lisible. */
  readonly bars = computed(() => {
    const daily = this.kpis()?.daily ?? [];
    const step = Math.ceil(daily.length / 31);
    return daily.filter((_, i) => (daily.length - 1 - i) % step === 0);
  });

  ngOnInit(): void {
    this.load();
  }

  setPeriod(p: Period): void {
    this.period.set(p);
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    const to = new Date();
    const from = new Date();
    from.setDate(to.getDate() - (this.period() - 1));
    forkJoin({
      kpis: this.api.getBreedingKpis(iso(from), iso(to)),
      forecast: this.api.getForecasts().pipe(catchError(() => of(null))),
    }).subscribe({
      next: ({ kpis, forecast }) => {
        this.kpis.set(kpis);
        this.forecast.set(forecast);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Chargement des indicateurs impossible.'));
      },
    });
  }

  ref(code: string): string {
    const r = this.kpis()?.references?.[code];
    if (!r) return '';
    const bound = r.min != null ? `≥ ${r.min}` : r.max != null ? `≤ ${r.max}` : '';
    return `Réf. ${bound} ${r.unit}`.trim();
  }

  /** '' = dans la référence, 'amber' / 'red' = écart. */
  tone(code: string, value: number | null | undefined): string {
    const r = this.kpis()?.references?.[code];
    if (!r || value == null) return 'grey';
    const target = r.min ?? r.max ?? 0;
    const bad = (r.min != null && value < r.min) || (r.max != null && value > r.max);
    if (!bad) return '';
    return Math.abs(value - target) >= Math.max(1, Math.abs(target) * 0.2) ? 'red' : 'amber';
  }

  fmt(value: number | null | undefined, unit = '', digits = 1): string {
    if (value == null) return '—';
    const n = value.toLocaleString('fr-FR', { maximumFractionDigits: digits });
    return unit ? `${n} ${unit}` : n;
  }

  fcfa(value: number | null | undefined): string {
    if (value == null) return '—';
    return Math.round(value).toLocaleString('fr-FR').replace(/\u202f|\u00a0/g, ' ') + ' FCFA';
  }

  dayLabel(date: string): string {
    const d = new Date(date + 'T00:00:00');
    return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  }

  feedTone(days: number | null): string {
    if (days == null) return 'grey';
    if (days < 3) return 'red';
    if (days < 7) return 'amber';
    return '';
  }

  feedPct(days: number | null): number {
    return days == null ? 0 : Math.min(100, (days / 30) * 100);
  }

  downloadMonthly(): void {
    const month = this.month();
    if (!/^\d{4}-\d{2}$/.test(month) || this.pdfBusy()) return;
    this.pdfBusy.set(true);
    this.api.downloadMonthlyReport(month).subscribe({
      next: (blob) => {
        this.pdfBusy.set(false);
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `rapport-${month}.pdf`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      },
      error: (err) => {
        this.pdfBusy.set(false);
        this.error.set(apiErrorMessage(err, 'Rapport mensuel indisponible.'));
      },
    });
  }

  private static previousMonth(): string {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
}

function iso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
