import { Component, Input, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError, concatMap, map, toArray } from 'rxjs/operators';
import { AuthService } from '../../core/auth.service';
import { pendingApproval } from '../../core/operations-api.service';
import { downloadCsv, toCsv } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { CashAccount, Employee, PayrollDisbursement } from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';

/** Ligne de paie d'un employé pour le mois affiché. */
type PayRow = {
  employee: Employee;
  gross: number;
  advances: number;
  net: number;
  paid: PayrollDisbursement | null;
  state: 'paid' | 'due' | 'leave' | 'missing';
};

const MONTHS = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
];

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

@Component({
  selector: 'app-payroll',
  standalone: true,
  imports: [NgFor, NgIf, FormsModule, ReactiveFormsModule, DatePipe, DecimalPipe, DrawerComponent, IconComponent],
  templateUrl: './payroll.component.html',
  styleUrl: './payroll.component.scss',
})
export class PayrollComponent implements OnInit {
  /** Affichée dans l'onglet Paie de la page Personnel, sans titre de page. */
  @Input() embedded = false;

  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  /** Le gérant prépare les versements ; ils partent après l’accord du propriétaire. */
  readonly canPay = computed(() =>
    this.auth.hasAnyPermission('finance.approve', 'employees.manage')
  );
  readonly needsApproval = computed(() => !this.auth.canApproveFinancial());

