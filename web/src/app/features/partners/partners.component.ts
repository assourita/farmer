import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { Partner, PartnerBalance } from '../../core/models';

type PartnerRow = Partner & {
  receivable_xof: string;
  payable_xof: string;
};

@Component({
  selector: 'app-partners',
  standalone: true,
  imports: [NgFor, NgIf, ReactiveFormsModule, DecimalPipe],
  templateUrl: './partners.component.html',
  styleUrl: './partners.component.scss',
})
export class PartnersComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly canManage = computed(() =>
    this.auth.hasPermission('partners.manage')
  );

  readonly partners = signal<PartnerRow[]>([]);
  readonly selected = signal<PartnerRow | null>(null);
  readonly selectedBalance = signal<PartnerBalance | null>(null);
  readonly message = signal('');
  readonly error = signal('');

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    partner_type: ['CLIENT'],
    phone: [''],
    city: ['Bamako'],
  });

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.api.listPartners().subscribe({
      next: (res) => {
        if (!res.results.length) {
          this.partners.set([]);
          return;
        }
        forkJoin(
          res.results.map((p) =>
            this.api.partnerBalance(p.id).pipe(
              map((b) => ({
                ...p,
                receivable_xof: b.receivable_xof,
                payable_xof: b.payable_xof,
              })),
              catchError(() =>
                of({
                  ...p,
                  receivable_xof: '0',
                  payable_xof: '0',
                })
              )
            )
          )
        ).subscribe({
          next: (rows) => this.partners.set(rows),
          error: () => this.error.set('Chargement soldes impossible.'),
        });
      },
      error: () => this.error.set('Chargement partenaires impossible.'),
    });
  }

  create(): void {
    if (this.form.invalid) return;
    this.api.createPartner(this.form.getRawValue()).subscribe({
      next: () => {
        this.message.set('Partenaire enregistré.');
        this.form.patchValue({ name: '', phone: '' });
        this.reload();
      },
      error: () => this.error.set('Création impossible.'),
    });
  }

  open(partner: PartnerRow): void {
    this.selected.set(partner);
    this.api.partnerBalance(partner.id).subscribe({
      next: (b) => this.selectedBalance.set(b),
      error: () => this.error.set('Solde partenaire impossible à charger.'),
    });
  }

  closeDetail(): void {
    this.selected.set(null);
    this.selectedBalance.set(null);
  }

  typeLabel(type: string): string {
    const map: Record<string, string> = {
      CLIENT: 'Client',
      SUPPLIER: 'Fournisseur',
      CLIENT_SUPPLIER: 'Client & fournisseur',
      SERVICE_PROVIDER: 'Prestataire',
      TRANSPORTER: 'Transporteur',
    };
    return map[type] || type;
  }
}
