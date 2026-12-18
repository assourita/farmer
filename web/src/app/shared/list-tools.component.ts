import { Component, Input, inject, signal } from '@angular/core';
import { NgIf } from '@angular/common';
import { CsvColumn, downloadCsv, toCsv } from '../core/csv';
import { ListStore } from '../core/list-store';
import { ToastService } from '../core/toast.service';
import { IconComponent } from './icon.component';
import { SearchInputComponent } from './search-input.component';

/** Barre commune des listes : recherche, filtres (contenu projeté), export. */
@Component({
  selector: 'app-list-tools',
  standalone: true,
  imports: [NgIf, IconComponent, SearchInputComponent],
  template: `
    <div class="tools">
      <app-search-input
        *ngIf="placeholder"
        class="search"
        [placeholder]="placeholder"
        [value]="store.search()"
        (valueChange)="store.setSearch($event)"
      ></app-search-input>
      <ng-content></ng-content>
      <button type="button" class="ghost" *ngIf="store.filtered()" (click)="store.clear()">
        Tout afficher
      </button>
      <button
        type="button"
        class="ghost export"
        *ngIf="columns.length"
        [disabled]="exporting() || !store.total()"
        (click)="export()"
      >
        <app-icon name="download" [size]="16"></app-icon>
        {{ exporting() ? 'Export…' : 'Excel' }}
      </button>
    </div>
  `,
  styles: [
    `
      .tools {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 0.6rem;
      }
      .search {
        flex: 1 1 240px;
        max-width: 420px;
      }
      .export {
        display: inline-flex;
        align-items: center;
        gap: 0.4rem;
        margin-left: auto;
      }
      @media (max-width: 700px) {
        .search {
          flex-basis: 100%;
          max-width: none;
        }
      }
    `,
  ],
})
export class ListToolsComponent {
  private readonly toast = inject(ToastService);

  @Input({ required: true }) store!: ListStore<any>;
  @Input() placeholder = '';
  @Input() columns: CsvColumn<any>[] = [];
  @Input() fileName = 'export';

  readonly exporting = signal(false);

  export(): void {
    this.exporting.set(true);
    this.store.all().subscribe({
      next: (rows) => {
        downloadCsv(this.fileName, toCsv(this.columns, rows));
        this.exporting.set(false);
      },
      error: () => {
        this.toast.error('Export impossible. Réessayez.');
        this.exporting.set(false);
      },
    });
  }
}
