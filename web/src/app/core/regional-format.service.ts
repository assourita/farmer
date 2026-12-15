import { Injectable, computed, inject } from '@angular/core';
import { AuthService } from './auth.service';
import { FarmSettings } from './models';

const CURRENCY_LABELS: Record<string, string> = {
  XOF: 'FCFA',
  XAF: 'FCFA',
  EUR: '€',
  USD: '$',
};

@Injectable({ providedIn: 'root' })
export class RegionalFormatService {
  private readonly auth = inject(AuthService);

  readonly settings = computed<FarmSettings | null>(
    () => this.auth.activeFarm()?.settings ?? null
  );

  currencyCode(): string {
    return (this.settings()?.currency || 'XOF').toUpperCase();
  }

  currencyLabel(): string {
    const code = this.currencyCode();
    return CURRENCY_LABELS[code] || code;
  }

  eggsPerTray(): number {
    return Math.max(1, this.settings()?.eggs_per_tray || 30);
  }

  money(value: string | number | null | undefined): string {
    if (value == null || value === '') return `— ${this.currencyLabel()}`;
    const n = typeof value === 'number' ? value : Number(value);
    if (Number.isNaN(n)) return `${value} ${this.currencyLabel()}`;
    return `${Math.round(n).toLocaleString('fr-FR')} ${this.currencyLabel()}`;
  }

  formatDate(isoOrDate: string | Date | null | undefined): string {
    if (!isoOrDate) return '—';
    const d =
      typeof isoOrDate === 'string'
        ? new Date(isoOrDate.length === 10 ? isoOrDate + 'T12:00:00' : isoOrDate)
        : isoOrDate;
    if (Number.isNaN(d.getTime())) return String(isoOrDate);
    const fmt = (this.settings()?.date_format || 'DD/MM/YYYY').toUpperCase();
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    if (fmt === 'MM/DD/YYYY') return `${mm}/${dd}/${yyyy}`;
    if (fmt === 'YYYY-MM-DD') return `${yyyy}-${mm}-${dd}`;
    return `${dd}/${mm}/${yyyy}`;
  }

  paymentMethods(): string[] {
    const methods = this.settings()?.payment_methods;
    if (!methods?.length) return ['CASH', 'MOBILE_MONEY', 'BANK', 'CHECK'];
    return methods;
  }
}
