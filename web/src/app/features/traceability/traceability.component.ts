import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  TraceCertificate,
  TraceDossier,
  TraceLookupResult,
} from '../../core/models';
import {
  EmptyStateComponent,
  LoadingStateComponent,
  PageHeaderComponent,
} from '../../shared';
import { LabelPipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-traceability',
  standalone: true,
  imports: [
    LabelPipe,
    NgFor,
    NgIf,
    DatePipe,
    FormsModule,
    RouterLink,
    PageHeaderComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './traceability.component.html',
  styleUrl: './traceability.component.scss',
})
export class TraceabilityComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);

  readonly canIssue = computed(() =>
    this.auth.hasAnyPermission('sales.manage', 'animals.update')
  );

  readonly query = signal('');
  readonly lookup = signal<TraceLookupResult | null>(null);
  readonly dossier = signal<TraceDossier | null>(null);
  readonly certificates = signal<TraceCertificate[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  readonly notes = signal('');

  ngOnInit(): void {
    this.search('');
  }

  search(q?: string): void {
    const term = q !== undefined ? q : this.query();
    this.loading.set(true);
    this.api.traceLookup(term.trim()).subscribe({
      next: (res) => {
        this.lookup.set(res);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Recherche impossible.');
      },
    });
  }

  openAnimal(id: string): void {
    this.loadDossier({ animal: id });
  }

  openBatch(id: string): void {
    this.loadDossier({ batch: id });
  }

  loadDossier(params: { animal?: string; batch?: string }): void {
    this.loading.set(true);
    this.error.set('');
    this.api.traceDossier(params).subscribe({
      next: (d) => {
        this.dossier.set(d);
        this.loading.set(false);
        this.api.listTraceCertificates(params).subscribe({
          next: (res) => this.certificates.set(res.results || []),
          error: () => this.certificates.set([]),
        });
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Dossier de traçabilité introuvable.');
      },
    });
  }

  clearDossier(): void {
    this.dossier.set(null);
    this.certificates.set([]);
    this.notes.set('');
  }

  issue(): void {
    if (!this.canIssue()) return;
    const d = this.dossier();
    if (!d) return;
    const payload: Record<string, unknown> = {
      notes: this.notes(),
    };
    if (d.animal_id) payload['animal_id'] = d.animal_id;
    if (d.batch_id) payload['batch_id'] = d.batch_id;
    this.api.issueTraceCertificate(payload).subscribe({
      next: (cert) => {
        this.message.set(`Certificat ${cert.number} émis.`);
        this.error.set('');
        this.certificates.update((list) => [cert, ...list]);
        this.downloadPdf(cert.id, cert.number);
      },
      error: (err) => {
        this.error.set(err?.error?.detail || 'Émission impossible.');
      },
    });
  }

  downloadPdf(id: string, number?: string): void {
    this.api.downloadTraceCertificatePdf(id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `tracabilite-${number || id}.pdf`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Téléchargement PDF impossible.'),
    });
  }

  kindLabel(kind: string): string {
    const map: Record<string, string> = {
      ORIGIN: 'Origine',
      MOVEMENT: 'Mouvement',
      HEALTH: 'Santé',
      SALE: 'Vente',
      DELIVERY: 'Livraison',
      BATCH_EVENT: 'Lot',
    };
    return map[kind] || kind;
  }
}
