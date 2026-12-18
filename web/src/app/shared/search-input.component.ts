import { Component, EventEmitter, Input, Output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { IconComponent } from './icon.component';

@Component({
  selector: 'app-search-input',
  standalone: true,
  imports: [FormsModule, IconComponent],
  template: `
    <label class="search">
      <app-icon class="ico" name="search" [size]="16"></app-icon>
      <input
        type="search"
        [placeholder]="placeholder"
        [ngModel]="value"
        (ngModelChange)="onChange($event)"
        (keyup.enter)="submitted.emit(value)"
      />
    </label>
  `,
  styles: [
    `
      .search {
        position: relative;
        display: block;
        width: 100%;
      }
      .ico {
        position: absolute;
        left: 0.85rem;
        top: 50%;
        transform: translateY(-50%);
        color: var(--muted);
        pointer-events: none;
      }
      input {
        width: 100%;
        padding-left: 2.35rem;
        border-radius: 0.65rem;
        background: var(--surface-3);
        border-color: transparent;
      }
      input:focus {
        background: var(--surface);
        border-color: var(--line);
      }
    `,
  ],
})
export class SearchInputComponent {
  @Input() placeholder = 'Rechercher…';
  @Input() value = '';
  @Output() valueChange = new EventEmitter<string>();
  @Output() submitted = new EventEmitter<string>();

  onChange(v: string): void {
    this.value = v;
    this.valueChange.emit(v);
  }
}
