import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { apiErrorMessage } from '../../core/api-errors';
import { PremiumApiService, PublicListing } from '../../core/premium-api.service';

/** Page publique : les acheteurs parcourent les lots en vente et proposent un prix. */
@Component({
  selector: 'app-public-market',
  standalone: true,
  imports: [NgFor, NgIf, DatePipe, DecimalPipe, ReactiveFormsModule, RouterLink],
  templateUrl: './public-market.component.html',
  styleUrl: './public-market.component.scss',
})
export class PublicMarketComponent implements OnInit {
  private readonly premium = inject(PremiumApiService);
  private readonly fb = inject(FormBuilder);

  readonly items = signal<PublicListing[]>([]);
  readonly loading = signal(true);
  readonly search = signal('');
  readonly selected = signal<PublicListing | null>(null);
  readonly sending = signal(false);
  readonly sent = signal('');
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    buyer_name: ['', Validators.required],
    buyer_phone: ['', [Validators.required, Validators.minLength(8)]],
    quantity: [1, [Validators.required, Validators.min(1)]],
    unit_price_xof: [0, [Validators.required, Validators.min(1)]],
    message: [''],
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.premium.publicListings(this.search()).subscribe({
      next: (res) => {
        this.items.set(res.results);
        this.loading.set(false);
      },
      error: () => {
        this.loading.set(false);
        this.error.set('Marché indisponible pour le moment.');
      },
    });
  }

  choose(l: PublicListing): void {
    this.selected.set(l);
    this.sent.set('');
    this.error.set('');
    this.form.reset({
      buyer_name: '', buyer_phone: '', quantity: l.quantity,
      unit_price_xof: Number(l.unit_price_xof), message: '',
    });
  }

  offer(): void {
    const l = this.selected();
    if (!l || this.form.invalid || this.sending()) return;
    this.sending.set(true);
    this.premium.sendOffer(l.id, this.form.getRawValue()).subscribe({
      next: (r) => {
        this.sending.set(false);
        this.sent.set(r.detail);
      },
      error: (err) => {
        this.sending.set(false);
        this.error.set(apiErrorMessage(err, 'Offre non envoyée.'));
      },
    });
  }
}
