import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { apiErrorMessage } from '../../core/api-errors';
import { PlatformApiService, PlatformTicket } from '../../core/platform-api.service';

/** Demandes d’aide envoyées par les fermes. */
@Component({
  selector: 'app-platform-tickets',
  standalone: true,
  imports: [NgIf, NgFor, DatePipe],
  styleUrls: ['./platform-pages.scss'],
  template: `
    <section class="plat-page">
      <header class="plat-head">
        <h1>Demandes d’aide</h1>
        <p>La réponse arrive dans l’espace de la ferme.</p>
      </header>
      <p class="plat-msg err" role="alert" *ngIf="error()">{{ error() }}</p>
      <div class="plat-panel" *ngFor="let t of tickets()">
        <h2>{{ t.subject }}</h2>
        <p class="plat-muted">{{ t.farm_name }} · {{ t.created_by_label }} · {{ t.created_at | date: 'dd/MM/yyyy HH:mm' }}</p>
        <p>{{ t.body }}</p>
        <p *ngIf="t.reply"><strong>Votre réponse :</strong> {{ t.reply }}</p>
        <form class="plat-form" *ngIf="!t.reply" (submit)="$event.preventDefault(); reply(t, answer.value)">
          <label class="wide">Réponse <textarea #answer rows="3"></textarea></label>
          <div class="wide"><button type="submit" class="plat-btn primary" [disabled]="busy() || !answer.value.trim()">Répondre</button></div>
        </form>
      </div>
      <p class="plat-muted" *ngIf="!tickets().length">{{ loading() ? 'Chargement…' : 'Aucune demande.' }}</p>
    </section>
  `,
})
export class PlatformTicketsComponent implements OnInit {
  private readonly api = inject(PlatformApiService);
  readonly tickets = signal<PlatformTicket[]>([]);
  readonly loading = signal(true);
  readonly busy = signal(false);
  readonly error = signal('');

  ngOnInit(): void {
    this.api.listTickets().subscribe({
      next: (list) => {
        this.tickets.set([...list].sort((a, b) => Number(!!a.reply) - Number(!!b.reply)));
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Chargement impossible.'));
      },
    });
  }

  reply(t: PlatformTicket, text: string): void {
    this.busy.set(true);
    this.error.set('');
    this.api.replyTicket(t.id, text.trim()).subscribe({
      next: (fresh) => {
        this.busy.set(false);
        this.tickets.update((l) => l.map((x) => (x.id === fresh.id ? fresh : x)));
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(apiErrorMessage(err, 'Réponse non envoyée.'));
      },
    });
  }
}
