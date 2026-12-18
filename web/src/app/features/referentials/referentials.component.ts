import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NgFor, NgIf } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError } from 'rxjs/operators';
import { FarmApiService } from '../../core/farm-api.service';
import { FacilityBuilding } from '../../core/models';
import { IconComponent, PageHeaderComponent } from '../../shared';
import { LabelPipe } from '../../shared/label.pipe';

type Tab = 'buildings' | 'species';

/** Référentiels de l’admin : installations et espèces (maquettes admin/installations, admin/especes). */
@Component({
  selector: 'app-referentials',
  standalone: true,
  imports: [NgIf, NgFor, IconComponent, PageHeaderComponent, LabelPipe],
  templateUrl: './referentials.component.html',
})
export class ReferentialsComponent implements OnInit {
  private readonly api = inject(FarmApiService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly tab = signal<Tab>('buildings');
  readonly loading = signal(true);
  readonly message = signal('');
  readonly buildings = signal<FacilityBuilding[]>([]);
  readonly species = signal<Array<{ id: string; code: string; name: string }>>([]);

  ngOnInit(): void {
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((q) => this.tab.set(q.get('tab') === 'species' ? 'species' : 'buildings'));
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    forkJoin({
      buildings: this.api
        .listBuildings()
        .pipe(catchError(() => of({ results: [] as FacilityBuilding[] }))),
      species: this.api.listSpecies().pipe(catchError(() => of([]))),
    }).subscribe((res) => {
      this.buildings.set(res.buildings.results || []);
      const sp = res.species as unknown;
      this.species.set(
        Array.isArray(sp) ? sp : ((sp as { results?: never[] })?.results ?? [])
      );
      this.loading.set(false);
    });
  }

  setTab(t: Tab): void {
    void this.router.navigate([], { queryParams: { tab: t }, replaceUrl: true });
  }

  seedSpecies(): void {
    this.api.seedSpecies().subscribe({
      next: () => {
        this.message.set('Espèces standard chargées.');
        this.reload();
      },
      error: () => this.message.set('Chargement des espèces impossible.'),
    });
  }
}
