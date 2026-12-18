import { Component, Input, computed, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { Payment } from '../core/models';

type Week = { label: string; inbound: number; outbound: number };

/**
 * Histogramme « encaissements / décaissements » sur N semaines,
 * calculé à partir des paiements réels (maquette : CA et dépenses · 8 semaines).
 */
@Component({
  selector: 'app-week-bars',
  standalone: true,
  imports: [NgFor, NgIf],
  template: `
    <ng-container *ngIf="hasData(); else empty">
      <div class="bars">
        <div class="bar-group" *ngFor="let w of weeks()">
          <div class="bar-pair">
            <span class="bar" [style.height.%]="pct(w.inbound)" [title]="w.label + ' · entrées ' + fmt(w.inbound)"></span>
            <span class="bar amber" *ngIf="!inboundOnly" [style.height.%]="pct(w.outbound)" [title]="w.label + ' · sorties ' + fmt(w.outbound)"></span>
          </div>
          <span class="bar-label">{{ w.label }}</span>
        </div>
      </div>
      <div class="legend">
        <span><i></i>{{ inLabel }}</span>
        <span *ngIf="!inboundOnly"><i class="amber"></i>{{ outLabel }}</span>
      </div>
    </ng-container>
    <ng-template #empty>
      <p class="empty-line">Aucun paiement enregistré sur les {{ count }} dernières semaines.</p>
    </ng-template>
  `,
})
export class WeekBarsComponent {
  private readonly source = signal<Payment[]>([]);
  @Input() set payments(v: Payment[] | null | undefined) {
    this.source.set(v || []);
  }
  @Input() count = 8;
  @Input() inLabel = 'Encaissements';
  @Input() outLabel = 'Décaissements';
  /** N'afficher que les entrées (ex. CA par semaine du commercial). */
  @Input() inboundOnly = false;

  readonly weeks = computed<Week[]>(() => {
    const now = new Date();
    const monday = new Date(now);
    monday.setHours(0, 0, 0, 0);
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    const weeks: Array<Week & { start: number; end: number }> = [];
    for (let i = this.count - 1; i >= 0; i--) {
      const start = new Date(monday);
      start.setDate(start.getDate() - i * 7);
      const end = new Date(start);
      end.setDate(end.getDate() + 7);
      weeks.push({
        label: 'S' + isoWeek(start),
        inbound: 0,
        outbound: 0,
        start: start.getTime(),
        end: end.getTime(),
      });
    }
    for (const p of this.source()) {
      if (p.status && ['CANCELLED', 'FAILED'].includes(p.status)) continue;
      const t = new Date(p.paid_at).getTime();
      const w = weeks.find((x) => t >= x.start && t < x.end);
      if (!w) continue;
      const amount = Number(p.amount_xof || 0);
      if (p.direction === 'INBOUND') w.inbound += amount;
      else w.outbound += amount;
    }
    return weeks.map(({ label, inbound, outbound }) => ({ label, inbound, outbound }));
  });

  readonly max = computed(() =>
    Math.max(1, ...this.weeks().flatMap((w) => [w.inbound, w.outbound]))
  );
  readonly hasData = computed(() =>
    this.weeks().some((w) => w.inbound || (!this.inboundOnly && w.outbound))
  );

  pct(v: number): number {
    return Math.round((v / this.max()) * 100);
  }

  fmt(v: number): string {
    return v.toLocaleString('fr-FR') + ' FCFA';
  }
}

function isoWeek(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  return Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
}
