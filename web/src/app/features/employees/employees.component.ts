import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  AttendanceRecord,
  AttendanceStatus,
  CashAccount,
  Employee,
  FarmMembership,
  FarmRole,
  FarmTask,
  PayrollDisbursement,
} from '../../core/models';
import {
  EmptyStateComponent,
  LoadingStateComponent,
  PageHeaderComponent,
  StatCardComponent,
} from '../../shared';
import { LabelPipe } from '../../shared/label.pipe';

type TabId = 'fiches' | 'presences' | 'paie';

@Component({
  selector: 'app-employees',
  standalone: true,
  imports: [
    LabelPipe,
    NgFor,
    NgIf,
    DatePipe,
    DecimalPipe,
    RouterLink,
    ReactiveFormsModule,
    PageHeaderComponent,
    StatCardComponent,
    LoadingStateComponent,
    EmptyStateComponent,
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

  readonly canManage = computed(() =>
    this.auth.hasPermission('employees.manage')
  );
  readonly canPay = computed(() => this.auth.canApproveFinancial());
  readonly canViewTeam = computed(() =>
    this.auth.hasPermission('users.manage')
  );

  readonly tab = signal<TabId>('fiches');
  readonly employees = signal<Employee[]>([]);
  readonly members = signal<FarmMembership[]>([]);
  readonly statusFilter = signal('');
  readonly query = signal('');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  readonly editingId = signal<string | null>(null);
  readonly selectedId = signal<string | null>(null);
  readonly formOpen = signal(false);
  readonly farmRoles = signal<FarmRole[]>([]);
  readonly selectedRoleCodes = signal<string[]>(['EMPLOYEE']);
  readonly detailTasks = signal<FarmTask[]>([]);
  readonly detailLoading = signal(false);
  readonly detailAttendance = signal<AttendanceRecord[]>([]);

  readonly attendanceDate = signal(new Date().toISOString().slice(0, 10));
  readonly attendanceMap = signal<Record<string, AttendanceStatus>>({});
  readonly attendanceSaving = signal(false);

  readonly payroll = signal<PayrollDisbursement[]>([]);
  readonly cashAccounts = signal<CashAccount[]>([]);
  readonly payrollFormOpen = signal<'ADVANCE' | 'SALARY' | null>(null);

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

  readonly advanceForm = this.fb.nonNullable.group({
    employee_id: ['', Validators.required],
    cash_account_id: ['', Validators.required],
    amount_xof: ['', Validators.required],
    notes: [''],
  });

  readonly salaryForm = this.fb.nonNullable.group({
    employee_id: ['', Validators.required],
    cash_account_id: ['', Validators.required],
    amount_xof: [''],
    period_start: ['', Validators.required],
    period_end: ['', Validators.required],
    notes: [''],
  });

  readonly activeCount = computed(
    () => this.employees().filter((e) => e.status === 'ACTIVE').length
  );

  readonly activeEmployees = computed(() =>
    this.employees().filter((e) => e.status === 'ACTIVE')
  );

  readonly filtered = computed(() => {
    let list = this.employees();
    const status = this.statusFilter();
    if (status) list = list.filter((e) => e.status === status);
    const q = this.query().trim().toLowerCase();
    if (q) {
      list = list.filter((e) => {
        const roles = (e.role_names || e.role_codes || []).join(' ');
        const hay =
          `${e.full_name} ${e.first_name} ${e.last_name} ${e.job_title} ${e.phone} ${roles}`.toLowerCase();
        return hay.includes(q);
      });
    }
    return list;
  });

  readonly selected = computed(() => {
    const id = this.selectedId();
    if (!id) return null;
    return this.employees().find((e) => e.id === id) || null;
  });

  readonly selectedAccount = computed(() => {
    const emp = this.selected();
    if (!emp?.user) return null;
    return this.members().find((m) => m.user_id === emp.user) || null;
  });

  readonly salaryPreviewAdvances = computed(() => {
    const id = this.salaryForm.controls.employee_id.value;
    if (!id) return '0';
    const emp = this.employees().find((e) => e.id === id);
    return emp?.open_advances_xof || '0';
  });

  ngOnInit(): void {
    const tabParam = this.route.snapshot.queryParamMap.get('tab');
    if (tabParam === 'presences' || tabParam === 'paie' || tabParam === 'fiches') {
      this.tab.set(tabParam);
    }
    this.reload(() => {
      const id = this.route.snapshot.queryParamMap.get('id');
      if (id) this.openDetail(id);
      if (this.tab() === 'presences') this.loadAttendance();
      if (this.tab() === 'paie') this.loadPayroll();
    });
  }

  setTab(t: TabId): void {
    this.tab.set(t);
    this.message.set('');
    this.error.set('');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { tab: t === 'fiches' ? null : t },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
    if (t === 'presences') this.loadAttendance();
    if (t === 'paie') this.loadPayroll();
  }

  reload(after?: () => void): void {
    this.loading.set(true);
    forkJoin({
      employees: this.api
        .listEmployees()
        .pipe(catchError(() => of({ results: [] as Employee[] }))),
      members: this.canViewTeam()
        ? this.api
            .listFarmMembers()
            .pipe(catchError(() => of([] as FarmMembership[])))
        : of([] as FarmMembership[]),
      accounts: this.api
        .listCashAccounts()
        .pipe(catchError(() => of({ results: [] as CashAccount[] }))),
      roles: this.api
        .listFarmRoles()
        .pipe(catchError(() => of([] as FarmRole[]))),
    }).subscribe({
      next: (res) => {
        this.employees.set(res.employees.results || []);
        this.members.set(res.members);
        this.cashAccounts.set(res.accounts.results || []);
        this.farmRoles.set(res.roles || []);
        this.loading.set(false);
        this.error.set('');
        after?.();
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Chargement du personnel impossible.');
      },
    });
  }

  setFilter(status: string): void {
    this.statusFilter.set(status);
  }

  openDetail(id: string): void {
    this.selectedId.set(id);
    this.detailLoading.set(true);
    this.detailTasks.set([]);
    this.detailAttendance.set([]);
    this.api.getEmployee(id).subscribe({
      next: (emp) => {
        this.employees.update((list) => {
          const i = list.findIndex((e) => e.id === emp.id);
          if (i >= 0) {
            const next = [...list];
            next[i] = emp;
            return next;
          }
          return [...list, emp];
        });
        this.detailLoading.set(false);
      },
      error: () => {
        this.detailLoading.set(false);
        this.error.set('Impossible de charger la fiche.');
      },
    });
    this.api.listTasks('', id).subscribe({
      next: (res) => this.detailTasks.set((res.results || []).slice(0, 8)),
      error: () => this.detailTasks.set([]),
    });
    const to = new Date().toISOString().slice(0, 10);
    const fromDate = new Date();
    fromDate.setDate(fromDate.getDate() - 14);
    const from = fromDate.toISOString().slice(0, 10);
    this.api.listAttendance({ employee: id, from, to }).subscribe({
      next: (res) => this.detailAttendance.set((res.results || []).slice(0, 10)),
      error: () => this.detailAttendance.set([]),
    });
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { id },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  closeDetail(): void {
    this.selectedId.set(null);
    this.detailTasks.set([]);
    this.detailAttendance.set([]);
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { id: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  startCreate(): void {
    this.cancelEdit();
    this.formOpen.set(true);
    this.closeDetail();
    this.setTab('fiches');
  }

  startEdit(emp: Employee): void {
    this.editingId.set(emp.id);
    this.formOpen.set(true);
    this.selectedRoleCodes.set(
      emp.role_codes?.length ? [...emp.role_codes] : ['EMPLOYEE']
    );
    this.form.patchValue({
      first_name: emp.first_name,
      last_name: emp.last_name,
      job_title: emp.job_title || '',
      phone: emp.phone || '',
      address: emp.address || '',
      hire_date: emp.hire_date ? emp.hire_date.slice(0, 10) : '',
      status: emp.status || 'ACTIVE',
      remuneration_xof: emp.remuneration_xof || '',
      observations: emp.observations || '',
      documents_note: emp.documents_note || '',
    });
  }

  cancelEdit(): void {
    this.editingId.set(null);
    this.formOpen.set(false);
    this.selectedRoleCodes.set(['EMPLOYEE']);
    this.form.reset({
      first_name: '',
      last_name: '',
      job_title: 'Ouvrier',
      phone: '',
      address: '',
      hire_date: '',
      status: 'ACTIVE',
      remuneration_xof: '',
      observations: '',
      documents_note: '',
    });
  }

  roleHas(code: string): boolean {
    return this.selectedRoleCodes().includes(code);
  }

  toggleRole(code: string, checked: boolean): void {
    const cur = new Set(this.selectedRoleCodes());
    if (checked) cur.add(code);
    else cur.delete(code);
    if (!cur.size) {
      this.error.set('Sélectionnez au moins un rôle.');
      return;
    }
    this.error.set('');
    this.selectedRoleCodes.set([...cur]);
  }

  roleLabels(emp: Employee): string[] {
    if (emp.role_names?.length) return emp.role_names;
    if (emp.role_codes?.length) return emp.role_codes;
    return [];
  }

  save(): void {
    if (this.form.invalid) return;
    const role_codes = this.selectedRoleCodes();
    if (!role_codes.length) {
      this.error.set('Sélectionnez au moins un rôle.');
      return;
    }
    const v = this.form.getRawValue();
    const payload: Record<string, unknown> = {
      first_name: v.first_name,
      last_name: v.last_name,
      job_title: v.job_title,
      phone: v.phone,
      address: v.address,
      hire_date: v.hire_date || null,
      status: v.status,
      remuneration_xof: v.remuneration_xof || null,
      observations: v.observations,
      documents_note: v.documents_note,
      role_codes,
    };
    const id = this.editingId();
    const req = id
      ? this.api.updateEmployee(id, payload)
      : this.api.createEmployee(payload);

    req.subscribe({
      next: (emp) => {
        this.message.set(id ? 'Employé mis à jour.' : 'Employé enregistré.');
        this.error.set('');
        this.cancelEdit();
        this.reload(() => {
          if (emp?.id) this.openDetail(emp.id);
        });
      },
      error: () =>
        this.error.set(
          id ? 'Mise à jour impossible.' : 'Création employé impossible.'
        ),
    });
  }

  statusLabel(s: string): string {
    const map: Record<string, string> = {
      ACTIVE: 'Actif',
      ON_LEAVE: 'En congé',
      SUSPENDED: 'Suspendu',
      TERMINATED: 'Départ',
    };
    return map[s] || s;
  }

  statusTone(s: string): string {
    if (s === 'ACTIVE') return '';
    if (s === 'ON_LEAVE') return 'info';
    if (s === 'SUSPENDED') return 'warn';
    if (s === 'TERMINATED') return 'danger';
    return '';
  }

  displayName(e: Employee): string {
    return e.full_name || `${e.last_name} ${e.first_name}`.trim();
  }

  initials(e: Employee): string {
    const a = (e.first_name || '?').charAt(0);
    const b = (e.last_name || '').charAt(0);
    return (a + b).toUpperCase();
  }

  /* ——— Présences ——— */

  loadAttendance(): void {
    const d = this.attendanceDate();
    this.api.listAttendance({ date: d }).subscribe({
      next: (res) => {
        const map: Record<string, AttendanceStatus> = {};
        for (const emp of this.activeEmployees()) {
          map[emp.id] = 'PRESENT';
        }
        for (const row of res.results || []) {
          map[row.employee] = row.status as AttendanceStatus;
        }
        this.attendanceMap.set(map);
      },
      error: () => this.error.set('Chargement des présences impossible.'),
    });
  }

  onAttendanceDateChange(value: string): void {
    this.attendanceDate.set(value);
    this.loadAttendance();
  }

  setAttendanceStatus(employeeId: string, status: AttendanceStatus): void {
    this.attendanceMap.update((m) => ({ ...m, [employeeId]: status }));
  }

  attendanceStatus(employeeId: string): AttendanceStatus {
    return this.attendanceMap()[employeeId] || 'PRESENT';
  }

  attendanceLabel(s: string): string {
    const map: Record<string, string> = {
      PRESENT: 'Présent',
      ABSENT: 'Absent',
      HALF: 'Demi-journée',
      LEAVE: 'Congé',
    };
    return map[s] || s;
  }

  saveAttendanceDay(): void {
    if (!this.canManage()) return;
    const items = this.activeEmployees().map((e) => ({
      employee_id: e.id,
      status: this.attendanceStatus(e.id),
    }));
    if (!items.length) {
      this.error.set('Aucun employé actif à pointer.');
      return;
    }
    this.attendanceSaving.set(true);
    this.api
      .saveAttendanceBulk({ date: this.attendanceDate(), items })
      .subscribe({
        next: (res) => {
          this.attendanceSaving.set(false);
          this.message.set(`${res.count} présence(s) enregistrée(s).`);
          this.error.set('');
          this.loadAttendance();
        },
        error: () => {
          this.attendanceSaving.set(false);
          this.error.set('Enregistrement des présences impossible.');
        },
      });
  }

  markAllPresent(): void {
    const map: Record<string, AttendanceStatus> = {};
    for (const e of this.activeEmployees()) map[e.id] = 'PRESENT';
    this.attendanceMap.set(map);
  }

  /* ——— Paie ——— */

  loadPayroll(): void {
    this.api.listPayroll().subscribe({
      next: (res) => this.payroll.set(res.results || []),
      error: () => this.error.set('Chargement de la paie impossible.'),
    });
  }

  openPayrollForm(kind: 'ADVANCE' | 'SALARY'): void {
    this.payrollFormOpen.set(kind);
    const accounts = this.cashAccounts();
    const firstAccount = accounts[0]?.id || '';
    const firstEmp = this.activeEmployees()[0]?.id || '';
    if (kind === 'ADVANCE') {
      this.advanceForm.reset({
        employee_id: firstEmp,
        cash_account_id: firstAccount,
        amount_xof: '',
        notes: '',
      });
    } else {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1)
        .toISOString()
        .slice(0, 10);
      const end = now.toISOString().slice(0, 10);
      const emp = this.activeEmployees()[0];
      this.salaryForm.reset({
        employee_id: emp?.id || '',
        cash_account_id: firstAccount,
        amount_xof: emp?.remuneration_xof || '',
        period_start: start,
        period_end: end,
        notes: '',
      });
    }
  }

  cancelPayrollForm(): void {
    this.payrollFormOpen.set(null);
  }

  onSalaryEmployeeChange(): void {
    const id = this.salaryForm.controls.employee_id.value;
    const emp = this.employees().find((e) => e.id === id);
    if (emp?.remuneration_xof) {
      this.salaryForm.patchValue({ amount_xof: emp.remuneration_xof });
    }
  }

  submitAdvance(): void {
    if (!this.canPay() || this.advanceForm.invalid) return;
    const v = this.advanceForm.getRawValue();
    this.api
      .createPayroll({
        kind: 'ADVANCE',
        employee_id: v.employee_id,
        cash_account_id: v.cash_account_id,
        amount_xof: v.amount_xof,
        notes: v.notes,
      })
      .subscribe({
        next: () => {
          this.message.set('Avance enregistrée (décaissement caisse).');
          this.error.set('');
          this.cancelPayrollForm();
          this.loadPayroll();
          this.reload();
        },
        error: (err) => {
          const detail =
            err?.error?.detail || 'Décaissement avance impossible.';
          this.error.set(detail);
        },
      });
  }

  submitSalary(): void {
    if (!this.canPay() || this.salaryForm.invalid) return;
    const v = this.salaryForm.getRawValue();
    this.api
      .createPayroll({
        kind: 'SALARY',
        employee_id: v.employee_id,
        cash_account_id: v.cash_account_id,
        amount_xof: v.amount_xof || null,
        period_start: v.period_start,
        period_end: v.period_end,
        notes: v.notes,
      })
      .subscribe({
        next: (row) => {
          this.message.set(
            `Salaire payé : ${row.net_xof} FCFA net (avances déduites : ${row.advances_deducted_xof}).`
          );
          this.error.set('');
          this.cancelPayrollForm();
          this.loadPayroll();
          this.reload();
        },
        error: (err) => {
          const detail =
            err?.error?.detail || 'Décaissement salaire impossible.';
          this.error.set(detail);
        },
      });
  }

  payrollKindLabel(k: string): string {
    return k === 'ADVANCE' ? 'Avance' : k === 'SALARY' ? 'Salaire' : k;
  }
}
