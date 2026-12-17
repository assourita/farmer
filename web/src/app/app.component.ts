import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  template: `
    <router-outlet />
    @if (auth.restoring()) {
      <div class="splash" role="status">
        <span class="mark" aria-hidden="true">FM</span>
        @if (auth.serverUnreachable()) {
          <strong>Serveur injoignable</strong>
          <p>Vérifiez votre connexion, puis réessayez.</p>
          <button type="button" (click)="reload()">Réessayer</button>
        } @else {
          <strong>Ouverture de votre espace…</strong>
          <p class="slow">
            Le serveur se réveille, cela peut prendre une à deux minutes.
          </p>
        }
      </div>
    }
  `,
  styles: [
    `
      :host {
        display: block;
        min-height: 100vh;
      }
      .splash {
        position: fixed;
        inset: 0;
        z-index: 100;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 0.75rem;
        padding: 1.5rem;
        text-align: center;
        background: var(--bg);
        animation: appear 0.2s 0.3s both;
      }
      .mark {
        width: 3.5rem;
        height: 3.5rem;
        border-radius: 999px;
        display: grid;
        place-items: center;
        background: linear-gradient(145deg, #86efac, #22a06b);
        color: #052e16;
        font-weight: 800;
      }
      p {
        margin: 0;
        color: var(--muted);
      }
      .slow {
        animation: appear 0.3s 5s both;
      }
      @keyframes appear {
        from {
          opacity: 0;
        }
      }
    `,
  ],
})
export class AppComponent {
  readonly auth = inject(AuthService);

  reload(): void {
    location.reload();
  }
}
