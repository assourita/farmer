import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DecimalPipe, NgClass, NgFor, NgIf } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { apiErrorMessage } from '../../core/api-errors';
import { IconComponent } from '../../shared/icon.component';

type State = 'RED' | 'AMBER' | 'GREEN';
interface MapBatch { id: string; code: string; name: string; species: string; count: number; state: State; notes: string[] }
interface MapEnclosure { id: string; code: string; name: string; type: string; capacity: number | null; occupancy: number; condition: string; state: State; batches: MapBatch[] }
interface MapBuilding {
  id: string; code: string; name: string; type: string; type_label: string; capacity: number | null;
  heads: number; condition: string; state: State; batches: MapBatch[]; enclosures: MapEnclosure[];
}
interface FarmMap { zones: Array<{ id: string; name: string; buildings: MapBuilding[] }>; unplaced: MapBatch[]; counts: Record<State, number> }

const TYPE_ICON: Record<string, string> = {
  POULTRY_HOUSE: 'egg',
  BARN: 'home',
  STORE: 'package',
  QUARANTINE: 'alert-triangle',
  OTHER: 'grid',
};

/** Carte de la ferme : chaque bâtiment et enclos coloré selon l'état de ses lots. */
@Component({
  selector: 'app-farm-map',
  standalone: true,
  imports: [NgFor, NgIf, NgClass, DecimalPipe, RouterLink, IconComponent],
  templateUrl: './farm-map.component.html',
  styleUrl: './farm-map.component.scss',
})
export class FarmMapComponent implements OnInit {
  private readonly http = inject(HttpClient);

  readonly data = signal<FarmMap | null>(null);
  readonly loading = signal(true);
  readonly error = signal('');
  readonly selected = signal<MapBuilding | null>(null);
  readonly onlyIssues = signal(false);

  readonly zones = computed(() => {
    const d = this.data();
    if (!d) return [];
    if (!this.onlyIssues()) return d.zones;
    return d.zones
      .map((z) => ({ ...z, buildings: z.buildings.filter((b) => b.state !== 'GREEN') }))
      .filter((z) => z.buildings.length);
  });

  ngOnInit(): void {
    this.load();
  }

  load(): void {
    this.loading.set(true);
    this.http.get<FarmMap>(`${environment.apiUrl}/facilities/map/`).subscribe({
      next: (d) => {
        this.data.set(d);
        this.loading.set(false);
      },
      error: (err) => {
        this.loading.set(false);
        this.error.set(apiErrorMessage(err, 'Carte indisponible.'));
      },
    });
  }

  icon(b: MapBuilding): string {
    return TYPE_ICON[b.type] ?? 'grid';
  }

  fill(b: MapBuilding): number {
    return b.capacity ? Math.min(100, Math.round((b.heads / b.capacity) * 100)) : 0;
  }

  stateLabel(s: State): string {
    return s === 'RED' ? 'À traiter' : s === 'AMBER' ? 'À surveiller' : 'RAS';
  }
}
