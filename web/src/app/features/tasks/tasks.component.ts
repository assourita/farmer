import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { Employee, FarmTask } from '../../core/models';

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [NgFor, NgIf, DatePipe, ReactiveFormsModule, RouterLink],
  templateUrl: './tasks.component.html',
  styleUrl: './tasks.component.scss',
})
export class TasksComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly canManage = computed(() =>
    this.auth.hasAnyPermission('tasks.manage', 'team.manage')
  );
  readonly canManageEmployees = computed(() =>
    this.auth.hasPermission('employees.manage')
  );
  /** Employé : uniquement ses tâches (tasks.self sans manage). */
  readonly selfOnly = computed(
    () =>
      this.auth.hasPermission('tasks.self') &&
      !this.auth.hasAnyPermission('tasks.manage', 'team.manage')
  );

  readonly tasks = signal<FarmTask[]>([]);
  readonly employees = signal<Employee[]>([]);
  readonly myEmployeeId = signal<string | null>(null);
  readonly statusFilter = signal('');
  readonly error = signal('');
  readonly message = signal('');

  readonly form = this.fb.nonNullable.group({
    title: ['', Validators.required],
    description: [''],
    priority: ['MEDIUM'],
    due_at: [''],
    assigned_employee: [''],
  });

  readonly employeeForm = this.fb.nonNullable.group({
    first_name: ['', Validators.required],
    last_name: ['', Validators.required],
    job_title: ['Ouvrier'],
    phone: [''],
  });

  ngOnInit(): void {
    this.api.listEmployees().subscribe({
      next: (res) => {
        this.employees.set(res.results);
        const uid = this.auth.user()?.id;
        const me = (res.results || []).find((e) => e.user === uid) || null;
        this.myEmployeeId.set(me?.id ?? null);
        this.reload();
      },
      error: () => this.reload(),
    });
  }

  reload(): void {
    const assigned = this.selfOnly() ? this.myEmployeeId() || '' : '';
    this.api.listTasks(this.statusFilter(), assigned).subscribe({
      next: (res) => {
        let list = res.results || [];
        if (this.selfOnly() && this.myEmployeeId()) {
          list = list.filter((t) => t.assigned_employee === this.myEmployeeId());
        }
        this.tasks.set(list);
      },
      error: () => this.error.set('Chargement tâches impossible.'),
    });
  }

  setFilter(status: string): void {
    this.statusFilter.set(status);
    this.reload();
  }

  create(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.api
      .createTask({
        title: v.title,
        description: v.description,
        priority: v.priority,
        due_at: v.due_at ? new Date(v.due_at).toISOString() : null,
        assigned_employee: v.assigned_employee || null,
      })
      .subscribe({
        next: () => {
          this.message.set('Tâche créée.');
          this.form.patchValue({ title: '', description: '', due_at: '' });
          this.reload();
        },
        error: () => this.error.set('Création tâche impossible.'),
      });
  }

  createEmployee(): void {
    if (this.employeeForm.invalid) return;
    this.api.createEmployee(this.employeeForm.getRawValue()).subscribe({
      next: (emp) => {
        this.employees.update((list) => [...list, emp]);
        this.message.set(`Employé ${emp.full_name} ajouté.`);
        this.employeeForm.patchValue({ first_name: '', last_name: '', phone: '' });
      },
      error: () => this.error.set('Création employé impossible.'),
    });
  }

  setStatus(task: FarmTask, status: string): void {
    this.api.updateTaskStatus(task.id, status).subscribe({
      next: () => {
        this.message.set(`Tâche « ${task.title} » → ${status}.`);
        this.reload();
      },
      error: (e) => this.error.set(e?.error?.detail || 'Changement de statut refusé.'),
    });
  }

  priorityLabel(p: string): string {
    const map: Record<string, string> = {
      LOW: 'Basse',
      MEDIUM: 'Moyenne',
      HIGH: 'Haute',
      URGENT: 'Urgente',
    };
    return map[p] || p;
  }

  statusLabel(s: string): string {
    const map: Record<string, string> = {
      TODO: 'À faire',
      IN_PROGRESS: 'En cours',
      COMPLETED: 'Terminée',
      CANCELLED: 'Annulée',
      OVERDUE: 'En retard',
    };
    return map[s] || s;
  }
}
