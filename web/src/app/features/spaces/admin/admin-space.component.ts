import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  AuditLogEntry,
  Employee,
  FarmBackup,
  FarmMembership,
  FarmRole,
} from '../../../core/models';
import {
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
} from '../../../shared';

/** Admin technique : comptes & rôles uniquement — pas de finance. */
@Component({
  selector: 'app-admin-space',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    RouterLink,
    ReactiveFormsModule,
    DatePipe,
    IconComponent,
    KpiComponent,
    LoadingStateComponent,
  ],
  templateUrl: './admin-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './admin-space.component.scss'],
})
export class AdminSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly members = signal<FarmMembership[]>([]);
  readonly allRoles = signal<FarmRole[]>([]);
  readonly roles = computed(() =>
    this.allRoles().filter(
      (r) => !['OWNER', 'FARM_MANAGER', 'ADMIN'].includes(r.code)
    )
  );
  readonly employees = signal<Employee[]>([]);
  readonly inactiveCount = signal(0);
  readonly saasInfo = signal<string>('');
  readonly filterStatus = signal<'all' | 'active' | 'inactive'>('all');
  readonly filterRole = signal('');
  readonly unlinkedMembers = signal<FarmMembership[]>([]);
  /** Brouillons par membership id — enregistrés via bouton. */
  readonly drafts = signal<Record<string, { role_code: string; is_active: boolean }>>(
    {}
  );
  readonly savingId = signal<string | null>(null);
  readonly audit = signal<AuditLogEntry[]>([]);
  readonly lastBackup = signal<FarmBackup | null>(null);
  readonly showInvite = signal(false);
  readonly firstName = computed(
    () => this.auth.user()?.first_name || this.auth.user()?.username || ''
  );
  readonly recentMembers = computed(() => this.members().slice(0, 5));

  readonly activeCount = computed(
    () => this.members().filter((m) => m.is_active).length
  );

  readonly filteredMembers = computed(() => {
    let list = this.members();
    const st = this.filterStatus();
    if (st === 'active') list = list.filter((m) => m.is_active);
    if (st === 'inactive') list = list.filter((m) => !m.is_active);
    const role = this.filterRole();
    if (role) {
      list = list.filter(
        (m) => m.role_code === role || (m.role_codes || []).includes(role)
      );
    }
    return list;
  });

  readonly inviteForm = this.fb.nonNullable.group({
    username: ['', Validators.required],
    role_code: ['EMPLOYEE', Validators.required],
  });

  ngOnInit(): void {
    if (!this.auth.hasPermission('users.manage')) {
      this.loading.set(false);
      this.error.set('Accès réservé à l’administrateur (gestion des comptes).');
      return;
    }
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    forkJoin({
      members: this.api
        .listFarmMembers()
        .pipe(catchError(() => of([] as FarmMembership[]))),
      roles: this.api.listFarmRoles().pipe(catchError(() => of([] as FarmRole[]))),
      employees: this.api
        .listEmployees()
        .pipe(catchError(() => of({ results: [] as Employee[] }))),
      saas: this.api.saasAccess().pipe(catchError(() => of(null))),
      audit: this.auth.hasPermission('audit.view')
        ? this.api
            .listAuditLogs()
            .pipe(catchError(() => of({ results: [] as AuditLogEntry[] })))
        : of({ results: [] as AuditLogEntry[] }),
      backups: this.api
        .listBackups()
        .pipe(catchError(() => of({ results: [] as FarmBackup[] }))),
    }).subscribe({
      next: (res) => {
        this.members.set(res.members);
        this.allRoles.set(res.roles);
        this.employees.set(res.employees.results || []);
        const nextDrafts: Record<string, { role_code: string; is_active: boolean }> =
          {};
        for (const m of res.members) {
          nextDrafts[m.id] = {
            role_code: m.role_code,
            is_active: m.is_active,
          };
        }
        this.drafts.set(nextDrafts);
        this.audit.set((res.audit.results || []).slice(0, 4));
        const backups = [...(res.backups.results || [])].sort((a, b) =>
          b.created_at.localeCompare(a.created_at)
        );
        this.lastBackup.set(backups[0] || null);
        this.inactiveCount.set(res.members.filter((m) => !m.is_active).length);
        const linkedUserIds = new Set(
          (res.employees.results || [])
            .map((e) => e.user)
            .filter((u): u is string => !!u)
        );
        this.unlinkedMembers.set(
          res.members.filter(
            (m) => m.is_active && m.user_id && !linkedUserIds.has(m.user_id)
          )
        );
        const saas = res.saas as {
          plan_name?: string;
          seats_used?: number;
          seats_limit?: number;
        } | null;
        if (saas) {
          const seats =
            saas.seats_used != null && saas.seats_limit != null
              ? `${saas.seats_used}/${saas.seats_limit} sièges`
              : '';
          this.saasInfo.set(
            [saas.plan_name, seats].filter(Boolean).join(' · ') || 'Accès SaaS OK'
          );
        } else {
          this.saasInfo.set('');
        }
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Chargement impossible.');
        this.loading.set(false);
      },
    });
  }

  invite(): void {
    if (this.inviteForm.invalid) return;
    const v = this.inviteForm.getRawValue();
    this.api
      .inviteFarmMember({ username: v.username, role_codes: [v.role_code] })
      .subscribe({
        next: () => {
          this.msg.set('Compte rattaché.');
          this.inviteForm.patchValue({ username: '' });
          this.showInvite.set(false);
          this.reload();
        },
        error: (e) => this.msg.set(e?.error?.detail || 'Échec.'),
      });
  }

  memberRoles(m: FarmMembership): string {
    const names = (m.roles || []).map((r) => r.name).filter(Boolean);
    return names.length ? names.join(', ') : m.role_name;
  }

  auditIcon(a: AuditLogEntry): { icon: string; tone: string } {
    const act = (a.action || '').toLowerCase();
    if (act.includes('approv')) return { icon: 'check', tone: '' };
    if (act.includes('role') || a.entity_type?.toLowerCase().includes('member'))
      return { icon: 'users', tone: 'blue' };
    if (act.includes('delete') || act.includes('archiv') || act.includes('reject'))
      return { icon: 'alert-triangle', tone: 'amber' };
    return { icon: 'file-text', tone: 'grey' };
  }

  draftOf(m: FarmMembership): { role_code: string; is_active: boolean } {
    return (
      this.drafts()[m.id] || { role_code: m.role_code, is_active: m.is_active }
    );
  }

  isDirty(m: FarmMembership): boolean {
    const d = this.draftOf(m);
    return d.role_code !== m.role_code || d.is_active !== m.is_active;
  }

  setDraftRole(m: FarmMembership, event: Event): void {
    const role_code = (event.target as HTMLSelectElement).value;
    this.drafts.update((all) => ({
      ...all,
      [m.id]: { ...this.draftOf(m), role_code },
    }));
  }

  setDraftActive(m: FarmMembership, active: boolean): void {
    this.drafts.update((all) => ({
      ...all,
      [m.id]: { ...this.draftOf(m), is_active: active },
    }));
  }

  resetDraft(m: FarmMembership): void {
    this.drafts.update((all) => ({
      ...all,
      [m.id]: { role_code: m.role_code, is_active: m.is_active },
    }));
  }

  saveMember(m: FarmMembership): void {
    if (!this.isDirty(m) || this.savingId()) return;
    const d = this.draftOf(m);
    this.savingId.set(m.id);
    this.api
      .updateFarmMember(m.id, {
        role_codes: [d.role_code],
        is_active: d.is_active,
      })
      .subscribe({
        next: () => {
          this.msg.set(`Compte enregistré — ${m.user_label || m.username}.`);
          this.savingId.set(null);
          this.reload();
        },
        error: (e) => {
          this.savingId.set(null);
          this.msg.set(e?.error?.detail || 'Enregistrement impossible.');
        },
      });
  }

  createEmployeeForMember(m: FarmMembership): void {
    if (!m.user_id) {
      this.msg.set('Compte sans user_id — impossible de lier.');
      return;
    }
    const label = (m.user_label || m.username || 'Membre').trim();
    const parts = label.split(/\s+/);
    const first = parts[0] || m.username || 'Prénom';
    const last = parts.slice(1).join(' ') || m.username || 'Nom';
    this.api
      .createEmployee({
        first_name: first,
        last_name: last,
        job_title: m.role_name || 'Employé',
        status: 'ACTIVE',
        user: m.user_id,
      })
      .subscribe({
        next: () => {
          this.msg.set(`Fiche employé créée pour ${m.username}.`);
          this.reload();
        },
        error: (e) => this.msg.set(e?.error?.detail || 'Création fiche impossible.'),
      });
  }
}
