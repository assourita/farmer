import {
  AfterViewInit,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  computed,
  inject,
  signal,
} from '@angular/core';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { Chart, ArcElement, Tooltip, Legend, DoughnutController } from 'chart.js';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../../core/auth.service';
import { FarmApiService } from '../../../core/farm-api.service';
import {
  Employee,
  FarmTask,
  Invoice,
  PurchaseOrder,
  PurchaseRequest,
} from '../../../core/models';
import {
  EmptyStateComponent,
  IconComponent,
  LoadingStateComponent,
  PageHeaderComponent,
  StatCardComponent,
} from '../../../shared';
import { LabelPipe } from '../../../shared/label.pipe';

Chart.register(ArcElement, Tooltip, Legend, DoughnutController);

type ReportBundle = {
  livestock: {
    total_animals: number;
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

@Component({
  selector: 'app-manager-space',
  standalone: true,
  imports: [
    LabelPipe,
    NgIf,
    NgFor,
    RouterLink,
    DecimalPipe,
    ReactiveFormsModule,
    PageHeaderComponent,
    StatCardComponent,
    LoadingStateComponent,
    EmptyStateComponent,
    IconComponent,
  ],
  templateUrl: './manager-space.component.html',
  styleUrls: ['../shared/space-shell.scss', './manager-space.component.scss'],
})
export class ManagerSpaceComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  @ViewChild('speciesChart') chartRef?: ElementRef<HTMLCanvasElement>;
  private chart?: Chart;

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
  readonly updatedAt = signal('');
  readonly canApprove = computed(() => this.auth.canApproveFinancial());
  readonly actionBusy = signal<string | null>(null);
  readonly actionMsg = signal('');

  readonly taskForm = this.fb.nonNullable.group({
    title: ['', Validators.required],
    assigned_employee: [''],
    priority: ['MEDIUM'],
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

  reload(): void {
    this.loading.set(true);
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
        this.updatedAt.set(new Date().toLocaleString('fr-FR'));
        this.loading.set(false);
        queueMicrotask(() => this.renderChart());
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
        this.actionMsg.set(err?.error?.detail || 'Approbation impossible.');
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
        this.actionMsg.set(err?.error?.detail || 'Rejet impossible.');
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
        this.actionMsg.set(err?.error?.detail || 'Création commande impossible.');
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
        this.actionMsg.set(err?.error?.detail || 'Autorisation impossible.');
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
        this.actionMsg.set('Mise à jour tâche impossible.');
        this.actionBusy.set(null);
      },
    });
  }

  createTask(): void {
    if (this.taskForm.invalid) return;
    const v = this.taskForm.getRawValue();
    this.api
      .createTask({
        title: v.title,
        description: v.description,
        priority: v.priority,
        assigned_employee: v.assigned_employee || null,
        status: 'TODO',
      })
      .subscribe({
        next: () => {
          this.actionMsg.set('Tâche créée.');
          this.taskForm.patchValue({ title: '', description: '' });
          this.reload();
        },
        error: (err) =>
          this.actionMsg.set(err?.error?.detail || 'Création tâche impossible.'),
      });
  }

  ngAfterViewInit(): void {
    this.renderChart();
  }

  ngOnDestroy(): void {
    this.chart?.destroy();
  }

  private renderChart(): void {
    const r = this.report();
    const canvas = this.chartRef?.nativeElement;
    if (!r || !canvas || !r.livestock.by_species.length) return;
    this.chart?.destroy();
    const labels = r.livestock.by_species.map((s) => s.species__name);
    const data = r.livestock.by_species.map((s) => s.count);
    const colors = ['#166534', '#22a06b', '#86efac', '#f59e0b', '#2563eb', '#a3a3a3'];
    this.chart = new Chart(canvas, {
      type: 'doughnut',
      data: {
        labels,
        datasets: [
          {
            data,
            backgroundColor: labels.map((_, i) => colors[i % colors.length]),
            borderWidth: 0,
            hoverOffset: 4,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '68%',
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: { label: (ctx) => ` ${ctx.label}: ${ctx.parsed}` },
          },
        },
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
