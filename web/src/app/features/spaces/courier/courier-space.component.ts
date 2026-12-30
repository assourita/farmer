import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../../core/api-errors';
import { AuthService } from '../../../core/auth.service';
import {
  Mission,
  MissionLine,
  OperationsApiService,
  quantityLabel,
  toNumber,
} from '../../../core/operations-api.service';
import { RegionalFormatService } from '../../../core/regional-format.service';
import { toastSignals } from '../../../core/toast.service';
import {
  DrawerComponent,
  IconComponent,
  LoadingStateComponent,
  QuantityInputComponent,
} from '../../../shared';

type Step = 'pickup' | 'deliver' | 'incident';
type Entry = { line: MissionLine; quantity: number; lost: number; reason: string };

/** Espace du coursier : ses missions, l’enlèvement, la remise et les incidents. */
@Component({
  selector: 'app-courier-space',
  standalone: true,
  imports: [
    NgIf,
    NgFor,
    DatePipe,
    DecimalPipe,
    RouterLink,
    DrawerComponent,
    IconComponent,
    LoadingStateComponent,
    QuantityInputComponent,
  ],
  templateUrl: './courier-space.component.html',
  styleUrl: './courier-space.component.scss',
})
export class CourierSpaceComponent implements OnInit {
  private readonly ops = inject(OperationsApiService);
  private readonly route = inject(ActivatedRoute);
  readonly auth = inject(AuthService);
  readonly regional = inject(RegionalFormatService);

  readonly history = this.route.snapshot.routeConfig?.path === 'courier/history';
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  private readonly missions = signal<Mission[]>([]);
  readonly rows = computed(() =>
    this.missions().filter((m) => {
      const open = m.status === 'ASSIGNED' || m.status === 'PICKED_UP';
      return this.history ? !open : open;
    })
  );

  readonly current = signal<Mission | null>(null);
  readonly step = signal<Step | null>(null);
  readonly entries = signal<Entry[]>([]);
  readonly photo = signal<File | null>(null);
  readonly receiver = signal('');
  readonly cash = signal('');
  readonly note = signal('');

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.ops.missions().subscribe({
      next: (res) => {
        this.missions.set(res.results);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Chargement des missions impossible.'));
      },
    });
  }

  qty(value: string | number, line: MissionLine): string {
    return quantityLabel(value, line, this.regional.eggsPerTray());
  }

  due(m: Mission): number {
    return m.lines.reduce((s, l) => s + Number(l.quantity_planned) * Number(l.unit_price_xof), 0);
  }

  start(m: Mission, step: Step): void {
    this.current.set(m);
    this.photo.set(null);
    this.receiver.set('');
    this.cash.set('');
    this.note.set('');
    this.entries.set(
      m.lines.map((line) => ({
        line,
        quantity: Number(step === 'pickup' ? line.quantity_planned : line.quantity_picked_up),
        lost: 0,
        reason: '',
      }))
    );
    this.step.set(step);
  }

  set(i: number, patch: Partial<Entry>): void {
    this.entries.update((list) => list.map((e, n) => (n === i ? { ...e, ...patch } : e)));
  }

  /** Garde le champ actif pendant la saisie. */
  byIndex(i: number): number {
    return i;
  }

  /** Ce qui revient à la ferme : enlevé, moins livré, moins perdu. */
  back(e: Entry): number {
    return Number(e.line.quantity_picked_up) - e.quantity - e.lost;
  }

  invalid(): boolean {
    if (this.saving()) return true;
    if (this.step() === 'incident') return !this.note().trim();
    if (this.step() === 'deliver') {
      return this.entries().some((e) => this.back(e) < 0 || (e.lost > 0 && !e.reason.trim()));
    }
    return !this.entries().some((e) => e.quantity > 0);
  }

  pickPhoto(event: Event): void {
    this.photo.set((event.target as HTMLInputElement).files?.[0] ?? null);
  }

  send(): void {
    const m = this.current();
    const step = this.step();
    if (!m || !step || this.invalid()) return;
    const payload: Record<string, unknown> = { note: this.note().trim() };
    if (step === 'pickup') {
      payload['lines'] = this.entries().map((e) => ({ id: e.line.id, quantity_picked_up: e.quantity }));
    } else if (step === 'deliver') {
      payload['lines'] = this.entries().map((e) => ({
        id: e.line.id,
        quantity_delivered: e.quantity,
        quantity_lost: e.lost,
        loss_reason: e.reason.trim(),
      }));
      payload['receiver_name'] = this.receiver().trim();
      payload['cash_collected_xof'] = toNumber(this.cash());
    }
    this.saving.set(true);
    this.ops.missionAction(m.id, step, payload, this.photo()).subscribe({
      next: () => {
        this.saving.set(false);
        this.step.set(null);
        this.message.set(
          {
            pickup: 'Produits enlevés. Bonne route.',
            deliver: 'Livraison confirmée. Le gérant va vérifier.',
            incident: 'Incident signalé au gérant.',
          }[step]
        );
        this.reload();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Envoi impossible. Réessayez.'));
      },
    });
  }
}
