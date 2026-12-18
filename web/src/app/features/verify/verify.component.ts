import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, NgFor, NgIf } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';

interface Verification {
  verified: boolean;
  farm: { name: string; region: string };
  animal: {
    internal_id: string;
    tag_number: string;
    name: string;
    species: string;
    breed: string;
    sex: string;
    age_months: number | null;
    status: string;
    weight_kg: string | null;
    photo: string | null;
  };
  health: Array<{ date: string; type: string; product: string; next_date: string | null }>;
  last_vaccination: string | null;
  certificates: Array<{ number: string; issued_at: string }>;
}

/** Page publique : l'acheteur scanne le QR d'un animal et voit son certificat sanitaire. */
@Component({
  selector: 'app-verify',
  standalone: true,
  imports: [NgIf, NgFor, DatePipe, RouterLink],
  templateUrl: './verify.component.html',
  styleUrl: './verify.component.scss',
})
export class VerifyComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly route = inject(ActivatedRoute);

  readonly data = signal<Verification | null>(null);
  readonly error = signal('');
  readonly loading = signal(true);

  ngOnInit(): void {
    const token = this.route.snapshot.paramMap.get('token') ?? '';
    this.http.get<Verification>(`${environment.apiUrl}/traceability/verify/${encodeURIComponent(token)}/`).subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(err?.error?.detail || 'Vérification impossible pour le moment.');
      },
    });
  }

  age(m: number | null): string {
    if (m === null || m === undefined) return '';
    return m < 24 ? `${m} mois` : `${Math.floor(m / 12)} ans`;
  }
}