  readonly month = signal(monthKey(new Date()));
  readonly employees = signal<Employee[]>([]);
  readonly history = signal<PayrollDisbursement[]>([]);
  readonly accounts = signal<CashAccount[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly selected = signal<Set<string>>(new Set());
  readonly drawer = signal<'pay' | 'advance' | null>(null);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly title = computed(() => {
    const [y, m] = this.month().split('-').map(Number);
    return `${MONTHS[m - 1]} ${y}`;
  });

  readonly period = computed(() => {
    const [y, m] = this.month().split('-').map(Number);
    const last = new Date(y, m, 0).getDate();
    return { start: `${this.month()}-01`, end: `${this.month()}-${String(last).padStart(2, '0')}` };
  });

  readonly rows = computed<PayRow[]>(() => {
    const month = this.month();
    return this.employees()
      .filter((e) => e.status !== 'TERMINATED')
      .map((employee) => {
        const paid =
          this.history().find(
            (p) =>
              p.employee === employee.id &&
              p.kind === 'SALARY' &&
              p.status === 'PAID' &&
              (p.period_start ?? '').startsWith(month)
          ) ?? null;
        const gross = paid ? +paid.gross_xof : Number(employee.remuneration_xof || 0);
        const advances = paid ? +paid.advances_deducted_xof : Number(employee.open_advances_xof || 0);
        const net = paid ? +paid.net_xof : Math.max(0, gross - advances);
        const state: PayRow['state'] = paid
          ? 'paid'
          : employee.status === 'ON_LEAVE' || employee.status === 'SUSPENDED'
            ? 'leave'
            : !gross
              ? 'missing'
              : 'due';
        return { employee, gross, advances, net, paid, state };
      });
  });

  readonly due = computed(() => this.rows().filter((r) => r.state === 'due'));
  readonly totals = computed(() => {
    const rows = this.rows().filter((r) => r.state === 'due' || r.state === 'paid');
    return {
      count: this.rows().length,
      gross: rows.reduce((s, r) => s + r.gross, 0),
      advances: rows.reduce((s, r) => s + r.advances, 0),
      net: rows.reduce((s, r) => s + r.net, 0),
      toPay: this.due().reduce((s, r) => s + r.net, 0),
    };
  });
  readonly selectedRows = computed(() => this.due().filter((r) => this.selected().has(r.employee.id)));
  readonly selectedNet = computed(() => this.selectedRows().reduce((s, r) => s + r.net, 0));

  readonly payForm = this.fb.nonNullable.group({
    cash_account_id: ['', Validators.required],
  });

  readonly advanceForm = this.fb.nonNullable.group({
    employee_id: ['', Validators.required],
    amount_xof: ['', [Validators.required, Validators.min(1)]],
    cash_account_id: ['', Validators.required],
    notes: [''],
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    forkJoin({
      employees: this.api.listEmployees(),
      history: this.api.listPayroll(),
      accounts: this.api.listCashAccounts().pipe(catchError(() => of({ results: [] as CashAccount[] }))),
    }).subscribe({
      next: ({ employees, history, accounts }) => {
        this.employees.set(employees.results);
        this.history.set(history.results ?? []);
        this.accounts.set(accounts.results);
        this.selected.set(new Set(this.due().map((r) => r.employee.id)));
        this.loading.set(false);
        this.failed.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.failed.set(true);
      },
    });
  }

  setMonth(value: string): void {
    if (!/^\d{4}-\d{2}$/.test(value)) return;
    this.month.set(value);
    this.selected.set(new Set(this.due().map((r) => r.employee.id)));
  }

  shiftMonth(delta: number): void {
    const [y, m] = this.month().split('-').map(Number);
    this.setMonth(monthKey(new Date(y, m - 1 + delta, 1)));
  }

  toggle(id: string): void {
    const next = new Set(this.selected());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    this.selected.set(next);
  }

  toggleAll(): void {
    const all = this.due().map((r) => r.employee.id);
    this.selected.set(this.selectedRows().length === all.length ? new Set() : new Set(all));
  }

  openPay(): void {
    this.payForm.reset({ cash_account_id: this.accounts()[0]?.id ?? '' });
    this.drawer.set('pay');
  }

  openAdvance(): void {
    this.advanceForm.reset({
      employee_id: '',
      amount_xof: '',
      cash_account_id: this.accounts()[0]?.id ?? '',
      notes: '',
    });
    this.drawer.set('advance');
  }

  /** Un versement par employé, l'un après l'autre ; les échecs sont signalés sans bloquer les autres. */
  paySelected(): void {
    const rows = this.selectedRows();
    if (!rows.length || this.payForm.invalid || this.saving()) return;
    this.saving.set(true);
    const account = this.payForm.getRawValue().cash_account_id;
    const { start, end } = this.period();
    of(...rows)
      .pipe(
        concatMap((row) =>
          this.api
            .createPayroll({
              kind: 'SALARY',
              employee_id: row.employee.id,
              cash_account_id: account,
              amount_xof: row.gross,
              period_start: start,
              period_end: end,
              notes: `Salaire ${this.title()}`,
            })
            .pipe(
              map((res) => ({ row, error: '', pending: !!pendingApproval(res) })),
              catchError((e) => of({ row, error: e?.error?.detail || 'refusé', pending: false }))
            )
        ),
        toArray()
      )
      .subscribe((results) => {
        this.saving.set(false);
        this.drawer.set(null);
        const failed = results.filter((r) => r.error);
        const done = results.length - failed.length;
        const s = done > 1 ? 's' : '';
        if (done) {
          this.message.set(
            results.some((r) => r.pending)
              ? `${done} salaire${s} envoyé${s} au propriétaire pour accord.`
              : `${done} salaire${s} versé${s}.`
          );
        }
        if (failed.length) {
          this.error.set(
            `Non versé : ${failed.map((f) => `${f.row.employee.full_name} (${f.error})`).join(', ')}`
          );
        }
        this.reload();
      });
  }

  payAdvance(): void {
    if (this.advanceForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.api.createPayroll({ kind: 'ADVANCE', ...this.advanceForm.getRawValue() }).subscribe({
      next: (res) => {
        this.saving.set(false);
        this.drawer.set(null);
        this.message.set(
          pendingApproval(res)?.detail ?? 'Avance versée. Elle sera déduite du prochain salaire.'
        );
        this.reload();
      },
      error: (e) => {
        this.saving.set(false);
        this.error.set(e?.error?.detail || 'Avance refusée.');
      },
    });
  }

  export(): void {
    downloadCsv(
      `paie-${this.month()}`,
      toCsv(
        [
          { title: 'Employé', value: (r: PayRow) => r.employee.full_name },
          { title: 'Poste', value: (r: PayRow) => r.employee.job_title },
          { title: 'Salaire (FCFA)', value: (r: PayRow) => r.gross },
          { title: 'Avances (FCFA)', value: (r: PayRow) => r.advances },
          { title: 'Net (FCFA)', value: (r: PayRow) => r.net },
          { title: 'Statut', value: (r: PayRow) => this.stateLabel(r.state) },
          { title: 'Versé le', value: (r: PayRow) => r.paid?.paid_at?.slice(0, 10) },
          { title: 'Compte', value: (r: PayRow) => r.paid?.cash_account_name },
        ],
        this.rows()
      )
    );
  }

  stateLabel(state: PayRow['state']): string {
    return { paid: 'Payé', due: 'À payer', leave: 'En congé', missing: 'Salaire non renseigné' }[state];
  }

  accountName(id: string): string {
    return this.accounts().find((a) => a.id === id)?.name ?? '';
  }

  accountBalance(id: string): number {
    return Number(this.accounts().find((a) => a.id === id)?.balance_xof ?? 0);
  }
}
