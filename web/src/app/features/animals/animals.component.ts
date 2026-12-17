import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import { Animal } from '../../core/models';
import { speciesOptionLabel } from '../../core/species-glossary';
import { LabelPipe, TonePipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-animals',
  standalone: true,
  imports: [LabelPipe, TonePipe, NgFor, NgIf, ReactiveFormsModule, RouterLink],
  templateUrl: './animals.component.html',
  styleUrl: './animals.component.scss',
})
export class AnimalsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly fb = inject(FormBuilder);

  readonly canCreate = computed(() => this.auth.hasPermission('animals.create'));
  readonly animals = signal<Animal[]>([]);
  readonly species = signal<Array<{ id: string; code?: string; name: string }>>([]);
  readonly error = signal('');
  readonly message = signal('');
  readonly speciesLabel = speciesOptionLabel;

  readonly form = this.fb.nonNullable.group({
    internal_id: ['', Validators.required],
    tag_number: [''],
    name: [''],
    species: ['', Validators.required],
    sex: ['UNKNOWN'],
    status: ['ACTIVE'],
  });


  ngOnInit(): void {
    this.reload();
    this.api.listSpecies().subscribe({
      next: (list) => {
        if (!list.length) {
          this.api.seedSpecies().subscribe({
            next: () => this.api.listSpecies().subscribe((s) => this.species.set(s)),
          });
        } else {
          this.species.set(list);
        }
      },
    });
  }

  reload(): void {
    this.api.listAnimals().subscribe({
      next: (res) => this.animals.set(res.results),
      error: () => this.error.set('Erreur de chargement des animaux.'),
    });
  }

  create(): void {
    if (this.form.invalid) {
      return;
    }
    this.api.createAnimal(this.form.getRawValue()).subscribe({
      next: () => {
        this.message.set('Animal enregistré.');
        this.form.patchValue({ internal_id: '', tag_number: '', name: '' });
        this.reload();
      },
      error: () => this.error.set('Création impossible.'),
    });
  }
}
