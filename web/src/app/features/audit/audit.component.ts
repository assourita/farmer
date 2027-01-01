import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { downloadCsv, toCsv } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { AuditLogEntry } from '../../core/models';
import { EmptyStateComponent, IconComponent, LoadingStateComponent } from '../../shared';

/** Libellés français des actions et domaines les plus courants du journal. */
const ACTION_LABELS: Record<string, string> = {
  APPROVE: 'Approbation',
  APPROVED: 'Approbation',
  REJECT: 'Rejet',
  REJECTED: 'Rejet',
  CREATE: 'Création',
  CREATED: 'Création',
  UPDATE: 'Modification',
  UPDATED: 'Modification',
  DELETE: 'Suppression',
  DELETED: 'Suppression',
  ARCHIVE: 'Archivage',
  ARCHIVED: 'Archivage',
  ROLE_ADDED: 'Rôle ajouté',
  ROLE_REMOVED: 'Rôle retiré',
  STOCK_ADJUSTMENT: 'Ajustement stock',
  BACKUP: 'Sauvegarde',
  RESTORE: 'Restauration',
  LOGIN: 'Connexion',
  PAYMENT: 'Paiement',
  VALIDATE: 'Validation',
  SUBMIT: 'Envoi',
  SUSPEND: 'Suspension',
  REACTIVATE: 'Réactivation',
  UPSERT: 'Enregistrement',
  TRANSFER: 'Transfert',
  SYNC: 'Synchronisation',
  SUBSCRIPTION_STATUS: 'Abonnement',
  STOCK_MOVEMENT: 'Mouvement de stock',
  STOCK_INVENTORY: 'Inventaire',
  STATUS_CHANGE: 'Changement d’état',
  PREPARE_NOTIFY: 'Rappel préparé',
  PAY_SALARY: 'Salaire payé',
  PAY_ADVANCE: 'Avance payée',
  LICENSE_LIFETIME: 'Accès permanent',
  ISSUE: 'Émission',
  CONFIRM: 'Confirmation',
  CLOSE: 'Clôture',
  BATCH_EVENT: 'Événement de lot',
  AUTHORIZE: 'Autorisation',
  ASSIGNED: 'Confiée au coursier',
  PICKED_UP: 'Enlevée',
  DELIVERED: 'Livrée',
  CLOSED: 'Clôturée',
  CANCELLED: 'Annulée',
  INCIDENT: 'Incident',
};

const ENTITY_LABELS: Record<string, string> = {
  Animal: 'Animal',
  AnimalBatch: 'Lot',
  PurchaseRequest: 'Demande d’achat',
  PurchaseOrder: 'Commande',
  Invoice: 'Facture',
  Payment: 'Paiement',
  InventoryItem: 'Article',
  StockMovement: 'Mouvement de stock',
  FarmMembership: 'Membre',
  HealthRecord: 'Acte de santé',
  Farm: 'Ferme',
  FarmBackup: 'Sauvegarde',
  AnimalMovement: 'Mouvement d’animal',
  AttendanceRecord: 'Présence',
  BatchEvent: 'Événement de lot',
  CashAccount: 'Compte',
  DailyReport: 'Rapport du jour',
  DeliveryMission: 'Livraison',
  DeliveryNote: 'Bon de livraison',
  EggCollection: 'Collecte d’œufs',
  Employee: 'Employé',
  FarmSettings: 'Paramètres',
  FeedConsumption: 'Aliment',
  GoodsReceipt: 'Réception',
  HealthNotifyLog: 'Rappel santé',
  License: 'Accès',
  MilkCollection: 'Traite',
  PayrollDisbursement: 'Paie',
  Product: 'Produit',
  SpendingRequest: 'Dépense',
  Subscription: 'Abonnement',
  SubscriptionPayment: 'Paiement d’abonnement',
  SupportTicket: 'Demande d’aide',
  SyncOperation: 'Synchronisation',
  Task: 'Tâche',
  TraceCertificate: 'Certificat',
  VaccinationProtocol: 'Protocole',
};

