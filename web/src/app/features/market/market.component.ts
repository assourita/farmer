import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { apiErrorMessage } from '../../core/api-errors';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { AnimalBatch } from '../../core/models';
import { MarketListing, MarketOffer, PremiumApiService } from '../../core/premium-api.service';
import { toastSignals } from '../../core/toast.service';
import { whatsappLink } from '../../core/whatsapp';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';

/** Marché : mes annonces de lots à vendre et les offres reçues des acheteurs. */
@Component({
  selector: 'app-market',
  standalone: true,
  imports: [NgFor, NgIf, DatePipe, DecimalPipe, ReactiveFormsModule, DrawerComponent, IconComponent],
  templateUrl: './market.component.html',
  styleUrl: './market.component.scss',
})
export class MarketComponent implements OnInit {
  private readonly premium = inject(PremiumApiService);
  private readonly api = inject(FarmApiService);
  private readonly fb = inject(FormBuilder);
  readonly auth = inject(AuthService);

  readonly listings = signal<MarketListing[]>([]);
  readonly batches = signal<AnimalBatch[]>([]);
  readonly loading = signal(true);
  readonly publishing = signal(false);
  readonly viewing = signal<MarketListing | null>(null);
  readonly offers = signal<MarketOffer[]>([]);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);

  readonly canEdit = computed(() => this.auth.hasPermission('sales.manage'));
  readonly publicUrl = `${location.origin}/marche`;

  readonly form = this.fb.nonNullable.group({
    batch: [''],
    title: ['', Validators.required],
    quantity: [1, [Validators.required, Validators.min(1)]],
    unit: ['tête', Validators.required],
    unit_price_xof: [0, [Validators.required, Validators.min(1)]],
    average_weight_kg: [''],
    region: [''],
    available_from: [''],
    description: [''],
  });

  ngOnInit(): void {
    this.load();
    this.api.list<AnimalBatch>('batches', { status: 'ACTIVE', page_size: 300 }).subscribe({
      next: (res) => this.batches.set(res.results),
    });
  }

  load(): void {
    this.loading.set(true);
    this.premium.myListings().subscribe({
      next: (res) => {
        this.listings.set(res.results);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Annonces indisponibles.'));
      },
    });
  }

  openPublish(): void {
    this.form.reset({
      batch: '', title: '', quantity: 1, unit: 'tête', unit_price_xof: 0,
      average_weight_kg: '', region: '', available_from: '', description: '',
    });
    this.publishing.set(true);
  }

  pickBatch(id: string): void {
    const b = this.batches().find((x) => x.id === id);
    if (!b) return;
    this.form.patchValue({
      title: this.form.value.title || `${b.species_name || 'Lot'} — ${b.name}`,
      quantity: b.current_count || 1,
    });
  }

  publish(): void {
    if (this.form.invalid || this.saving()) return;
    const v = this.form.getRawValue();
    this.saving.set(true);
    this.premium
      .publishListing({
        ...v,
        batch: v.batch || null,
        average_weight_kg: v.average_weight_kg || null,
        available_from: v.available_from || null,
      })
      .subscribe({
        next: () => {
          this.saving.set(false);
          this.publishing.set(false);
          this.message.set('Annonce publiée sur le marché.');
          this.load();
        },
        error: (err) => {
          this.saving.set(false);
          this.error.set(apiErrorMessage(err, 'Publication refusée.'));
        },
      });
  }

  open(l: MarketListing): void {
    this.viewing.set(l);
    this.offers.set([]);
    this.premium.listingOffers(l.id).subscribe({ next: (o) => this.offers.set(o) });
  }

  decide(o: MarketOffer, decision: 'accept' | 'reject'): void {
    this.premium.decideOffer(o.id, decision).subscribe({
      next: (fresh) => {
        this.offers.update((rows) => rows.map((r) => (r.id === fresh.id ? fresh : r)));
        this.message.set(decision === 'accept' ? 'Offre acceptée : l’acheteur est prévenu.' : 'Offre refusée.');
        this.load();
      },
      error: (err) => this.error.set(apiErrorMessage(err, 'Décision impossible.')),
    });
  }

  setStatus(l: MarketListing, status: MarketListing['status']): void {
    this.premium.updateListing(l.id, { status }).subscribe({
      next: () => this.load(),
      error: (err) => this.error.set(apiErrorMessage(err, 'Modification refusée.')),
    });
  }

  call(o: MarketOffer): string {
    return whatsappLink(o.buyer_phone, `Bonjour ${o.buyer_name}, au sujet de votre offre sur ${this.viewing()?.title}…`);
  }

  copyLink(): void {
    void navigator.clipboard?.writeText(this.publicUrl).then(() => this.message.set('Lien du marché copié.'));
  }
}
