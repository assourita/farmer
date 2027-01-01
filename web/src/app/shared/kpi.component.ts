import { Component, Input } from '@angular/core';
import { NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IconComponent } from './icon.component';

/** Carte indicateur des maquettes web : tuile icône + libellé + valeur + tendance. */
@Component({
  selector: 'app-kpi',
  standalone: true,
  imports: [NgIf, RouterLink, IconComponent],
  template: `
    <a class="kpi" [routerLink]="link || null" [queryParams]="query || null">
      <span class="tile" [class]="'tile ' + tone">
        <app-icon [name]="icon" [size]="20"></app-icon>
      </span>
      <span class="kpi-body">
        <span class="kpi-label">{{ label }}</span>
        <strong class="kpi-value">{{ value }}</strong>
        <span class="kpi-hint" [class.up]="trend === 'up'" [class.down]="trend === 'down'" *ngIf="hint">
          {{ hint }}
        </span>
      </span>
    </a>
  `,
  styles: [':host { display: contents; }'],
})
export class KpiComponent {
  @Input({ required: true }) label = '';
  @Input() value: string | number | null = '';
  @Input() hint = '';
  @Input() icon = 'bar-chart-3';
  /** '' (sable), 'amber', 'blue', 'red', 'grey' */
  @Input() tone = '';
  @Input() trend: '' | 'up' | 'down' = '';
  @Input() link: string | null = null;
  @Input() query: Record<string, string> | null = null;
}
