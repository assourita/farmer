import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import {
  AttendanceRecord,
  AttendanceStatus,
  Employee,
  FarmMembership,
  FarmRole,
  FarmTask,
} from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';
import { LabelPipe } from '../../shared/label.pipe';
import { ListToolsComponent } from '../../shared/list-tools.component';
import { PagerComponent } from '../../shared/pager.component';
import { PayrollComponent } from '../payroll/payroll.component';

type TabId = 'fiches' | 'presences' | 'paie';

const STATUS: Record<string, string> = {
  ACTIVE: 'Actif',
  ON_LEAVE: 'En congé',
  SUSPENDED: 'Suspendu',
  TERMINATED: 'Départ',
};

const ATTENDANCE: Record<string, string> = {
  PRESENT: 'Présent',
  ABSENT: 'Absent',
  HALF: 'Demi-journée',
  LEAVE: 'Congé',
};

@Component({
  selector: 'app-employees',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    LabelPipe,
    DrawerComponent,
    IconComponent,
    ListToolsComponent,
    PagerComponent,
    PayrollComponent,
  ],
  templateUrl: './employees.component.html',
  styleUrl: './employees.component.scss',
})
export class EmployeesComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly canManage = computed(() => this.auth.hasPermission('employees.manage'));
  readonly canViewTeam = computed(() => this.auth.hasPermission('users.manage'));
  /** La paie (montants, avances) n'est montrée qu'aux profils qui voient les finances. */
  readonly canSeePay = computed(
    () =>
      this.auth.canApproveFinancial() ||
      this.auth.hasPermission('finance.view') ||
      this.auth.hasPermission('payments.view')
  );

  readonly statuses = Object.keys(STATUS);
  readonly attendanceStatuses = Object.keys(ATTENDANCE) as AttendanceStatus[];

  readonly tab = signal<TabId>('fiches');
  readonly people = new ListStore<Employee>((q) => this.api.list('employees', q));
  readonly members = signal<FarmMembership[]>([]);
  readonly farmRoles = signal<FarmRole[]>([]);

  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  /* Fiche ouverte */
  readonly detail = signal<Employee | null>(null);
  readonly detailTasks = signal<FarmTask[]>([]);
  readonly detailAttendance = signal<AttendanceRecord[]>([]);
  readonly detailAccount = computed(() => {
    const user = this.detail()?.user;
    return user ? this.members().find((m) => m.user_id === user) ?? null : null;
  });
  readonly presentDays = computed(() => {
    const rows = this.detailAttendance();
    const worked = rows.reduce(
      (s, r) => s + (r.status === 'PRESENT' ? 1 : r.status === 'HALF' ? 0.5 : 0),
      0
    );
    return { worked, total: rows.length };
  });

  /* Formulaire */
  readonly editing = signal<Employee | null>(null);
  readonly formOpen = signal(false);
  readonly saving = signal(false);
  readonly roleCodes = signal<string[]>(['EMPLOYEE']);
  /**
   * Rôles proposés : ceux que l'utilisateur peut donner, plus ceux déjà
   * portés par la fiche (affichés grisés) ; jamais Propriétaire pour le gérant.
   */
  readonly pickableRoles = computed(() =>
    this.farmRoles().filter((r) => r.assignable !== false || this.roleCodes().includes(r.code))
  );
  /** Postes : liste fixe des métiers de la ferme, jamais de saisie libre. */
  private readonly editingJob = signal('');
  readonly jobTitles = computed(() => {
    const base = [
      'Gérant',
      'Responsable d’élevage',
      'Vétérinaire',
      'Magasinier',
      'Comptable',
      'Commercial',
      'Ouvrier',
      'Gardien',
      'Chauffeur',
    ];
    const assignable = new Set(this.farmRoles().filter((r) => r.assignable !== false).map((r) => r.code));
    if (!assignable.has('FARM_MANAGER')) base.splice(base.indexOf('Gérant'), 1);
    const cur = this.editingJob();
    return cur && !base.includes(cur) ? [cur, ...base] : base;
  });
  readonly form = this.fb.nonNullable.group({
    first_name: ['', Validators.required],
    last_name: ['', Validators.required],
    job_title: ['Ouvrier'],
    phone: [''],
    address: [''],
    hire_date: [''],
    status: ['ACTIVE'],
    remuneration_xof: [''],
    observations: [''],
    documents_note: [''],
  });

  /* Présences */
  readonly active = signal<Employee[]>([]);
  readonly attendanceDate = signal(new Date().toISOString().slice(0, 10));
  readonly attendance = signal<Record<string, AttendanceStatus>>({});
  readonly attendanceSaved = signal(false);
  readonly attendanceSaving = signal(false);
  readonly attendanceCounts = computed(() => {
    const counts: Record<string, number> = { PRESENT: 0, ABSENT: 0, HALF: 0, LEAVE: 0 };
    for (const e of this.active()) counts[this.attendanceOf(e.id)] += 1;
    return counts;
  });

  readonly columns = computed<CsvColumn<Employee>[]>(() => [
    { title: 'Nom', value: (e) => e.last_name },
    { title: 'Prénom', value: (e) => e.first_name },
    { title: 'Poste', value: (e) => e.job_title },
    { title: 'Rôles', value: (e) => (e.role_names ?? []).join(', ') },
    { title: 'Téléphone', value: (e) => e.phone },
    { title: 'Embauche', value: (e) => e.hire_date },
    { title: 'Statut', value: (e) => this.statusLabel(e.status) },
    ...(this.canSeePay()
      ? [
          { title: 'Salaire (FCFA)', value: (e: Employee) => e.remuneration_xof },
          { title: 'Avances (FCFA)', value: (e: Employee) => e.open_advances_xof },
        ]
      : []),
  ]);

  ngOnInit(): void {
    const params = this.route.snapshot.queryParamMap;
    const tab = params.get('tab');
    if (tab === 'presences' || tab === 'paie') this.tab.set(tab);
    this.people.setFilter('status', 'ACTIVE');
    if (this.tab() === 'presences') this.loadAttendance();
    const id = params.get('id');
    if (id) this.open(id);

    this.api
      .listFarmRoles()
      .pipe(catchError(() => of([] as FarmRole[])))
      .subscribe((roles) => this.farmRoles.set(roles ?? []));
    if (this.canViewTeam()) {
      this.api
        .listFarmMembers()
        .pipe(catchError(() => of([] as FarmMembership[])))
        .subscribe((m) => this.members.set(m));
    }
  }

  setTab(tab: TabId): void {
    this.tab.set(tab);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: tab === 'fiches' ? null : tab, id: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (tab === 'presences') this.loadAttendance();
  }

  /* ——— Fiche ——— */

  open(id: string): void {
    this.detailTasks.set([]);
    this.detailAttendance.set([]);
    this.api.getEmployee(id).subscribe({
      next: (e) => this.detail.set(e),
      error: () => this.error.set('Fiche introuvable.'),
    });
    this.api.listTasks('', id).subscribe({
      next: (res) => this.detailTasks.set((res.results ?? []).slice(0, 5)),
      error: () => this.detailTasks.set([]),
    });
    const now = new Date();
    const from = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    this.api.listAttendance({ employee: id, from, to: now.toISOString().slice(0, 10) }).subscribe({
      next: (res) => this.detailAttendance.set(res.results ?? []),
      error: () => this.detailAttendance.set([]),
    });
  }

  close(): void {
    this.detail.set(null);
  }

  startCreate(): void {
    this.editing.set(null);
    this.roleCodes.set(['EMPLOYEE']);
    this.editingJob.set('');
    this.form.reset({ job_title: 'Ouvrier', status: 'ACTIVE' });
    this.formOpen.set(true);
  }

  startEdit(e: Employee): void {
    this.editing.set(e);
    this.roleCodes.set(e.role_codes?.length ? [...e.role_codes] : ['EMPLOYEE']);
    this.form.reset({
      first_name: e.first_name,
      last_name: e.last_name,
      job_title: this.trackJob(e.job_title || ''),
      phone: e.phone || '',
      address: e.address || '',
      hire_date: e.hire_date ? e.hire_date.slice(0, 10) : '',
      status: e.status || 'ACTIVE',
      remuneration_xof: e.remuneration_xof ? String(Math.round(+e.remuneration_xof)) : '',
      observations: e.observations || '',
      documents_note: e.documents_note || '',
    });
    this.detail.set(null);
    this.formOpen.set(true);
  }

  private trackJob(job: string): string {
    this.editingJob.set(job);
    return job;
  }

  toggleRole(code: string, checked: boolean): void {
    if (this.farmRoles().find((r) => r.code === code)?.assignable === false) return;
    const next = new Set(this.roleCodes());
    if (checked) next.add(code);
    else if (next.size > 1) next.delete(code);
    this.roleCodes.set([...next]);
  }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    const payload = {
      ...v,
      hire_date: v.hire_date || null,
      remuneration_xof: v.remuneration_xof || null,
      role_codes: this.roleCodes(),
    };
    const editing = this.editing();
    this.saving.set(true);
    (editing ? this.api.updateEmployee(editing.id, payload) : this.api.createEmployee(payload)).subscribe({
      next: (e) => {
        this.saving.set(false);
        this.formOpen.set(false);
        this.message.set(editing ? 'Fiche mise à jour.' : 'Employé ajouté.');
        this.people.reload();
        if (e?.id) this.open(e.id);
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(err?.error?.detail || 'Enregistrement impossible. Vérifiez les champs.');
      },
    });
  }

  /* ——— Présences ——— */

  loadAttendance(): void {
    this.attendanceSaved.set(false);
    this.api.listEmployees().subscribe({
      next: (res) => {
        this.active.set(res.results.filter((e) => e.status === 'ACTIVE'));
        this.api.listAttendance({ date: this.attendanceDate() }).subscribe({
          next: (rows) => {
            const map: Record<string, AttendanceStatus> = {};
            for (const r of rows.results ?? []) map[r.employee] = r.status as AttendanceStatus;
            this.attendanceSaved.set((rows.results ?? []).length > 0);
            this.attendance.set(map);
          },
          error: () => this.error.set('Chargement des présences impossible.'),
        });
      },
      error: () => this.error.set('Chargement du personnel impossible.'),
    });
  }

  setAttendanceDate(value: string): void {
    if (!value) return;
    this.attendanceDate.set(value);
    this.loadAttendance();
  }

  attendanceOf(id: string): AttendanceStatus {
    return this.attendance()[id] ?? 'PRESENT';
  }

  mark(id: string, status: AttendanceStatus): void {
    this.attendance.update((m) => ({ ...m, [id]: status }));
  }

  saveAttendance(): void {
    const items = this.active().map((e) => ({ employee_id: e.id, status: this.attendanceOf(e.id) }));
    if (!items.length || this.attendanceSaving()) return;
    this.attendanceSaving.set(true);
    this.api.saveAttendanceBulk({ date: this.attendanceDate(), items }).subscribe({
      next: (res) => {
        this.attendanceSaving.set(false);
        this.attendanceSaved.set(true);
        this.message.set(`${res.count} présence${res.count > 1 ? 's' : ''} enregistrée${res.count > 1 ? 's' : ''}.`);
      },
      error: () => {
        this.attendanceSaving.set(false);
        this.error.set('Enregistrement des présences impossible.');
      },
    });
  }

  /* ——— Libellés ——— */

  statusLabel(s: string): string {
    return STATUS[s] ?? s;
  }

  statusTone(s: string): string {
    return s === 'ACTIVE' ? 'ok' : s === 'TERMINATED' ? 'danger' : 'warn';
  }

  attendanceLabel(s: string): string {
    return ATTENDANCE[s] ?? s;
  }

  roles(e: Employee): string[] {
    return e.role_names?.length ? e.role_names : e.role_codes ?? [];
  }

  initials(e: Employee): string {
    return `${(e.first_name || '?').charAt(0)}${(e.last_name || '').charAt(0)}`.toUpperCase();
  }
}
