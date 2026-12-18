import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { Employee, FarmTask } from '../../core/models';
import { ToastService } from '../../core/toast.service';
import {
  DrawerComponent,
  IconComponent,
  LabelPipe,
  ListToolsComponent,
  PagerComponent,
  TonePipe,
} from '../../shared';

const PRIORITIES: Record<string, string> = {
  LOW: 'Basse',
  MEDIUM: 'Moyenne',
  HIGH: 'Haute',
  URGENT: 'Urgente',
};

/** Lundi de la semaine, à minuit heure locale. */
function monday(from: Date): Date {
  return new Date(from.getFullYear(), from.getMonth(), from.getDate() - ((from.getDay() + 6) % 7));
}

@Component({
  selector: 'app-tasks',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    DrawerComponent,
    IconComponent,
    LabelPipe,
    TonePipe,
    ListToolsComponent,
    PagerComponent,
  ],
  templateUrl: './tasks.component.html',
  styleUrl: './tasks.component.scss',
})
export class TasksComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastService);

  readonly canManage = computed(() => this.auth.hasAnyPermission('tasks.manage', 'team.manage'));
  readonly canSeeEmployees = computed(() =>
    this.auth.hasAnyPermission('employees.view', 'employees.manage')
  );
  /** Employé : ses tâches et celles à prendre. */
  readonly selfOnly = computed(() => !this.canManage() && this.auth.hasPermission('tasks.self'));

  readonly tasks = new ListStore<FarmTask>((q) =>
    this.api.list('tasks', this.selfOnly() ? { ...q, mine: 1 } : q)
  );
  readonly employees = signal<Employee[]>([]);
  readonly view = signal<'list' | 'week'>('list');
  readonly adding = signal(false);
  readonly busy = signal('');

  readonly statuses = [
    { code: '', label: 'Toutes' },
    { code: 'TODO', label: 'À faire' },
    { code: 'IN_PROGRESS', label: 'En cours' },
    { code: 'OVERDUE', label: 'En retard' },
    { code: 'COMPLETED', label: 'Terminées' },
  ];
  readonly columns: CsvColumn<FarmTask>[] = [
    { title: 'Tâche', value: (t) => t.title },
    { title: 'Consignes', value: (t) => t.description },
    { title: 'Assignée à', value: (t) => t.assigned_employee_name },
    { title: 'Priorité', value: (t) => this.priorityLabel(t.priority) },
    { title: 'Échéance', value: (t) => t.due_at && new Date(t.due_at).toLocaleString('fr-FR') },
    {
      title: 'Statut',
      value: (t) => this.statuses.find((s) => s.code === t.status)?.label || 'Annulée',
    },
  ];

  readonly weekStart = signal(monday(new Date()));
  readonly weekTasks = signal<FarmTask[]>([]);
  readonly weekLoading = signal(false);
  readonly days = computed(() => {
    const s = this.weekStart();
    return Array.from(
      { length: 7 },
      (_, i) => new Date(s.getFullYear(), s.getMonth(), s.getDate() + i)
    );
  });
  readonly todayKey = new Date().toDateString();
  /** Une ligne par personne active, précédée des tâches sans personne. */
  readonly planning = computed(() => {
    const row = (id: string | null, name: string) => {
      const list = this.weekTasks().filter((t) => t.assigned_employee === id);
      return {
        name,
        total: list.length,
        days: this.days().map((d) =>
          list.filter((t) => new Date(t.due_at!).toDateString() === d.toDateString())
        ),
      };
    };
    const people = new Map<string, string>();
    for (const e of this.employees()) {
      if (e.status === 'ACTIVE') people.set(e.id, e.full_name || e.last_name);
    }
    for (const t of this.weekTasks()) {
      if (t.assigned_employee && !people.has(t.assigned_employee)) {
        people.set(t.assigned_employee, t.assigned_employee_name || 'Ancien employé');
      }
    }
    const rows = [...people].map(([id, name]) => row(id, name));
    const free = row(null, 'À attribuer');
    return free.total ? [free, ...rows] : rows;
  });

  readonly form = this.fb.nonNullable.group({
    title: ['', Validators.required],
    description: [''],
    priority: ['MEDIUM'],
    due_at: [''],
    assigned_employee: [''],
  });

  ngOnInit(): void {
    const status = this.route.snapshot.queryParamMap.get('status');
    if (status) this.tasks.setFilter('status', status);
    else this.tasks.reload();
    if (this.canManage()) {
      this.api.listEmployees().subscribe({
        next: (res) => this.employees.set(res.results),
        error: () => this.toast.error('La liste des employés n’a pas pu être chargée.'),
      });
    }
  }

  show(view: 'list' | 'week'): void {
    this.view.set(view);
    if (view === 'week') this.loadWeek();
  }

  moveWeek(delta: number): void {
    const s = this.weekStart();
    this.weekStart.set(
      delta ? new Date(s.getFullYear(), s.getMonth(), s.getDate() + delta * 7) : monday(new Date())
    );
    this.loadWeek();
  }

  create(): void {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.busy.set('create');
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
          this.form.reset();
          this.adding.set(false);
          this.saved('Tâche créée.');
        },
        error: (e) => {
          this.busy.set('');
          this.toast.error(
            e?.error?.assigned_employee?.[0] || e?.error?.detail || 'Création de la tâche impossible.'
          );
        },
      });
  }

  setStatus(task: FarmTask, status: 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED'): void {
    if (status === 'CANCELLED' && !confirm(`Annuler la tâche « ${task.title} » ?`)) return;
    const done = {
      IN_PROGRESS: 'Tâche commencée',
      COMPLETED: 'Tâche terminée',
      CANCELLED: 'Tâche annulée',
    };
    this.busy.set(task.id);
    this.api.updateTaskStatus(task.id, status).subscribe({
      next: () => this.saved(`${done[status]} : ${task.title}`),
      error: (e) => {
        this.busy.set('');
        this.toast.error(e?.error?.detail || 'Changement de statut refusé.');
      },
    });
  }

  priorityLabel(p: string): string {
    return PRIORITIES[p] || p;
  }

  private loadWeek(): void {
    const start = this.weekStart();
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
    this.weekLoading.set(true);
    this.api
      .list<FarmTask>('tasks', {
        page_size: 500,
        due_at__gte: start.toISOString(),
        due_at__lt: end.toISOString(),
      })
      .subscribe({
        next: (res) => {
          if (start !== this.weekStart()) return;
          this.weekTasks.set(res.results.filter((t) => t.status !== 'CANCELLED'));
          this.weekLoading.set(false);
        },
        error: () => {
          this.weekLoading.set(false);
          this.toast.error('Le planning n’a pas pu être chargé.');
        },
      });
  }

  private saved(text: string): void {
    this.busy.set('');
    this.toast.ok(text);
    this.tasks.reload();
    if (this.view() === 'week') this.loadWeek();
  }
}
