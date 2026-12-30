import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { Employee, FarmMembership, FarmRole } from '../../core/models';
import { roleCodesFromMembership } from '../../core/role-space';
import { downloadCsv, toCsv } from '../../core/csv';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';

/** Les trois seuls rôles ; le propriétaire est seul à les donner. */
const OWNER_GATED_ROLES = new Set(['OWNER', 'FARM_MANAGER', 'COURIER']);

@Component({
  selector: 'app-team',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    RouterLink,
    ReactiveFormsModule,
    DrawerComponent,
    IconComponent,
  ],
  templateUrl: './team.component.html',
  styleUrl: './team.component.scss',
})
export class TeamComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly members = signal<FarmMembership[]>([]);
  readonly allRoles = signal<FarmRole[]>([]);
  readonly employees = signal<Employee[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);
  readonly canManage = signal(false);
  readonly isOwner = computed(() =>
    roleCodesFromMembership(this.auth.activeMembership()).includes('OWNER')
  );
  readonly roles = computed(() =>
    this.allRoles().filter((r) => this.canToggleRole(r.code))
  );
  readonly selectedInviteRoles = signal<string[]>(['FARM_MANAGER']);
  readonly query = signal('');
  readonly filterStatus = signal<'all' | 'active' | 'inactive'>('active');
  readonly filterRole = signal('');
  readonly selectedId = signal<string | null>(null);
  readonly inviteOpen = signal(false);
  /** Brouillon rôles / statut — enregistrés uniquement via « Enregistrer ». */
  readonly draftRoles = signal<string[]>([]);
  readonly draftActive = signal(true);
  readonly saving = signal(false);

  /** Personne nouvelle, ou compte déjà ouvert dans une autre ferme. */
  readonly existing = signal(false);
  readonly created = signal<{ name: string; login: string; password: string } | null>(null);
  readonly form = this.fb.nonNullable.group({ username: ['', Validators.required] });
  readonly accountForm = this.fb.nonNullable.group({
    first_name: ['', Validators.required],
    last_name: ['', Validators.required],
    email: ['', Validators.email],
    phone: [''],
    role: ['FARM_MANAGER', Validators.required],
  });

  openInvite(): void {
    this.created.set(null);
    this.existing.set(false);
    this.accountForm.reset();
    this.inviteOpen.set(true);
  }

  createAccount(): void {
    if (this.accountForm.invalid || this.saving()) return;
    const { role, ...person } = this.accountForm.getRawValue();
    this.saving.set(true);
    this.api.createFarmAccount({ ...person, role_codes: [role] }).subscribe({
      next: (m) => {
        this.saving.set(false);
        this.created.set({
          name: m.user_label || m.username || '',
          login: person.email || m.username || '',
          password: m.temporary_password,
        });
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Création du compte impossible.'));
      },
    });
  }

  readonly activeCount = computed(
    () => this.members().filter((m) => m.is_active).length
  );
  readonly inactiveCount = computed(
    () => this.members().filter((m) => !m.is_active).length
  );
  readonly financeCount = computed(
    () => this.members().filter((m) => m.can_approve_financial).length
  );

  readonly filteredMembers = computed(() => {
    let list = this.members();
    const st = this.filterStatus();
    if (st === 'active') list = list.filter((m) => m.is_active);
    if (st === 'inactive') list = list.filter((m) => !m.is_active);
    const role = this.filterRole();
    if (role) {
      list = list.filter((m) =>
        (m.role_codes || [m.role_code]).includes(role)
      );
    }
    const q = this.query().trim().toLowerCase();
    if (q) {
      list = list.filter((m) => {
        const label = `${m.user_label || ''} ${m.username || ''}`.toLowerCase();
        return label.includes(q);
      });
    }
    return list;
  });

  readonly selected = computed(() => {
    const id = this.selectedId();
    if (!id) return null;
    return this.members().find((m) => m.id === id) || null;
  });

  readonly selectedEmployee = computed(() => {
    const m = this.selected();
    if (!m?.user_id) return null;
    return this.employees().find((e) => e.user === m.user_id) || null;
  });

  /** Nom du responsable hiérarchique, d'après la fiche RH liée au compte. */
  managerOf(member: FarmMembership): string {
    const emp = this.employees().find((e) => e.user === member.user_id);
    if (!emp?.reports_to) return '—';
    return this.employees().find((e) => e.id === emp.reports_to)?.full_name || '—';
  }

  export(): void {
    downloadCsv(
      'comptes-roles',
      toCsv(
        [
          { title: 'Membre', value: (m: FarmMembership) => m.user_label || m.username },
          { title: 'Identifiant', value: (m: FarmMembership) => m.username },
          { title: 'Rôles', value: (m: FarmMembership) => this.roleNames(m).join(', ') },
          { title: 'Responsable', value: (m: FarmMembership) => this.managerOf(m) },
          { title: 'Finances', value: (m: FarmMembership) => (m.can_approve_financial ? 'Oui' : 'Non') },
          { title: 'Statut', value: (m: FarmMembership) => (m.is_active ? 'Actif' : 'Inactif') },
        ],
        this.filteredMembers()
      )
    );
  }

  readonly isDirty = computed(() => {
    const m = this.selected();
    if (!m) return false;
    const savedRoles = [...(m.role_codes || [m.role_code])].sort().join(',');
    const draft = [...this.draftRoles()].sort().join(',');
    return draft !== savedRoles || this.draftActive() !== m.is_active;
  });

  ngOnInit(): void {
    this.canManage.set(this.auth.hasPermission('users.manage'));
    if (!this.canManage()) {
      this.loading.set(false);
      this.error.set('Accès réservé à la gestion des comptes et rôles.');
      return;
    }
    this.reload();
  }

  reload(after?: () => void): void {
    this.loading.set(true);
    forkJoin({
      roles: this.api.listFarmRoles().pipe(catchError(() => of([] as FarmRole[]))),
      members: this.api
        .listFarmMembers()
        .pipe(catchError(() => of([] as FarmMembership[]))),
      employees: this.api
        .listEmployees()
        .pipe(catchError(() => of({ results: [] as Employee[] }))),
    }).subscribe({
      next: (res) => {
        this.allRoles.set(res.roles);
        this.members.set(res.members);
        this.employees.set(res.employees.results || []);
        this.loading.set(false);
        this.error.set('');
        const id = this.selectedId();
        if (id) {
          const updated = res.members.find((x) => x.id === id);
          if (updated) {
            this.draftRoles.set(this.currentRoles(updated));
            this.draftActive.set(updated.is_active);
          }
        }
        after?.();
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Impossible de charger les comptes.');
      },
    });
  }

  /** Mot de passe provisoire, affiché une seule fois. */
  readonly temporaryPassword = signal('');
  readonly resetAsked = signal(false);

  canResetPassword(m: FarmMembership): boolean {
    if (m.user_id === this.auth.user()?.id) return false;
    const codes = m.role_codes || [m.role_code];
    return this.isOwner() || !codes.some((c) => OWNER_GATED_ROLES.has(c));
  }

  resetPassword(m: FarmMembership): void {
    if (this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.api.resetMemberPassword(m.id).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.resetAsked.set(false);
        this.temporaryPassword.set(res.temporary_password);
      },
      error: (err) => {
        this.saving.set(false);
        this.resetAsked.set(false);
        this.error.set(apiErrorMessage(err, 'Réinitialisation impossible.'));
      },
    });
  }

  private clearReset(): void {
    this.temporaryPassword.set('');
    this.resetAsked.set(false);
  }

  openMember(m: FarmMembership): void {
    this.clearReset();
    this.selectedId.set(m.id);
    this.draftRoles.set(this.currentRoles(m));
    this.draftActive.set(m.is_active);
  }

  closeDetail(): void {
    this.clearReset();
    this.selectedId.set(null);
    this.draftRoles.set([]);
    this.draftActive.set(true);
  }

  resetDraft(): void {
    const m = this.selected();
    if (!m) return;
    this.draftRoles.set(this.currentRoles(m));
    this.draftActive.set(m.is_active);
    this.error.set('');
  }

  toggleInviteRole(code: string, checked: boolean): void {
    if (!this.canToggleRole(code)) return;
    const cur = new Set(this.selectedInviteRoles());
    if (checked && code === 'COURIER') cur.clear();
    if (checked) {
      if (code !== 'COURIER') cur.delete('COURIER');
      cur.add(code);
    } else cur.delete(code);
    if (!cur.size) cur.add('FARM_MANAGER');
    this.selectedInviteRoles.set([...cur]);
  }

  canToggleRole(code: string): boolean {
    if (OWNER_GATED_ROLES.has(code) && !this.isOwner()) return false;
    return true;
  }

  inviteHas(code: string): boolean {
    return this.selectedInviteRoles().includes(code);
  }

  draftHas(code: string): boolean {
    return this.draftRoles().includes(code);
  }

  /** Rôles actuels du compte ; un ancien rôle retiré n’est pas repris. */
  private currentRoles(m: FarmMembership): string[] {
    return (m.role_codes || [m.role_code]).filter((c) => OWNER_GATED_ROLES.has(c));
  }

  roleNames(member: FarmMembership): string[] {
    const codes = member.role_codes || [member.role_code];
    const byCode = new Map(this.allRoles().map((r) => [r.code, r.name]));
    const names = codes.flatMap((c) => byCode.get(c) || []);
    return names.length ? names : ['Ancien compte, sans accès'];
  }

  invite(): void {
    if (this.form.invalid) return;
    const username = this.form.getRawValue().username;
    const role_codes = this.selectedInviteRoles();
    this.api.inviteFarmMember({ username, role_codes }).subscribe({
      next: () => {
        this.message.set(`Compte ${username} — rôle : ${role_codes.map((c) => this.allRoles().find((r) => r.code === c)?.name || c).join(', ')}`);
        this.error.set('');
        this.form.patchValue({ username: '' });
        this.selectedInviteRoles.set(['FARM_MANAGER']);
        this.inviteOpen.set(false);
        this.reload();
      },
      error: (err) =>
        this.error.set(
          err?.error?.detail || 'Invitation impossible (utilisateur introuvable ?).'
        ),
    });
  }

  toggleDraftRole(code: string, checked: boolean): void {
    if (!this.canToggleRole(code)) {
      this.error.set(
        'Seul le propriétaire attribue les rôles.'
      );
      return;
    }
    const cur = new Set(this.draftRoles());
    // Le coursier n’a pas d’autre rôle.
    if (checked && code === 'COURIER') cur.clear();
    if (checked) {
      if (code !== 'COURIER') cur.delete('COURIER');
      cur.add(code);
    } else cur.delete(code);
    if (!cur.size) {
      this.error.set('Au moins un rôle est requis.');
      return;
    }
    this.error.set('');
    this.draftRoles.set([...cur]);
  }

  setDraftActive(active: boolean): void {
    this.draftActive.set(active);
  }

  saveMember(): void {
    const m = this.selected();
    if (!m || !this.isDirty() || this.saving()) return;
    const role_codes = this.draftRoles();
    if (!role_codes.length) {
      this.error.set('Au moins un rôle est requis.');
      return;
    }
    this.saving.set(true);
    this.api
      .updateFarmMember(m.id, {
        role_codes,
        is_active: this.draftActive(),
      })
      .subscribe({
        next: () => {
          this.message.set(
            `Compte enregistré — ${m.user_label || m.username}.`
          );
          this.error.set('');
          this.saving.set(false);
          this.reload();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(
            err?.error?.detail || 'Enregistrement du compte impossible.'
          );
        },
      });
  }

  financeHint(role: FarmRole): string {
    return role.can_approve_financial ? ' · finance' : '';
  }

  initials(member: FarmMembership): string {
    const label = (member.user_label || member.username || '?').trim();
    const parts = label.split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
    }
    return label.slice(0, 2).toUpperCase();
  }
}
