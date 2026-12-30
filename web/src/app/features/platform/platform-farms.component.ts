import { Component, OnInit, inject, signal } from '@angular/core';
import { NgFor, NgIf } from '@angular/common';
import { RouterLink } from '@angular/router';
import { PlatformApiService, PlatformFarm } from '../../core/platform-api.service';
import { LabelPipe } from '../../shared/label.pipe';

@Component({
  selector: 'app-platform-farms',
  standalone: true,
  imports: [LabelPipe, NgIf, NgFor, RouterLink],
  templateUrl: './platform-farms.component.html',
  styleUrls: ['./platform-pages.scss'],
})
export class PlatformFarmsComponent implements OnInit {
  private readonly api = inject(PlatformApiService);

  readonly loading = signal(true);
  readonly error = signal('');
  readonly msg = signal('');
  readonly farms = signal<PlatformFarm[]>([]);
  readonly busyId = signal<string | null>(null);

  ngOnInit(): void {
    this.reload();
  }

  reload(): void {
    this.loading.set(true);
    this.error.set('');
    this.api.listFarms().subscribe({
      next: (farms) => {
        this.farms.set(farms);
        this.loading.set(false);
      },
      error: () => {
        this.error.set('Impossible de charger les fermes.');
        this.loading.set(false);
      },
    });
  }

  setStatus(farm: PlatformFarm, status: string): void {
    this.busyId.set(farm.id);
    this.msg.set('');
    this.api.patchFarmStatus(farm.id, status).subscribe({
      next: (updated) => {
        this.farms.update((list) =>
          list.map((f) => (f.id === updated.id ? { ...f, ...updated } : f))
        );
        this.msg.set(`${updated.name} : ${updated.status === 'ACTIVE' ? 'accès rétabli' : 'accès suspendu, consultation seule'}.`);
        this.busyId.set(null);
      },
      error: () => {
        this.error.set('Échec du changement de statut.');
        this.busyId.set(null);
      },
    });
  }
}
