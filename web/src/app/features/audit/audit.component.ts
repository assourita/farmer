import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf, SlicePipe } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { AuditLogEntry } from '../../core/models';
import {
  EmptyStateComponent,
  LoadingStateComponent,
  PageHeaderComponent,
} from '../../shared';

@Component({
  selector: 'app-audit',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    SlicePipe,
    PageHeaderComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './audit.component.html',
  styleUrl: './audit.component.scss',
})
export class AuditComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly logs = signal<AuditLogEntry[]>([]);
  readonly query = signal('');

  ngOnInit(): void {
    if (!this.auth.hasPermission('audit.view')) {
      this.loading.set(false);
      this.error.set('Accès réservé à la consultation des journaux d’audit.');
      return;
    }
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.api.listAuditLogs().subscribe({
      next: (res) => {
        this.logs.set(res.results || []);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger le journal.');
        this.loading.set(false);
      },
    });
  }

  filtered(): AuditLogEntry[] {
    const q = this.query().trim().toLowerCase();
    if (!q) return this.logs();
    return this.logs().filter((l) => {
      const hay = `${l.action} ${l.entity_type} ${l.entity_id} ${l.username || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }
}
