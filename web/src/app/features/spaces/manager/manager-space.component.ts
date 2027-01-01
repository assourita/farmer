import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import {
  DailyReport,
  Mission,
  OperationsApiService,
  SpendingRequest,
} from '../../../core/operations-api.service';
import { toastSignals } from '../../../core/toast.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  EggTodaySummary,
  Employee,
  FarmTask,
  Invoice,
  MilkKpi,
  Payment,
  PurchaseOrder,
  PurchaseRequest,
} from '../../../core/models';
import {
  IconComponent,
  KpiComponent,
  LoadingStateComponent, DrawerComponent,
  WeekBarsComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';

type ReportBundle = {
  livestock: {
    total_animals: number;
    poultry_count: number;
    by_species: Array<{ species__name: string; count: number }>;
  };
  inventory: {
    low_stock_count: number;
    estimated_stock_value_xof: string;
    low_stock: Array<{
      code: string;
      name: string;
      quantity_on_hand: string;
      alert_threshold: string;
      unit: string;
    }>;
  };
  commercial: {
    purchase_requests_pending: number;
    customer_receivable_xof: string;
    supplier_payable_xof: string;
    sales_total_xof: string;
  };
  finance: {
    treasury_total_xof: string;
    payments_in_xof: string;
    payments_out_xof: string;
    overdue_tasks: number;
  };
};

import { GettingStartedComponent } from '../../../shared/getting-started.component';
@Component({
  selector: 'app-manager-space',
  standalone: true,
  imports: [GettingStartedComponent, 
    LabelPipe,
    NgIf,
    NgFor,
    RouterLink,
    DecimalPipe,
    DatePipe,
    ReactiveFormsModule,
    LoadingStateComponent,
    DrawerComponent,
    IconComponent,
    KpiComponent,
    WeekBarsComponent,
  ],
  templateUrl: './manager-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './manager-space.component.scss'],
})
export class ManagerSpaceComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  private readonly ops = inject(OperationsApiService);
  readonly auth = inject(AuthService);

  /** Rapports du groupe WhatsApp encore à vérifier. */
  readonly reports = signal<DailyReport[]>([]);
  /** Livraisons non clôturées, celles à vérifier en premier. */
  readonly missions = signal<Mission[]>([]);
  /** Dépenses qui attendent l’accord du propriétaire. */
  readonly spending = signal<SpendingRequest[]>([]);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly report = signal<ReportBundle | null>(null);
  readonly pendingApprovals = signal<PurchaseRequest[]>([]);
  readonly approvedForOrder = signal<PurchaseRequest[]>([]);
  readonly invoicesToAuthorize = signal<Invoice[]>([]);
  readonly pendingReceipts = signal<PurchaseOrder[]>([]);
  readonly overdueTasks = signal<FarmTask[]>([]);
  readonly todoTasks = signal<FarmTask[]>([]);
  readonly reminderCount = signal(0);
  readonly employees = signal<Employee[]>([]);
  readonly lowStockItems = signal<
    Array<{ code: string; name: string; quantity_on_hand: string; unit: string }>
  >([]);
  readonly opsOpen = signal(false);
  readonly eggs = signal<EggTodaySummary | null>(null);
  /** Lait trait aujourd’hui. */
  readonly milk = signal<MilkKpi | null>(null);
  readonly payments = signal<Payment[]>([]);
  readonly pendingTotal = computed(() =>
    this.pendingApprovals().reduce((t, r) => t + Number(r.total_estimated_xof || 0), 0) +
    this.spending().reduce((t, s) => t + Number(s.amount_xof || 0), 0)
  );
  readonly firstName = computed(
    () => this.auth.user()?.first_name || this.auth.user()?.username || ''
  );
  readonly todayLabel = new Date().toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  readonly updatedAt = signal('');
  readonly canApprove = computed(() => this.auth.canApproveFinancial());
  readonly actionBusy = signal<string | null>(null);
  readonly actionMsg = signal('');
  readonly actionError = signal('');
  readonly addingTask = signal(false);
  private readonly toasts = toastSignals(this.actionMsg, this.actionError);
  private readonly loadToasts = toastSignals(this.actionMsg, this.error);
  /** Trésorerie restante si les demandes en attente sont approuvées puis payées. */
  readonly cashAfter = computed(
    () => Number(this.report()?.finance.treasury_total_xof || 0) - this.pendingTotal()
  );

  readonly taskForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    assigned_employee: [''],
    priority: ['MEDIUM'],
    due_at: [''],
    description: [''],
  });

  ngOnInit(): void {
    if (!this.auth.activeFarmId()) {
      this.loading.set(false);
      this.error.set('Aucune ferme active.');
      return;
    }
    this.reload();
  }

  private loadOperations(): void {
    this.ops
      .reports({ status: 'TO_CHECK' })
      .pipe(catchError(() => of({ results: [] as DailyReport[] })))
      .subscribe((res) => this.reports.set(res.results));
    this.ops
      .missions({ status__in: 'ASSIGNED,PICKED_UP,DELIVERED' })
      .pipe(catchError(() => of({ results: [] as Mission[] })))
      .subscribe((res) =>
        this.missions.set(
          [...res.results].sort(
            (a, b) => Number(b.status === 'DELIVERED') - Number(a.status === 'DELIVERED')
          )
        )
      );
    this.ops
      .spending({ status: 'PENDING' })
      .pipe(catchError(() => of({ results: [] as SpendingRequest[] })))
      .subscribe((res) => this.spending.set(res.results));
  }

  reload(): void {
    this.loadOperations();
    this.loading.set(!this.report());
    forkJoin({
      report: this.api.reportsDashboard().pipe(catchError(() => of(null))),
      requests: this.api
        .listPurchaseRequests()
        .pipe(catchError(() => of({ results: [] as PurchaseRequest[] }))),
      orders: this.api
        .listPurchaseOrders()
        .pipe(catchError(() => of({ results: [] as PurchaseOrder[] }))),
      invoices: this.api
        .listInvoices()
        .pipe(catchError(() => of({ results: [] as Invoice[] }))),
      overdue: this.api
        .listTasks('OVERDUE')
        .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
      todo: this.api
        .listTasks('TODO')
        .pipe(catchError(() => of({ results: [] as FarmTask[] }))),
      reminders: this.api
        .listHealthReminders()
        .pipe(catchError(() => of({ count: 0, results: [] }))),
      employees: this.api
        .listEmployees()
        .pipe(catchError(() => of({ results: [] as Employee[] }))),
      eggs: this.api.eggTodaySummary().pipe(catchError(() => of(null))),
      milk: this.api
        .milkKpi({ from: isoToday(), to: isoToday() })
        .pipe(catchError(() => of(null))),
      payments: this.api
        .listPayments()
        .pipe(catchError(() => of({ results: [] as Payment[] }))),
    }).subscribe({
      next: (res) => {
        if (!res.report) {
          this.error.set('Impossible de charger l’espace gérant.');
          this.loading.set(false);
          return;
        }
        const report = res.report as ReportBundle;
        this.report.set(report);
        this.lowStockItems.set((report.inventory.low_stock || []).slice(0, 5));
        this.employees.set(
          (res.employees.results || []).filter((e) => e.status === 'ACTIVE')
        );
        const reqs = res.requests.results || [];
        this.pendingApprovals.set(
          reqs.filter((r) => r.status === 'PENDING_APPROVAL')
        );
        this.approvedForOrder.set(
          reqs.filter((r) => r.status === 'APPROVED').slice(0, 5)
        );
        this.pendingReceipts.set(
          (res.orders.results || [])
            .filter((o) =>
              ['CONFIRMED', 'PARTIALLY_RECEIVED'].includes(o.status)
            )
            .slice(0, 5)
        );
        this.invoicesToAuthorize.set(
          (res.invoices.results || [])
            .filter(
              (i) =>
                i.invoice_type === 'SUPPLIER' &&
                !i.payment_authorized_at &&
                Number(i.balance_due_xof || 0) > 0 &&
                !['CANCELLED', 'PAID'].includes(i.status)
            )
            .slice(0, 5)
        );
        this.overdueTasks.set((res.overdue.results || []).slice(0, 6));
        this.todoTasks.set((res.todo.results || []).slice(0, 6));
        this.reminderCount.set(
          res.reminders.count ?? res.reminders.results?.length ?? 0
        );
        this.eggs.set(res.eggs as EggTodaySummary | null);
        this.milk.set(res.milk);
        this.payments.set(res.payments.results || []);
        this.updatedAt.set(new Date().toLocaleString('fr-FR'));
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger l’espace gérant.');
        this.loading.set(false);
      },
    });
  }

  approve(req: PurchaseRequest): void {
    if (!this.canApprove()) return;
    this.actionBusy.set(req.id);
    this.api.approvePurchaseRequest(req.id).subscribe({
      next: () => {
        this.actionMsg.set(`Demande ${req.number} approuvée.`);
        this.actionBusy.set(null);
        this.reload();
      },
      error: (err) => {
        this.actionError.set(err?.error?.detail || 'Approbation impossible.');
        this.actionBusy.set(null);
      },
    });
  }

  reject(req: PurchaseRequest): void {
    if (!this.canApprove()) return;
    this.actionBusy.set(req.id);
    this.api.rejectPurchaseRequest(req.id, 'Rejeté depuis l’espace gérant').subscribe({
      next: () => {
        this.actionMsg.set(`Demande ${req.number} rejetée.`);
        this.actionBusy.set(null);
        this.reload();
      },
      error: (err) => {
        this.actionError.set(err?.error?.detail || 'Rejet impossible.');
        this.actionBusy.set(null);
      },
    });
  }

  createOrder(req: PurchaseRequest): void {
    this.actionBusy.set(req.id);
    this.api.createOrderFromRequest(req.id).subscribe({
      next: (order) => {
        this.actionMsg.set(`Commande ${order.number} créée.`);
        this.actionBusy.set(null);
        this.reload();
      },
      error: (err) => {
        this.actionError.set(err?.error?.detail || 'Création commande impossible.');
        this.actionBusy.set(null);
      },
    });
  }

  authorizeInvoice(inv: Invoice): void {
    if (!this.canApprove()) return;
    this.actionBusy.set(inv.id);
    this.api.authorizeInvoicePayment(inv.id).subscribe({
      next: () => {
        this.actionMsg.set(`Paiement autorisé pour ${inv.number}.`);
        this.actionBusy.set(null);
        this.reload();
      },
      error: (err) => {
        this.actionError.set(err?.error?.detail || 'Autorisation impossible.');
        this.actionBusy.set(null);
      },
    });
  }

  completeTask(task: FarmTask): void {
    this.actionBusy.set(task.id);
    this.api.updateTaskStatus(task.id, 'COMPLETED').subscribe({
      next: () => {
        this.actionMsg.set(`Tâche terminée : ${task.title}`);
        this.actionBusy.set(null);
        this.reload();
      },
      error: () => {
        this.actionError.set('Mise à jour tâche impossible.');
        this.actionBusy.set(null);
      },
    });
  }

  createTask(): void {
    if (this.taskForm.invalid) return;
    const v = this.taskForm.getRawValue();
    this.actionBusy.set('task');
    this.api
      .createTask({
        title: v.title,
        description: v.description,
        priority: v.priority,
        due_at: v.due_at ? new Date(v.due_at).toISOString() : null,
        assigned_employee: v.assigned_employee || null,
        status: 'TODO',
      })
      .subscribe({
        next: () => {
          this.actionMsg.set('Tâche créée.');
          this.actionBusy.set(null);
          this.addingTask.set(false);
          this.taskForm.reset();
          this.reload();
        },
        error: (err) => {
          this.actionBusy.set(null);
          this.actionError.set(err?.error?.detail || 'Création de la tâche impossible.');
        },
      });
  }

  priorityLabel(p: string): string {
    const map: Record<string, string> = {
      HIGH: 'Haute',
      MEDIUM: 'Moyenne',
      LOW: 'Basse',
      URGENT: 'Urgente',
    };
    return map[p] || p || 'Moyenne';
  }
}

function isoToday(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
