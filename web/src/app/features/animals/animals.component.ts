import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { CsvColumn } from '../../core/csv';
import { FarmApiService } from '../../core/farm-api.service';
import { ListStore } from '../../core/list-store';
import { Animal } from '../../core/models';
import { speciesOptionLabel } from '../../core/species-glossary';
import { toastSignals } from '../../core/toast.service';
import { DrawerComponent } from '../../shared/drawer.component';
import { IconComponent } from '../../shared/icon.component';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';
import { ListToolsComponent } from '../../shared/list-tools.component';
import { PagerComponent } from '../../shared/pager.component';

@Component({
  selector: 'app-animals',
  standalone: true,
  imports: [
    LabelPipe,
    TonePipe,
    NgFor,
    NgIf,
    ReactiveFormsModule,
    RouterLink,
    DrawerComponent,
    IconComponent,
    ListToolsComponent,
    PagerComponent,
  ],
  templateUrl: './animals.component.html',
  styleUrl: './animals.component.scss',
})
export class AnimalsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);
  private readonly label = new LabelPipe();

  readonly canCreate = computed(() => this.auth.hasPermission('animals.create'));
  readonly animals = new ListStore<Animal>((q) => this.api.list('animals', q));
  readonly species = signal<Array<{ id: string; code?: string; name: string }>>([]);
  readonly error = signal('');
  readonly message = signal('');
  private readonly toasts = toastSignals(this.message, this.error);
  readonly adding = signal(false);
  readonly saving = signal(false);
  readonly speciesLabel = speciesOptionLabel;
  readonly statuses = [
    'ACTIVE',
    'SICK',
    'QUARANTINE',
    'SOLD',
    'DEAD',
    'TRANSFERRED',
    'OTHER',
  ];

  readonly columns: CsvColumn<Animal>[] = [
    { title: 'Identifiant', value: (a) => a.internal_id },
    { title: 'N° boucle', value: (a) => a.tag_number },
    { title: 'Nom', value: (a) => a.name },
    { title: 'Espèce', value: (a) => a.species_name },
    { title: 'Race', value: (a) => a.breed_name },
    { title: 'Sexe', value: (a) => this.label.transform(a.sex) },
    { title: 'Statut', value: (a) => this.label.transform(a.status) },
    { title: 'Naissance', value: (a) => a.birth_date },
    { title: 'Poids (kg)', value: (a) => a.current_weight_kg },
  ];

  readonly form = this.fb.nonNullable.group({
    internal_id: ['', Validators.required],
    tag_number: [''],
    name: [''],
    species: ['', Validators.required],
    sex: ['UNKNOWN'],
    status: ['ACTIVE'],
  });

  ngOnInit(): void {
    this.animals.reload();
    this.api.listSpecies().subscribe({
      next: (list) => {
        if (!list.length) {
          this.api.seedSpecies().subscribe({
            next: () => this.api.listSpecies().subscribe((s) => this.setSpecies(s)),
          });
        } else {
          this.setSpecies(list);
        }
      },
    });
  }

  /** Les volailles ne se créent pas à l’unité : elles ont leur page, par lot. */
  private setSpecies(list: Array<{ id: string; code?: string; name: string }>): void {
    this.species.set(list.filter((s) => s.code !== 'POULTRY'));
  }

  create(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.api.createAnimal(this.form.getRawValue()).subscribe({
      next: () => {
        this.saving.set(false);
        this.adding.set(false);
        this.message.set('Animal enregistré.');
        this.form.patchValue({ internal_id: '', tag_number: '', name: '' });
        this.animals.reload();
      },
      error: () => {
        this.saving.set(false);
        this.error.set('Création impossible. Vérifiez que l’identifiant n’existe pas déjà.');
      },
    });
  }
}
