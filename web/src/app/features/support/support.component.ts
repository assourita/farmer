import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  FarmBackup,
  InAppNotification,
  SupportTicket,
} from '../../core/models';
import {
  DrawerComponent,
  EmptyStateComponent,
  IconComponent,
  KpiComponent,
  LoadingStateComponent,
} from '../../shared';
import { LabelPipe } from '../../shared/label.pipe';

type TabId = 'backups' | 'tickets' | 'notifications';

@Component({
  selector: 'app-support',
  standalone: true,
  imports: [
    LabelPipe,
    NgFor,
    NgIf,
    DatePipe,
    ReactiveFormsModule,
    IconComponent,
    KpiComponent,
    DrawerComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './support.component.html',
  styleUrl: './support.component.scss',
})
export class SupportComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly canManage = computed(() =>
    this.auth.hasAnyPermission('farm.settings', 'users.manage')
  );

  readonly tab = signal<TabId>('tickets');
  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');

  readonly backups = signal<FarmBackup[]>([]);
  readonly restoring = signal(false);
  readonly busy = signal(false);
  readonly lastBackup = computed(() => this.backups()[0] || null);

  readonly titles: Record<TabId, { crumb: string; title: string; sub: string }> = {
    backups: { crumb: 'Système / Sauvegarde', title: 'Sauvegarde et restauration', sub: 'Animaux, partenaires, stocks et documents.' },
    tickets: { crumb: 'Aide / Support', title: 'Support', sub: 'Posez une question à l’équipe de la plateforme.' },
    notifications: { crumb: 'Aide / Notifications', title: 'Notifications', sub: 'Alertes et messages reçus par la ferme.' },
  };
  readonly tickets = signal<SupportTicket[]>([]);
  readonly notifications = signal<InAppNotification[]>([]);
  readonly unreadCount = signal(0);

  readonly ticketForm = this.fb.nonNullable.group({
    subject: ['', Validators.required],
    body: ['', Validators.required],
    category: ['METIER'],
  });

  readonly replyDraft = signal<Record<string, string>>({});

  ngOnInit(): void {
    this.reload();
    // Onglet piloté par l’URL (?tab=…) — utilisé par les menus des rôles.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => {
        const t = q.get('tab') as TabId | null;
        if (t && (['backups','tickets','notifications'] as string[]).includes(t) && t !== this.tab()) this.setTab(t);
      });
  }

  setTab(t: TabId): void {
    this.tab.set(t);
    this.message.set('');
    this.error.set('');
  }

  reload(): void {
    this.loading.set(true);
    this.api.listSupportTickets().subscribe({
      next: (res) => {
        this.tickets.set(res.results || []);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Chargement impossible.');
      },
    });
    if (this.canManage()) {
      this.api.listBackups().subscribe({
        next: (res) => this.backups.set(res.results || []),
        error: () => this.backups.set([]),
      });
    }
    this.loadNotifications();
  }

  loadNotifications(): void {
    this.api.syncNotifications().subscribe({
      next: () => {
        this.api.listNotifications().subscribe({
          next: (res) => {
            this.notifications.set(res.results || []);
            this.unreadCount.set(res.unread_count || 0);
          },
          error: () => this.notifications.set([]),
        });
      },
      error: () => {
        this.api.listNotifications().subscribe({
          next: (res) => {
            this.notifications.set(res.results || []);
            this.unreadCount.set(res.unread_count || 0);
          },
        });
      },
    });
  }

  createTicket(): void {
    if (this.ticketForm.invalid) return;
    const v = this.ticketForm.getRawValue();
    this.api.createSupportTicket(v).subscribe({
      next: (t) => {
        this.message.set('Ticket enregistré.');
        this.error.set('');
        this.ticketForm.reset({ subject: '', body: '', category: 'METIER' });
        this.tickets.update((list) => [t, ...list]);
        this.loadNotifications();
      },
      error: () => this.error.set('Création du ticket impossible.'),
    });
  }

  setReply(id: string, value: string): void {
    this.replyDraft.update((m) => ({ ...m, [id]: value }));
  }

  sendReply(id: string): void {
    if (!this.canManage()) return;
    const reply = (this.replyDraft()[id] || '').trim();
    if (!reply) return;
    this.api.replySupportTicket(id, reply).subscribe({
      next: (t) => {
        this.message.set('Réponse enregistrée.');
        this.tickets.update((list) =>
          list.map((x) => (x.id === t.id ? t : x))
        );
        this.setReply(id, '');
      },
      error: () => this.error.set('Réponse impossible.'),
    });
  }

  createBackup(): void {
    if (!this.canManage()) return;
    if (this.busy()) return;
    this.busy.set(true);
    this.api.createBackup().subscribe({
      next: (b) => {
        this.busy.set(false);
        this.message.set(b.label ? `Sauvegarde « ${b.label} » créée.` : 'Sauvegarde créée.');
        this.backups.update((list) => [b, ...list]);
        this.loadNotifications();
      },
      error: () => {
        this.busy.set(false);
        this.error.set('Sauvegarde impossible.');
      },
    });
  }

  downloadBackup(b: FarmBackup): void {
    this.api.downloadBackup(b.id).subscribe({
      next: (blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `backup-${b.label || b.id}.json`;
        a.click();
        URL.revokeObjectURL(url);
      },
      error: () => this.error.set('Téléchargement impossible.'),
    });
  }

  restoreBackup(b: FarmBackup): void {
    if (!this.canManage() || this.busy()) return;
    this.busy.set(true);
    this.api.restoreBackup(b.id).subscribe({
      next: (res) => {
        this.busy.set(false);
        this.restoring.set(false);
        const r = res.report || {};
        this.message.set(
          `Restauré : +${r['animals_created'] || 0} animaux, +${r['partners_created'] || 0} partenaires, +${r['inventory_created'] || 0} articles.`
        );
        this.backups.update((list) =>
          list.map((x) => (x.id === res.backup.id ? res.backup : x))
        );
        this.loadNotifications();
      },
      error: () => {
        this.busy.set(false);
        this.error.set('Restauration impossible.');
      },
    });
  }

  markAllRead(): void {
    this.api.markNotificationsRead().subscribe({
      next: () => {
        this.notifications.update((list) =>
          list.map((n) => ({
            ...n,
            read_at: n.read_at || new Date().toISOString(),
          }))
        );
        this.unreadCount.set(0);
      },
    });
  }

  statusLabel(s: string): string {
    const map: Record<string, string> = {
      OPEN: 'Ouvert',
      ANSWERED: 'Répondu',
      CLOSED: 'Clos',
    };
    return map[s] || s;
  }

  kindLabel(k: string): string {
    const map: Record<string, string> = {
      HEALTH: 'Santé',
      TASK: 'Tâche',
      PURCHASE: 'Achat',
      SYSTEM: 'Système',
      SUPPORT: 'Support',
      BACKUP: 'Backup',
    };
    return map[k] || k;
  }
}
