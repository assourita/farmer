import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  FarmTask,
  HealthRecord,
  HealthReminder,
  InventoryItem,
  Invoice,
  PurchaseRequest,
} from '../../core/models';
import { PageHeaderComponent } from '../../shared';

type Domain = 'sante' | 'stocks' | 'taches' | 'finances';
type Level = 'urgent' | 'moyen' | 'info';

export type FarmAlert = {
  key: string;
  domain: Domain;
  level: Level;
  title: string;
  detail: string;
  owner: string;
  since: string | null;
  action: string;
  link: string;
  queryParams?: Record<string, string>;
};

const LEVEL_ORDER: Record<Level, number> = { urgent: 0, moyen: 1, info: 2 };

/** Écran « Alertes » du gérant (maquette web gerant/alertes). */
@Component({
  selector: 'app-alerts',
  standalone: true,
  imports: [NgIf, NgFor, DatePipe, RouterLink, PageHeaderComponent],
  templateUrl: './alerts.component.html',
})
export class AlertsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);

  readonly loading = signal(true);
  readonly message = signal('');
  readonly filter = signal<Domain | ''>('');
  readonly alerts = signal<FarmAlert[]>([]);

  readonly counts = computed(() => {
    const a = this.alerts();
    const c = (d: Domain) => a.filter((x) => x.domain === d).length;
    return { all: a.length, sante: c('sante'), stocks: c('stocks'), taches: c('taches'), finances: c('finances') };
  });

  readonly rows = computed(() => {
    const f = this.filter();
    return this.alerts().filter((a) => !f || a.domain === f);
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    const has = (...p: string[]) => this.auth.hasAnyPermission(...p);
    const empty = <T>() => of({ results: [] as T[] });
    this.loading.set(true);
    forkJoin({
      reminders: has('health.view', 'health.manage', 'health.report')
        ? this.api.listHealthReminders().pipe(catchError(() => empty<HealthReminder>()))
        : empty<HealthReminder>(),
      records: has('health.view', 'health.manage')
        ? this.api.listHealthRecords().pipe(catchError(() => empty<HealthRecord>()))
        : empty<HealthRecord>(),
      lowStock: has('inventory.view')
        ? this.api.lowStock().pipe(catchError(() => empty<InventoryItem>()))
        : empty<InventoryItem>(),
      overdue: has('tasks.view', 'tasks.manage')
        ? this.api.listTasks('OVERDUE').pipe(catchError(() => empty<FarmTask>()))
        : empty<FarmTask>(),
      requests: has('purchases.view', 'purchases.approve')
        ? this.api.listPurchaseRequests().pipe(catchError(() => empty<PurchaseRequest>()))
        : empty<PurchaseRequest>(),
      invoices: has('invoices.view', 'finance.view', 'payments.authorize')
        ? this.api.listInvoices().pipe(catchError(() => empty<Invoice>()))
        : empty<Invoice>(),
    }).subscribe((res) => {
      const today = new Date().toISOString().slice(0, 10);
      const out: FarmAlert[] = [];

      for (const r of res.records.results || []) {
        if (r.validation_status !== 'PENDING') continue;
        out.push({
          key: 'rec-' + r.id,
          domain: 'sante',
          level: 'urgent',
          title: `${r.diagnosis || r.record_type} · ${r.animal_label || r.batch_label || ''}`.trim(),
          detail: 'En attente de validation du vétérinaire',
          owner: 'Vétérinaire',
          since: r.recorded_at,
          action: 'Voir',
          link: '/app/health',
          queryParams: { tab: 'actes' },
        });
      }
      for (const r of res.reminders.results || []) {
        const late = !!r.next_action_at && r.next_action_at.slice(0, 10) <= today;
        out.push({
          key: 'rem-' + r.id,
          domain: 'sante',
          level: late ? 'urgent' : 'moyen',
          title: `Rappel ${r.protocol_name || r.medication || r.record_type || 'sanitaire'}`,
          detail: `${r.animal_label || 'Lot'} · prévu ${this.fmt(r.next_action_at)}`,
          owner: 'Vétérinaire',
          since: r.next_action_at,
          action: 'Voir',
          link: '/app/health',
          queryParams: { tab: 'rappels' },
        });
      }
      for (const i of res.lowStock.results || []) {
        out.push({
          key: 'stk-' + i.id,
          domain: 'stocks',
          level: Number(i.quantity_on_hand) <= 0 ? 'urgent' : 'moyen',
          title: i.name,
          detail: `${this.num(i.quantity_on_hand)} ${i.unit} · seuil ${this.num(i.alert_threshold)}`,
          owner: 'Magasinier',
          since: null,
          action: 'Voir',
          link: '/app/inventory',
        });
      }
      for (const t of res.overdue.results || []) {
        out.push({
          key: 'tsk-' + t.id,
          domain: 'taches',
          level: t.priority === 'URGENT' || t.priority === 'HIGH' ? 'urgent' : 'moyen',
          title: `${t.title} en retard`,
          detail: t.due_at ? `Échéance ${this.fmt(t.due_at)}` : 'Échéance dépassée',
          owner: t.assigned_employee_name || '—',
          since: t.due_at,
          action: 'Relancer',
          link: '/app/tasks',
        });
      }
      for (const r of (res.requests.results || []).filter((x) => x.status === 'PENDING_APPROVAL')) {
        out.push({
          key: 'req-' + r.id,
          domain: 'finances',
          level: 'moyen',
          title: `Demande ${r.number}`,
          detail: `${this.num(r.total_estimated_xof)} FCFA · ${r.notes || r.category}`,
          owner: r.requested_by_name || '—',
          since: r.created_at || null,
          action: 'Approuver',
          link: '/app/approvals',
        });
      }
      for (const inv of (res.invoices.results || []).filter(
        (i) =>
          i.invoice_type === 'SUPPLIER' &&
          !i.payment_authorized_at &&
          Number(i.balance_due_xof || 0) > 0 &&
          !['CANCELLED', 'PAID'].includes(i.status)
      )) {
        out.push({
          key: 'inv-' + inv.id,
          domain: 'finances',
          level: inv.due_at && inv.due_at.slice(0, 10) <= today ? 'urgent' : 'moyen',
          title: `Facture ${inv.partner_name || inv.number}`,
          detail: `Échéance ${this.fmt(inv.due_at)} · ${this.num(inv.balance_due_xof)} FCFA`,
          owner: 'Vous',
          since: inv.issued_at || null,
          action: 'Autoriser',
          link: '/app/approvals',
        });
      }

      out.sort((a, b) => LEVEL_ORDER[a.level] - LEVEL_ORDER[b.level]);
      this.alerts.set(out);
      this.loading.set(false);
    });
  }

  markAllRead(): void {
    this.api.markNotificationsRead().subscribe({
      next: () => this.message.set('Notifications marquées comme lues.'),
      error: () => this.message.set('Action impossible pour le moment.'),
    });
  }

  levelLabel(l: Level): string {
    return l === 'urgent' ? 'Urgent' : l === 'moyen' ? 'Moyen' : 'Info';
  }

  levelTone(l: Level): string {
    return l === 'urgent' ? 'red' : l === 'moyen' ? 'amber' : 'blue';
  }

  private fmt(d: string | null | undefined): string {
    if (!d) return '—';
    const x = new Date(d);
    return isNaN(x.getTime()) ? d : x.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
  }

  private num(v: string | number | null | undefined): string {
    return Number(v || 0).toLocaleString('fr-FR', { maximumFractionDigits: 2 });
  }
}
