import { Component, Input } from '@angular/core';

@Component({
  selector: 'app-status-badge',
  standalone: true,
  template: `<span class="pill" [class]="toneClass">{{ label }}</span>`,
})
export class StatusBadgeComponent {
  @Input({ required: true }) label = '';
  @Input() tone: 'default' | 'warn' | 'danger' | 'info' = 'default';

  get toneClass(): string {
    return this.tone === 'default' ? 'pill' : `pill ${this.tone}`;
  }
}
