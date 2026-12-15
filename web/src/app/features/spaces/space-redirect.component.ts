import { Component, OnInit, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { resolveHomeSpace, roleCodesFromMembership } from '../../core/role-space';

/**
 * Point d’entrée `/app` → envoie vers l’espace métier du rôle.
 */
@Component({
  selector: 'app-space-redirect',
  standalone: true,
  template: `<p class="muted">Ouverture de votre espace…</p>`,
  styles: [
    `
      .muted {
        padding: 2rem;
        color: var(--text-muted, #6b7280);
      }
    `,
  ],
})
export class SpaceRedirectComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    const codes = roleCodesFromMembership(this.auth.activeMembership());
    const { path } = resolveHomeSpace(codes);
    void this.router.navigateByUrl(path, { replaceUrl: true });
  }
}
