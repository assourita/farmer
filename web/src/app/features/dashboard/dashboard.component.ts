import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import {
  resolveHomeSpace,
  roleCodesFromMembership,
} from '../../core/role-space';

/**
 * Ancienne vue « tableau de bord » générique.
 * Redirige vers l’espace métier du rôle (évite les erreurs de permissions).
 */
@Component({
  selector: 'app-dashboard',
  standalone: true,
  template: `<p class="muted">Redirection vers votre espace…</p>`,
  styles: [
    `
      .muted {
        padding: 2rem;
        color: var(--text-muted, #6b7280);
      }
    `,
  ],
})
export class DashboardComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    const codes = roleCodesFromMembership(this.auth.activeMembership());
    const { path } = resolveHomeSpace(codes);
    void this.router.navigateByUrl(path, { replaceUrl: true });
  }
}
