import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { DecimalPipe, NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { Partner, PartnerBalance } from '../../core/models';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';
import { LabelPipe } from '../../shared/label.pipe';
import { ListToolsComponent } from '../../shared/list-tools.component';
import { PagerComponent } from '../../shared/pager.component';

@Component({
  selector: 'app-partners',
  standalone: true,
  imports: [
    LabelPipe,
    NgFor,
    NgIf,
    ReactiveFormsModule,
    DecimalPipe,
    DrawerComponent,
    IconComponent,
    ListToolsComponent,
    PagerComponent,
  ],
  templateUrl: './partners.component.html',
  styleUrl: './partners.component.scss',
})
export class PartnersComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly label = new LabelPipe();

  readonly canManage = computed(() => this.auth.hasPermission('partners.manage'));
  /** Même règle que le serveur, qui ne renvoie les soldes qu'à ces rôles. */
  readonly canSeeBalances = computed(() =>
    this.auth.hasAnyPermission('invoices.view', 'payments.view', 'finance.view')
  );

  readonly partners = new ListStore<Partner>((q) => this.api.list('partners', q));
  readonly selected = signal<Partner | null>(null);
  readonly selectedBalance = signal<PartnerBalance | null>(null);
  readonly message = signal('');
  readonly error = signal('');
  private readonly toasts = toastSignals(this.message, this.error);
  readonly adding = signal(false);
  readonly saving = signal(false);

  readonly types = [
    'CLIENT',
    'SUPPLIER',
    'CLIENT_SUPPLIER',
    'SERVICE_PROVIDER',
    'TRANSPORTER',
  ];

  readonly columns = computed<CsvColumn<Partner>[]>(() => [
    { title: 'Nom', value: (p) => p.name },
    { title: 'Type', value: (p) => this.label.transform(p.partner_type) },
    { title: 'Téléphone', value: (p) => p.phone },
    { title: 'Ville', value: (p) => p.city },
    ...(this.canSeeBalances()
      ? [
          { title: 'Nous doit (FCFA)', value: (p: Partner) => p.receivable_xof },
          { title: 'Nous devons (FCFA)', value: (p: Partner) => p.payable_xof },
        ]
      : []),
  ]);

  readonly form = this.fb.nonNullable.group({
    name: ['', Validators.required],
    partner_type: ['CLIENT'],
    phone: [''],
    city: ['Bamako'],
  });

  ngOnInit(): void {
    this.partners.reload();
  }

  create(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.api.createPartner(this.form.getRawValue()).subscribe({
      next: () => {
        this.saving.set(false);
        this.adding.set(false);
        this.message.set('Partenaire enregistré.');
        this.form.patchValue({ name: '', phone: '' });
        this.partners.reload();
      },
      error: () => {
        this.saving.set(false);
        this.error.set('Création impossible.');
      },
    });
  }

  open(partner: Partner): void {
    this.selected.set(partner);
    this.selectedBalance.set(null);
    if (!this.canSeeBalances()) return;
    this.api.partnerBalance(partner.id).subscribe({
      next: (b) => {
        // Ignore une réponse tardive si une autre fiche a été ouverte.
        if (this.selected()?.id === partner.id) this.selectedBalance.set(b);
      },
      error: () => this.error.set('Solde du partenaire impossible à charger.'),
    });
  }
}