@Component({
  selector: 'app-audit',
  standalone: true,
  imports: [NgIf, NgFor, DatePipe, IconComponent, LoadingStateComponent, EmptyStateComponent],
  templateUrl: './audit.component.html',
  styleUrl: './audit.component.scss',
})
export class AuditComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly logs = signal<AuditLogEntry[]>([]);
  readonly query = signal('');
  readonly domain = signal('');
  readonly user = signal('');
  readonly period = signal<'' | '1' | '7' | '30'>('7');

  readonly domains = computed(() =>
    [...new Set(this.logs().map((l) => l.entity_type).filter(Boolean))].sort()
  );
  readonly users = computed(() =>
    [...new Set(this.logs().map((l) => l.username || '').filter(Boolean))].sort()
  );

  readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const days = Number(this.period());
    const since = days ? Date.now() - days * 86400000 : 0;
    return this.logs().filter((l) => {
      if (this.domain() && l.entity_type !== this.domain()) return false;
      if (this.user() && (l.username || '') !== this.user()) return false;
      if (since && new Date(l.created_at).getTime() < since) return false;
      if (!q) return true;
      const hay = `${l.action} ${this.actionLabel(l.action)} ${l.entity_type} ${this.objectLabel(l)} ${l.username || ''} ${this.reason(l)}`.toLowerCase();
      return hay.includes(q);
    });
  });

  ngOnInit(): void {
    if (!this.auth.hasPermission('audit.view')) {
      this.loading.set(false);
      this.error.set('Accès réservé à la consultation des journaux d’audit.');
      return;
    }
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.api.listAuditLogs().subscribe({
      next: (res) => {
        this.logs.set(res.results || []);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger le journal.');
        this.loading.set(false);
      },
    });
  }

  actionLabel(action: string): string {
    const key = (action || '').toUpperCase();
    if (ACTION_LABELS[key]) return ACTION_LABELS[key];
    const text = (action || '').replace(/[._]/g, ' ').toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  domainLabel(entity: string): string {
    return ENTITY_LABELS[entity] || entity;
  }

  /** Référence lisible de l'objet : numéro, code ou nom si présents, sinon début de l'identifiant. */
  objectLabel(l: AuditLogEntry): string {
    const pick = (v: unknown): string => {
      if (!v || typeof v !== 'object') return '';
      const o = v as Record<string, unknown>;
      for (const k of ['number', 'code', 'internal_id', 'name', 'label', 'username']) {
        if (typeof o[k] === 'string' && o[k]) return o[k] as string;
      }
      return '';
    };
    const ref = pick(l.metadata) || pick(l.new_value) || pick(l.old_value);
    return `${this.domainLabel(l.entity_type)} ${ref || (l.entity_id || '').slice(0, 8)}`.trim();
  }

  /** « ancien → nouveau » pour le statut, ou le premier champ modifié. */
  change(l: AuditLogEntry): string {
    const fmt = (v: unknown): string => {
      if (v == null || v === '') return '—';
      if (typeof v !== 'object') return String(v);
      const o = v as Record<string, unknown>;
      if ('status' in o) return String(o['status']);
      const keys = Object.keys(o);
      return keys.length === 1 ? String(o[keys[0]]) : '';
    };
    const before = fmt(l.old_value);
    const after = fmt(l.new_value);
    if (!before && !after) return '—';
    if (before === '—' && after === '—') return '—';
    return `${before || '…'} → ${after || '…'}`;
  }

  reason(l: AuditLogEntry): string {
    const m = l.metadata as Record<string, unknown> | null | undefined;
    if (!m || typeof m !== 'object') return '';
    for (const k of ['reason', 'motif', 'note', 'comment', 'rejection_reason']) {
      if (typeof m[k] === 'string' && m[k]) return m[k] as string;
    }
    return '';
  }

  exportCsv(): void {
    const csv = toCsv<AuditLogEntry>(
      [
        { title: 'Date', value: (l) => l.created_at },
        { title: 'Utilisateur', value: (l) => l.username },
        { title: 'Action', value: (l) => this.actionLabel(l.action) },
        { title: 'Objet', value: (l) => this.objectLabel(l) },
        { title: 'Avant → après', value: (l) => this.change(l) },
        { title: 'Motif', value: (l) => this.reason(l) },
      ],
      this.filtered()
    );
    downloadCsv('journal-audit', csv);
  }
}
