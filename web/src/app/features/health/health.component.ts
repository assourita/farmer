import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  Animal,
  AnimalBatch,
  HealthCalendarItem,
  VaccineAlerts,
  HealthNotifyLog,
  HealthRecord,
  HealthReminder,
  VaccinationProtocol,
} from '../../core/models';
import { downloadCsv, toCsv } from '../../core/csv';
import {
  DrawerComponent,
  EmptyStateComponent,
  IconComponent,
  LoadingStateComponent,
} from '../../shared';

type TabId = 'actes' | 'valider' | 'rappels' | 'calendrier' | 'messages';
const TABS: TabId[] = ['actes', 'valider', 'rappels', 'calendrier', 'messages'];

@Component({
  selector: 'app-health',
  standalone: true,
  imports: [
    NgFor,
    NgIf,
    DatePipe,
    DecimalPipe,
    ReactiveFormsModule,
    RouterLink,
    DrawerComponent,
    IconComponent,
    LoadingStateComponent,
    EmptyStateComponent,
  ],
  templateUrl: './health.component.html',
  styleUrl: './health.component.scss',
})
export class HealthComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);

  readonly canManage = computed(() => this.auth.hasPermission('health.manage'));
  readonly canReport = computed(() =>
    this.auth.hasAnyPermission('health.manage', 'health.report')
  );
  readonly reportOnly = computed(
    () => this.auth.hasPermission('health.report') && !this.canManage()
  );

  readonly tab = signal<TabId>('actes');
  readonly loading = signal(true);
  readonly records = signal<HealthRecord[]>([]);
  readonly reminders = signal<HealthReminder[]>([]);
  readonly animals = signal<Animal[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly species = signal<Array<{ id: string; code: string; name: string }>>(
    []
  );
  readonly protocols = signal<VaccinationProtocol[]>([]);
  readonly calendar = signal<HealthCalendarItem[]>([]);

  /* ---- Alerte WhatsApp / SMS de l'équipe sanitaire ---- */
  readonly teamAlert = signal<VaccineAlerts | null>(null);
  readonly teamAlertBusy = signal(false);
  readonly teamAlertNote = signal('');

  alertTeam(): void {
    if (this.teamAlertBusy()) return;
    this.teamAlertBusy.set(true);
    this.teamAlertNote.set('');
    this.api.getVaccineAlerts().subscribe({
      next: (data) => {
        if (!data.items.length) {
          this.teamAlertBusy.set(false);
          this.teamAlertNote.set('Aucune vaccination à prévoir dans les 2 prochains jours.');
          return;
        }
        if (!data.recipients.length) {
          this.teamAlertBusy.set(false);
          this.teamAlertNote.set("Aucun vétérinaire ni responsable d'élevage n'a de numéro dans son profil.");
          return;
        }
        if (!data.live) {
          this.teamAlertBusy.set(false);
          this.teamAlert.set(data);
          return;
        }
        this.api.sendVaccineAlerts().subscribe({
          next: (r) => {
            this.teamAlertBusy.set(false);
            this.teamAlertNote.set(
              r.sent.length ? `Alerte envoyée à ${r.sent.length} personne(s).` : "Alerte déjà envoyée aujourd'hui."
            );
          },
          error: () => {
            this.teamAlertBusy.set(false);
            this.teamAlertNote.set('Envoi impossible pour le moment.');
          },
        });
      },
      error: () => {
        this.teamAlertBusy.set(false);
        this.teamAlertNote.set('Alertes indisponibles.');
      },
    });
  }
  readonly notifyLogs = signal<HealthNotifyLog[]>([]);
  readonly filterType = signal('');
  readonly error = signal('');
  readonly message = signal('');
  readonly preparedUrl = signal('');
  /** Panneau de saisie ouvert. */
  readonly panel = signal<'' | 'acte' | 'protocole'>('');
  readonly search = signal('');
  readonly period = signal<'' | '30' | '90'>('');
  readonly reminderWindow = signal<'late' | '7' | '30'>('late');
  readonly validationTab = signal<'PENDING' | 'VALIDATED' | 'REJECTED'>('PENDING');
  readonly selectedId = signal<string | null>(null);
  readonly selectedLog = signal<HealthNotifyLog | null>(null);
  readonly reviewNote = signal('');
  readonly busy = signal(false);

  readonly tabTitles: Record<TabId, { crumb: string; title: string; sub: string }> = {
    actes: { crumb: 'Sanitaire / Actes', title: 'Actes de santé', sub: 'Observation, maladie, consultation, traitement, vaccination, intervention.' },
    valider: { crumb: 'Sanitaire / Validation', title: 'Actes à valider', sub: 'Les actes sensibles restent en attente jusqu’à votre validation.' },
    rappels: { crumb: 'Sanitaire / Rappels', title: 'Rappels de vaccination', sub: 'Générés à partir des protocoles et des actes.' },
    calendrier: { crumb: 'Sanitaire / Protocoles', title: 'Protocoles de vaccination', sub: 'Intervalle, premier rappel et cible.' },
    messages: { crumb: 'Organisation / Messages', title: 'Messages de rappel', sub: 'Préparés ici, envoyés par WhatsApp ou SMS.' },
  };

  /** Actes filtrés par recherche et période (le type est filtré au chargement). */
  readonly visibleRecords = computed(() => {
    const q = this.search().trim().toLowerCase();
    const days = Number(this.period());
    const since = days ? new Date(Date.now() - days * 86400000).toISOString().slice(0, 10) : '';
    return this.records().filter((r) => {
      if (since && r.recorded_at.slice(0, 10) < since) return false;
      if (!q) return true;
      return [r.animal_label, r.batch_label, r.diagnosis, r.medication, r.protocol_name, r.observations, r.symptoms]
        .some((v) => (v || '').toLowerCase().includes(q));
    });
  });

  readonly validationRows = computed(() =>
    this.allRecords().filter((r) => (r.validation_status || 'VALIDATED') === this.validationTab())
  );
  readonly pendingCount = computed(
    () => this.allRecords().filter((r) => r.validation_status === 'PENDING').length
  );
  readonly selected = computed(
    () => this.allRecords().find((r) => r.id === this.selectedId()) || null
  );

  readonly lateReminders = computed(() => this.reminders().filter((r) => this.isOverdue(r.next_action_at)));
  readonly windowReminders = computed(() => {
    const w = this.reminderWindow();
    if (w === 'late') return this.lateReminders();
    const limit = new Date(Date.now() + Number(w) * 86400000).toISOString().slice(0, 10);
    return this.reminders().filter(
      (r) => r.next_action_at && !this.isOverdue(r.next_action_at) && r.next_action_at.slice(0, 10) <= limit
    );
  });
  readonly allRecords = signal<HealthRecord[]>([]);

  readonly calendarFrom = signal(
    new Date(new Date().getFullYear(), new Date().getMonth(), 1)
      .toISOString()
      .slice(0, 10)
  );
  readonly calendarTo = signal(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );

  readonly notifyPhone = signal('');
  readonly notifyTarget = signal<HealthCalendarItem | HealthReminder | null>(
    null
  );

  readonly form = this.fb.nonNullable.group({
    animal: [''],
    batch: [''],
    record_type: ['OBSERVATION'],
    protocol: [''],
    diagnosis: [''],
    medication: [''],
    symptoms: [''],
    next_action_at: [''],
    observations: [''],
  });

  readonly protocolForm = this.fb.nonNullable.group({
    species: ['', Validators.required],
    name: ['', Validators.required],
    interval_days: [90, Validators.required],
    first_due_days: [null as number | null],
    applies_to: ['BOTH'],
    notes: [''],
  });

  ngOnInit(): void {
    if (this.reportOnly()) {
      this.form.patchValue({ record_type: 'OBSERVATION' });
      this.filterType.set('OBSERVATION');
    }
    this.reload();
    // Onglet piloté par l’URL (?tab=…) — utilisé par les menus des rôles.
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => {
        const t = q.get('tab') as TabId | null;
        if (t && (TABS as string[]).includes(t) && t !== this.tab()) this.setTab(t);
      });
  }

  setTab(t: TabId): void {
    if (this.reportOnly() && t !== 'actes') return;
    this.tab.set(t);
    this.message.set('');
    this.error.set('');
    this.preparedUrl.set('');
    if (t === 'calendrier') this.loadCalendarAndProtocols();
    if (t === 'rappels' || t === 'messages') this.loadRemindersAndNotify();
    this.selectedId.set(null);
    this.selectedLog.set(null);
  }

  open(panel: 'acte' | 'protocole'): void {
    this.message.set('');
    this.error.set('');
    this.panel.set(panel);
  }

  select(r: HealthRecord): void {
    this.selectedId.set(r.id);
    this.reviewNote.set('');
  }

  review(r: HealthRecord, decision: 'validate' | 'reject'): void {
    if (!this.canManage() || this.busy()) return;
    this.busy.set(true);
    const note = this.reviewNote().trim();
    const call =
      decision === 'validate'
        ? this.api.validateHealthRecord(r.id, note)
        : this.api.rejectHealthRecord(r.id, note);
    call.subscribe({
      next: () => {
        this.busy.set(false);
        this.message.set(decision === 'validate' ? 'Acte validé.' : 'Acte rejeté.');
        this.selectedId.set(null);
        this.reload();
      },
      error: (err) => {
        this.busy.set(false);
        this.error.set(err?.error?.detail || 'Décision impossible.');
      },
    });
  }

  /** Jours avant (négatif) ou après (positif) l'échéance : J+3 = 3 jours de retard. */
  dueTag(date: string | null | undefined): string {
    if (!date) return '—';
    const [y, m, d] = date.slice(0, 10).split('-').map(Number);
    const now = new Date();
    const diff = Math.round(
      (new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(y, m - 1, d).getTime()) / 86400000
    );
    if (diff === 0) return 'Aujourd’hui';
    return diff > 0 ? `J+${diff}` : `J${diff}`;
  }

  appliesLabel(a: string): string {
    return a === 'ANIMAL' ? 'Animaux' : a === 'BATCH' ? 'Lots' : 'Animaux + lots';
  }

  statusTone(status?: string): string {
    if (status === 'PENDING') return 'badge amber';
    if (status === 'REJECTED') return 'badge red';
    return 'badge';
  }

  dueTone(date: string | null | undefined): string {
    const tag = this.dueTag(date);
    if (tag.startsWith('J+') || tag === 'Aujourd’hui') return 'badge red';
    const n = Number(tag.replace('J', ''));
    return n >= -3 ? 'badge amber' : 'badge grey';
  }

  exportCsv(): void {
    const csv = toCsv<HealthRecord>(
      [
        { title: 'Date', value: (r) => r.recorded_at },
        { title: 'Type', value: (r) => this.typeLabel(r.record_type) },
        { title: 'Concerne', value: (r) => r.animal_label || r.batch_label },
        { title: 'Diagnostic', value: (r) => r.diagnosis || r.protocol_name },
        { title: 'Produit', value: (r) => r.medication },
        { title: 'Coût (FCFA)', value: (r) => r.cost_xof },
        { title: 'Par', value: (r) => r.validated_by || r.reported_by },
        { title: 'Statut', value: (r) => this.validationLabel(r.validation_status) },
      ],
      this.visibleRecords()
    );
    downloadCsv('actes-sante', csv);
  }

  reload(): void {
    this.loading.set(true);
    forkJoin({
      records: this.api
        .listHealthRecords()
        .pipe(catchError(() => of({ results: [] as HealthRecord[] }))),
      reminders: this.api
        .listHealthReminders()
        .pipe(catchError(() => of({ results: [] as HealthReminder[] }))),
      animals: this.api
        .listAnimals()
        .pipe(catchError(() => of({ results: [] as Animal[] }))),
      batches: this.api
        .listBatches()
        .pipe(catchError(() => of({ results: [] as AnimalBatch[] }))),
      species: this.api.listSpecies().pipe(catchError(() => of([]))),
      protocols: this.api.listVaccinationProtocols().pipe(
        catchError(() => of({ results: [] as VaccinationProtocol[] }))
      ),
    }).subscribe({
      next: (res) => {
        let list = res.records.results || [];
        this.allRecords.set(list);
        if (this.reportOnly()) {
          list = list.filter((r) => r.record_type === 'OBSERVATION');
        }
        const type = this.filterType();
        if (type) list = list.filter((r) => r.record_type === type);
        this.records.set(list);
        this.reminders.set(this.reportOnly() ? [] : res.reminders.results || []);
        this.animals.set(res.animals.results || []);
        this.batches.set(
          (res.batches.results || []).filter((b) => b.status === 'ACTIVE')
        );
        this.species.set(Array.isArray(res.species) ? res.species : []);
        const protocols = Array.isArray(res.protocols)
          ? res.protocols
          : res.protocols.results || [];
        this.protocols.set(protocols);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Chargement sanitaire impossible.');
      },
    });
  }

  loadCalendarAndProtocols(): void {
    forkJoin({
      calendar: this.api
        .healthCalendar({
          from: this.calendarFrom(),
          to: this.calendarTo(),
        })
        .pipe(
          catchError(() =>
            of({ results: [] as HealthCalendarItem[], count: 0, period_start: '', period_end: '' })
          )
        ),
      protocols: this.api.listVaccinationProtocols().pipe(
        catchError(() => of({ results: [] as VaccinationProtocol[] }))
      ),
    }).subscribe({
      next: (res) => {
        this.calendar.set(res.calendar.results || []);
        const protocols = Array.isArray(res.protocols)
          ? res.protocols
          : res.protocols.results || [];
        this.protocols.set(protocols);
      },
      error: () => this.error.set('Chargement du calendrier impossible.'),
    });
  }

  loadRemindersAndNotify(): void {
    forkJoin({
      reminders: this.api
        .listHealthReminders()
        .pipe(catchError(() => of({ results: [] as HealthReminder[] }))),
      logs: this.api
        .listHealthNotifyLogs()
        .pipe(catchError(() => of({ results: [] as HealthNotifyLog[] }))),
    }).subscribe({
      next: (res) => {
        this.reminders.set(res.reminders.results || []);
        this.notifyLogs.set(res.logs.results || []);
      },
      error: () => this.error.set('Chargement des rappels impossible.'),
    });
  }

  setFilter(type: string): void {
    this.filterType.set(type);
    this.reload();
  }

  create(): void {
    if (!this.canReport()) return;
    const v = this.form.getRawValue();
    if (!v.animal && !v.batch) {
      this.error.set('Indiquez un animal ou un lot.');
      return;
    }
    this.api
      .createHealthRecord({
        animal: v.animal || null,
        batch: v.batch || null,
        record_type: v.record_type,
        protocol: v.protocol || null,
        recorded_at: new Date().toISOString().slice(0, 10),
        diagnosis: v.diagnosis,
        medication: v.medication,
        symptoms: v.symptoms,
        next_action_at: v.next_action_at || null,
        observations: v.observations,
      })
      .subscribe({
        next: (row) => {
          const extra =
            row.next_action_at && v.record_type === 'VACCINATION'
              ? ` Prochain rappel : ${row.next_action_at}.`
              : '';
          this.message.set('Acte sanitaire enregistré.' + extra);
          this.panel.set('');
          this.error.set('');
          this.form.patchValue({
            diagnosis: '',
            medication: '',
            symptoms: '',
            next_action_at: '',
            observations: '',
            protocol: '',
          });
          this.reload();
        },
        error: () => this.error.set('Enregistrement sanitaire impossible.'),
      });
  }

  createProtocol(): void {
    if (!this.canManage() || this.protocolForm.invalid) return;
    const v = this.protocolForm.getRawValue();
    this.api
      .createVaccinationProtocol({
        species: v.species,
        name: v.name,
        interval_days: Number(v.interval_days),
        first_due_days: v.first_due_days ? Number(v.first_due_days) : null,
        applies_to: v.applies_to,
        notes: v.notes,
        is_active: true,
      })
      .subscribe({
        next: () => {
          this.message.set('Protocole vaccinal enregistré.');
          this.panel.set('');
          this.error.set('');
          this.protocolForm.reset({
            species: '',
            name: '',
            interval_days: 90,
            first_due_days: null,
            applies_to: 'BOTH',
            notes: '',
          });
          this.loadCalendarAndProtocols();
        },
        error: () => this.error.set('Création du protocole impossible.'),
      });
  }

  refreshCalendar(): void {
    this.loadCalendarAndProtocols();
  }

  startNotify(item: HealthCalendarItem | HealthReminder): void {
    this.notifyTarget.set(item);
    this.preparedUrl.set('');
    const phone = this.auth.user()?.phone || '';
    this.notifyPhone.set(phone);
  }

  cancelNotify(): void {
    this.notifyTarget.set(null);
    this.preparedUrl.set('');
  }

  prepareNotify(channel: 'WHATSAPP' | 'SMS'): void {
    if (!this.canManage()) return;
    const target = this.notifyTarget();
    const phone = this.notifyPhone().trim();
    if (!target || !phone) {
      this.error.set('Indiquez un numéro de téléphone.');
      return;
    }
    const isReminder = 'id' in target && !('source' in target);
    const cal = !isReminder ? (target as HealthCalendarItem) : null;
    const rem = isReminder ? (target as HealthReminder) : null;
    this.api
      .prepareHealthNotify({
        channel,
        phone,
        record_id: cal?.record_id || rem?.id || null,
        due_date: cal?.due_date || rem?.next_action_at || null,
        label:
          cal?.label ||
          rem?.diagnosis ||
          rem?.medication ||
          rem?.protocol_name ||
          'Rappel sanitaire',
        animal_label: cal?.animal_label || rem?.animal_label || '',
        batch_label: cal?.batch_label || '',
      })
      .subscribe({
        next: (log) => {
          this.message.set(
            channel === 'WHATSAPP'
              ? 'Message WhatsApp préparé (non envoyé automatiquement).'
              : 'Message SMS préparé (texte à envoyer manuellement).'
          );
          this.error.set('');
          this.preparedUrl.set(log.whatsapp_url || '');
          this.notifyLogs.update((list) => [log, ...list].slice(0, 50));
          if (log.whatsapp_url && typeof window !== 'undefined') {
            window.open(log.whatsapp_url, '_blank', 'noopener');
          }
        },
        error: (err) => {
          this.error.set(err?.error?.detail || 'Préparation impossible.');
        },
      });
  }

  copyPrepared(): void {
    const url = this.preparedUrl();
    if (!url || !navigator.clipboard) return;
    void navigator.clipboard.writeText(url).then(() => {
      this.message.set('Lien WhatsApp copié.');
    });
  }

  typeLabel(t: string): string {
    const map: Record<string, string> = {
      OBSERVATION: 'Observation',
      DISEASE: 'Maladie',
      CONSULTATION: 'Consultation',
      TREATMENT: 'Traitement',
      VACCINATION: 'Vaccination',
      INTERVENTION: 'Intervention',
    };
    return map[t] || t;
  }

  validationLabel(status?: string): string {
    if (status === 'VALIDATED') return 'Validé';
    if (status === 'REJECTED') return 'Rejeté';
    if (status === 'PENDING') return 'En attente';
    return status || '—';
  }

  isOverdue(date: string | null | undefined): boolean {
    if (!date) return false;
    return date.slice(0, 10) < new Date().toISOString().slice(0, 10);
  }

  activeProtocols(): VaccinationProtocol[] {
    return this.protocols().filter((p) => p.is_active);
  }
}
