import { Component, Input } from '@angular/core';
import { NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { IconComponent } from './icon.component';

@Component({
  selector: 'app-stat-card',
  standalone: true,
  imports: [NgIf, RouterLink, IconComponent],
  template: `
    <a
      class="stat-card"
      [class.warn]="tone === 'warn'"
      [class.danger]="tone === 'danger'"
      [routerLink]="link || null"
    >
      <div class="stat-top">
        <span class="stat-icon" *ngIf="icon">
          <app-icon [name]="icon" [size]="18"></app-icon>
        </span>
        <span class="stat-label">{{ label }}</span>
      </div>
      <strong class="stat-value">{{ value }}</strong>
      <span class="stat-hint" *ngIf="hint">{{ hint }}</span>
    </a>
  `,
  styles: [
    `
      .stat-card {
        display: flex;
        flex-direction: column;
        gap: 0.45rem;
        padding: 1rem 1.1rem;
        background: var(--surface);
        border: 1px solid var(--line);
        border-radius: var(--radius);
        box-shadow: var(--shadow);
        text-decoration: none;
        color: inherit;
        min-height: 110px;
        transition: border-color 0.15s ease, transform 0.15s ease;
      }
      .stat-card:hover {
        border-color: #c9d5c9;
        transform: translateY(-1px);
      }
      .stat-card.warn {
        background: linear-gradient(180deg, #fffaf3 0%, #fff 70%);
        border-color: #fde68a;
      }
      .stat-card.danger {
        background: linear-gradient(180deg, #fef5f5 0%, #fff 70%);
        border-color: #fecaca;
      }
      .stat-top {
        display: flex;
        align-items: center;
        gap: 0.5rem;
      }
      .stat-icon {
        width: 1.85rem;
        height: 1.85rem;
        border-radius: 0.5rem;
        display: grid;
        place-items: center;
        background: var(--green-soft);
        color: var(--green-primary);
      }
      .stat-card.warn .stat-icon {
        background: var(--warn-soft);
        color: #b45309;
      }
      .stat-card.danger .stat-icon {
        background: var(--danger-soft);
        color: var(--danger);
      }
      .stat-label {
        font-size: 0.8rem;
        color: var(--muted);
        font-weight: 600;
      }
      .stat-value {
        font-size: 1.65rem;
        line-height: 1.1;
        letter-spacing: -0.03em;
      }
      .stat-hint {
        font-size: 0.75rem;
        color: var(--muted);
      }
    `,
  ],
})
export class StatCardComponent {
  @Input({ required: true }) label = '';
  @Input({ required: true }) value: string | number = '';
  @Input() hint = '';
  @Input() link = '';
  @Input() icon = '';
  @Input() tone: 'default' | 'warn' | 'danger' = 'default';
}
