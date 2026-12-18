import { Component, computed, inject, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { orderedRoleCodes, roleCodesFromMembership } from '../../core/role-space';
import { IconComponent } from '../../shared/icon.component';
import { HELP_GUIDES, HelpGuide, ROLE_TITLES } from './help-content';

/** Centre d'aide : guides courts filtrés selon le rôle, avec emplacement vidéo. */
@Component({
  selector: 'app-help',
  standalone: true,
  imports: [NgFor, NgIf, RouterLink, IconComponent],
  templateUrl: './help.component.html',
  styleUrl: './help.component.scss',
})
export class HelpComponent {
  private readonly auth = inject(AuthService);

  readonly myRoles = computed(() => orderedRoleCodes(roleCodesFromMembership(this.auth.activeMembership())));
  readonly roleFilter = signal<string>('mine');
  readonly query = signal('');
  readonly open = signal<string | null>(null);
  readonly roleTitles = ROLE_TITLES;
  readonly allRoles = Object.keys(ROLE_TITLES);

  readonly guides = computed(() => {
    const q = this.query().trim().toLowerCase();
    const filter = this.roleFilter();
    const roles = filter === 'mine' ? this.myRoles() : filter === 'all' ? this.allRoles : [filter];
    return HELP_GUIDES.filter(
      (g) =>
        g.roles.some((r) => roles.includes(r)) &&
        (!q || g.title.toLowerCase().includes(q) || g.steps.some((s) => s.toLowerCase().includes(q)))
    );
  });

  toggle(g: HelpGuide): void {
    this.open.set(this.open() === g.id ? null : g.id);
  }

  myRoleLabel(): string {
    return this.myRoles().map((r) => ROLE_TITLES[r] ?? r).join(', ');
  }
}
