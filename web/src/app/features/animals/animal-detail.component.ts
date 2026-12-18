import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { DatePipe, DecimalPipe, NgFor, NgIf } from '@angular/common';
import { forkJoin } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { FarmApiService } from '../../core/farm-api.service';
import {
  Animal,
  AnimalMovement,
  HealthRecord,
  WeightRecord,
} from '../../core/models';
import { DrawerComponent, IconComponent, LabelPipe } from '../../shared';

@Component({
  selector: 'app-animal-detail',
  standalone: true,
  imports: [LabelPipe, NgIf, NgFor, DatePipe, DecimalPipe, RouterLink, ReactiveFormsModule, DrawerComponent, IconComponent],
  templateUrl: './animal-detail.component.html',
  styleUrl: './animal-detail.component.scss',
})
export class AnimalDetailComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly auth = inject(AuthService);
  private readonly route = inject(ActivatedRoute);
  private readonly fb = inject(FormBuilder);

  readonly canUpdate = computed(() =>
    this.auth.hasPermission('animals.update')
  );
  readonly canHealth = computed(() =>
    this.auth.hasAnyPermission('health.manage', 'health.report')
  );

  readonly animal = signal<Animal | null>(null);
  readonly weights = signal<WeightRecord[]>([]);
  readonly movements = signal<AnimalMovement[]>([]);
  readonly health = signal<HealthRecord[]>([]);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly message = signal('');
  /** Panneau de saisie ouvert. */
  readonly panel = signal<'' | 'edit' | 'health' | 'weight' | 'movement' | 'qr'>('');
  readonly qrSrc = signal<string | null>(null);
  readonly qrUrl = signal<string | null>(null);
  private readonly http = inject(HttpClient);

  private readonly todayIso = new Date().toLocaleDateString('sv');

  /** Actes de santé, du plus récent au plus ancien. */
  readonly history = computed(() =>
    [...this.health()].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))
  );

  /** Traitement dont la prochaine action n'est pas encore passée. */
  readonly ongoingTreatment = computed(
    () =>
      this.history().find(
        (h) => h.record_type === 'TREATMENT' && h.next_action_at && h.next_action_at.slice(0, 10) >= this.todayIso
      ) || null
  );

  readonly healthCost12m = computed(() => {
    const since = new Date(Date.now() - 365 * 86400000).toLocaleDateString('sv');
    return this.health()
      .filter((h) => h.recorded_at.slice(0, 10) >= since)
      .reduce((acc, h) => acc + (Number(h.cost_xof) || 0), 0);
  });

  readonly nextReminder = computed(
    () =>
      this.health()
        .filter((h) => h.next_action_at && h.next_action_at.slice(0, 10) >= this.todayIso)
        .sort((a, b) => a.next_action_at!.localeCompare(b.next_action_at!))[0] || null
  );

  readonly weightBars = computed(() => {
    const pts = [...this.weights()]
      .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
      .slice(-8)
      .map((w) => ({ label: w.recorded_at.slice(8, 10) + '/' + w.recorded_at.slice(5, 7), kg: Number(w.weight_kg) }));
    const max = Math.max(1, ...pts.map((p) => p.kg));
    return pts.map((p) => ({ ...p, pct: Math.round((p.kg / max) * 100) }));
  });

  readonly sortedMovements = computed(() =>
    [...this.movements()].sort((a, b) => b.moved_at.localeCompare(a.moved_at))
  );

  ageLabel(a: Animal): string {
    let months = a.estimated_age_months;
    if (months == null && a.birth_date) {
      const b = new Date(a.birth_date);
      const n = new Date();
      months = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth();
    }
    if (months == null) return '';
    return months >= 24 ? `${Math.floor(months / 12)} ans` : `${months} mois`;
  }

  actTitle(h: HealthRecord): string {
    const type = this.typeLabel(h.record_type);
    const what = h.medication || h.diagnosis || h.protocol_name || '';
    return what ? `${type} · ${what}` : type;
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

  open(panel: 'edit' | 'health' | 'weight' | 'movement'): void {
    this.message.set('');
    this.error.set('');
    this.panel.set(panel);
  }

  readonly editForm = this.fb.nonNullable.group({
    name: [''],
    tag_number: [''],
    status: ['ACTIVE'],
    enclosure_label: [''],
    current_weight_kg: [''],
    observations: [''],
  });

  readonly weightForm = this.fb.nonNullable.group({
    weight_kg: ['', Validators.required],
    notes: [''],
  });

  readonly healthForm = this.fb.nonNullable.group({
    record_type: ['TREATMENT', Validators.required],
    diagnosis: [''],
    medication: [''],
    cost_xof: [''],
    next_action_at: [''],
    observations: [''],
  });

  readonly movementForm = this.fb.nonNullable.group({
    movement_type: ['ENCLOSURE_TRANSFER', Validators.required],
    destination: [''],
    reason: [''],
  });

  private animalId = '';

  /** QR code de la fiche publique (jeton signé côté serveur). */
  openQr(): void {
    const a = this.animal();
    if (!a) return;
    this.panel.set('qr');
    const base = `${environment.apiUrl}/traceability/animals/${a.id}`;
    this.http.get<{ url: string }>(`${base}/verify-link/`).subscribe({
      next: (r) => this.qrUrl.set(r.url.startsWith('http') ? r.url : `${location.origin}${r.url}`),
    });
    this.http.get(`${base}/verify-qr.svg`, { responseType: 'blob' }).subscribe({
      next: (blob) => {
        const old = this.qrSrc();
        if (old) URL.revokeObjectURL(old);
        this.qrSrc.set(URL.createObjectURL(blob));
      },
      error: () => this.error.set('QR code indisponible.'),
    });
  }

  ngOnInit(): void {
    this.animalId = this.route.snapshot.paramMap.get('id') || '';
    if (!this.animalId) {
      this.error.set('Animal introuvable.');
      this.loading.set(false);
      return;
    }
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set('');
    forkJoin({
      animal: this.api.getAnimal(this.animalId),
      weights: this.api.listWeights(this.animalId),
      movements: this.api.listMovements(this.animalId),
      health: this.api.listHealthRecords(this.animalId),
    }).subscribe({
      next: (res) => {
        this.animal.set(res.animal);
        this.weights.set(res.weights.results);
        this.movements.set(res.movements.results);
        this.health.set(res.health.results);
        this.editForm.patchValue({
          name: res.animal.name || '',
          tag_number: res.animal.tag_number || '',
          status: res.animal.status,
          enclosure_label: res.animal.enclosure_label || '',
          current_weight_kg: res.animal.current_weight_kg || '',
          observations: res.animal.observations || '',
        });
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger la fiche animal.');
        this.loading.set(false);
      },
    });
  }

  saveIdentity(): void {
    const v = this.editForm.getRawValue();
    this.api
      .updateAnimal(this.animalId, {
        name: v.name,
        tag_number: v.tag_number,
        status: v.status,
        enclosure_label: v.enclosure_label,
        observations: v.observations,
        current_weight_kg: v.current_weight_kg || null,
      })
      .subscribe({
        next: (animal) => {
          this.animal.set(animal);
          this.message.set('Fiche mise à jour.');
          this.panel.set('');
        },
        error: (e) => this.error.set(e?.error?.detail || 'Mise à jour refusée.'),
      });
  }

  addWeight(): void {
    if (this.weightForm.invalid) return;
    const v = this.weightForm.getRawValue();
    const today = new Date().toISOString().slice(0, 10);
    this.api
      .createWeight({
        animal: this.animalId,
        weight_kg: v.weight_kg,
        recorded_at: today,
        notes: v.notes,
      })
      .subscribe({
        next: () => {
          this.message.set('Poids enregistré.');
          this.panel.set('');
          this.weightForm.reset({ weight_kg: '', notes: '' });
          this.reload();
        },
        error: () => this.error.set('Enregistrement poids impossible.'),
      });
  }

  addHealth(): void {
    if (this.healthForm.invalid) return;
    const v = this.healthForm.getRawValue();
    const today = new Date().toISOString().slice(0, 10);
    this.api
      .createHealthRecord({
        animal: this.animalId,
        record_type: v.record_type,
        recorded_at: today,
        diagnosis: v.diagnosis,
        medication: v.medication,
        cost_xof: v.cost_xof || null,
        next_action_at: v.next_action_at || null,
        observations: v.observations,
      })
      .subscribe({
        next: () => {
          this.message.set('Acte sanitaire enregistré.');
          this.panel.set('');
          this.healthForm.reset({
            record_type: 'TREATMENT',
            diagnosis: '',
            medication: '',
            cost_xof: '',
            next_action_at: '',
            observations: '',
          });
          this.reload();
        },
        error: () => this.error.set('Enregistrement sanitaire impossible.'),
      });
  }

  addMovement(): void {
    if (this.movementForm.invalid) return;
    const v = this.movementForm.getRawValue();
    this.api
      .createMovement({
        animal: this.animalId,
        movement_type: v.movement_type,
        destination: v.destination,
        reason: v.reason,
        moved_at: new Date().toISOString(),
        quantity: 1,
      })
      .subscribe({
        next: () => {
          this.message.set('Mouvement enregistré.');
          this.panel.set('');
          this.movementForm.reset({
            movement_type: 'ENCLOSURE_TRANSFER',
            destination: '',
            reason: '',
          });
          this.reload();
        },
        error: (e) =>
          this.error.set(e?.error?.detail || 'Mouvement refusé.'),
      });
  }

  archive(): void {
    if (!confirm('Archiver cet animal ? (pas de suppression)')) return;
    this.api.archiveAnimal(this.animalId).subscribe({
      next: (animal) => {
        this.animal.set(animal);
        this.message.set('Animal archivé.');
      },
      error: () => this.error.set('Archivage impossible.'),
    });
  }
}
