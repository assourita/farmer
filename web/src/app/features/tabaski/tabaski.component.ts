import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { forkJoin } from 'rxjs';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { Animal } from '../../core/models';
import {
  PremiumApiService,
  TabaskiRam,
  TabaskiReservation,
  TabaskiSummary,
} from '../../core/premium-api.service';
import { toastSignals } from '../../core/toast.service';
import { whatsappLink } from '../../core/whatsapp';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';

/** Mode Tabaski : béliers suivis, poids visé, réservations et avances. */
@Component({
  selector: 'app-tabaski',
  standalone: true,
  imports: [NgFor, NgIf, DatePipe, DecimalPipe, ReactiveFormsModule, DrawerComponent, IconComponent],
  templateUrl: './tabaski.component.html',
  styleUrl: './tabaski.component.scss',
})
export class TabaskiComponent implements OnInit {
  private readonly premium = inject(PremiumApiService);
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly rams = signal<TabaskiRam[]>([]);
  readonly summary = signal<TabaskiSummary | null>(null);
  readonly candidates = signal<Animal[]>([]);
  readonly loading = signal(true);
  readonly adding = signal(false);
  readonly reserving = signal<TabaskiRam | null>(null);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly canEdit = computed(() => this.auth.hasAnyPermission('animals.update', 'sales.manage'));
  readonly free = computed(() => {
    const used = new Set(this.rams().map((r) => r.animal));
    return this.candidates().filter((a) => !used.has(a.id));
  });

  readonly ramForm = this.fb.nonNullable.group({
    animal: ['', Validators.required],
    target_weight_kg: [''],
    target_date: [''],
    asking_price_xof: [0, Validators.min(0)],
  });

  readonly resForm = this.fb.nonNullable.group({
    customer_name: ['', Validators.required],
    customer_phone: [''],
    agreed_price_xof: [0, [Validators.required, Validators.min(1)]],
    deposit_xof: [0, Validators.min(0)],
    pickup_date: [''],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    forkJoin({ rams: this.premium.listRams(), summary: this.premium.tabaskiSummary() }).subscribe({
      next: ({ rams, summary }) => {
        this.rams.set(rams.results);
        this.summary.set(summary);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Suivi Tabaski indisponible.'));
      },
    });
  }

  openAdd(): void {
    this.ramForm.reset({ animal: '', target_weight_kg: '', target_date: '', asking_price_xof: 0 });
    this.adding.set(true);
    this.api.listAnimals().subscribe({
      next: (res) =>
        this.candidates.set(
          res.results.filter(
            (a) => /ovin|caprin|mouton|chèvre|bélier/i.test(a.species_name || '') && a.status === 'ACTIVE'
          )
        ),
    });
  }

  addRam(): void {
    if (this.ramForm.invalid || this.saving()) return;
    const v = this.ramForm.getRawValue();
    this.saving.set(true);
    this.premium
      .addRam({
        animal: v.animal,
        target_weight_kg: v.target_weight_kg || null,
        target_date: v.target_date || null,
        asking_price_xof: v.asking_price_xof || 0,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.adding.set(false);
          this.message.set('Bélier ajouté au suivi Tabaski.');
          this.load();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Ajout refusé.'));
        },
      });
  }

  openReserve(r: TabaskiRam): void {
    this.reserving.set(r);
    this.resForm.reset({
      customer_name: '',
      customer_phone: '',
      agreed_price_xof: Number(r.asking_price_xof) || 0,
      deposit_xof: 0,
      pickup_date: r.target_date || '',
    });
  }

  reserve(): void {
    const r = this.reserving();
    if (!r || this.resForm.invalid || this.saving()) return;
    const v = this.resForm.getRawValue();
    this.saving.set(true);
    this.premium.reserveRam({ ram: r.id, ...v, pickup_date: v.pickup_date || null }).subscribe({
      next: () => {
        this.saving.set(false);
        this.reserving.set(null);
        this.message.set(`${r.internal_id} réservé pour ${v.customer_name}.`);
        this.load();
      },
      error: (err) => {
        this.saving.set(false);
        this.error.set(apiErrorMessage(err, 'Réservation refusée.'));
      },
    });
  }

  setStatus(res: TabaskiReservation, status: TabaskiReservation['status']): void {
    const payload: Record<string, unknown> = { status };
    if (status === 'PAID') payload['deposit_xof'] = res.agreed_price_xof;
    this.premium.updateReservation(res.id, payload).subscribe({
      next: () => this.load(),
      error: (err) => this.error.set(apiErrorMessage(err, 'Modification refusée.')),
    });
  }

  remind(r: TabaskiRam): string {
    const res = r.reservation;
    if (!res) return '';
    const farm = this.auth.activeFarm()?.name || 'La ferme';
    const msg =
      `Bonjour ${res.customer_name}, ${farm} vous rappelle votre bélier ${r.internal_id} pour la Tabaski. ` +
      `Prix convenu : ${Number(res.agreed_price_xof).toLocaleString('fr-FR')} FCFA, avance reçue : ` +
      `${Number(res.deposit_xof).toLocaleString('fr-FR')} FCFA, reste à payer : ` +
      `${Number(res.balance_xof).toLocaleString('fr-FR')} FCFA.`;
    return whatsappLink(res.customer_phone, msg);
  }
}
