import { Component, EventEmitter, Input, OnChanges, Output, signal } from '@angular/core';
import { NgIf } from '@angular/common';
import { toNumber } from '../core/operations-api.service';

/** Quantité d’un produit : les œufs se saisissent en plateaux et en œufs. */
@Component({
  selector: 'app-quantity-input',
  standalone: true,
  imports: [NgIf],
  template: `
    <div class="q" *ngIf="productType === 'EGGS'; else simple">
      <label>
        <input inputmode="numeric" [attr.aria-label]="label + ', plateaux'" [value]="trays()" (input)="trays.set($any($event.target).value); emitEggs()" />
        <small>plateaux</small>
      </label>
      <label>
        <input inputmode="numeric" [attr.aria-label]="label + ', œufs'" [value]="eggs()" (input)="eggs.set($any($event.target).value); emitEggs()" />
        <small>œufs</small>
      </label>
    </div>
    <ng-template #simple>
      <label class="q one">
        <input inputmode="decimal" [attr.aria-label]="label" [value]="single()" (input)="single.set($any($event.target).value); emitSingle()" />
        <small>{{ unit }}</small>
      </label>
    </ng-template>
  `,
  styles: [
    `
      .q { display: flex; gap: 0.5rem; }
      .q label, .q.one { display: flex; flex-direction: row; align-items: center; gap: 0.35rem; min-width: 0; font-weight: 500; }
      input { width: 5rem; min-width: 0; }
      small { color: var(--muted); }
    `,
  ],
})
export class QuantityInputComponent implements OnChanges {
  @Input() productType = '';
  @Input() unit = '';
  @Input() perTray = 30;
  @Input() label = 'Quantité';
  @Input() value: number | string = 0;
  @Output() readonly valueChange = new EventEmitter<number>();

  readonly trays = signal('');
  readonly eggs = signal('');
  readonly single = signal('');
  private last: number | null = null;

  ngOnChanges(): void {
    const n = Number(this.value) || 0;
    if (n === this.last) return;
    this.last = n;
    this.trays.set(n ? String(Math.floor(n / this.perTray)) : '');
    this.eggs.set(n ? String(n % this.perTray || '') : '');
    this.single.set(n ? String(n) : '');
  }

  emitEggs(): void {
    this.emit(toNumber(this.trays()) * this.perTray + toNumber(this.eggs()));
  }

  emitSingle(): void {
    this.emit(toNumber(this.single()));
  }

  private emit(n: number): void {
    this.last = n;
    this.valueChange.emit(n);
  }
}
