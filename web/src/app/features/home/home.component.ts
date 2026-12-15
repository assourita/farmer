import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgFor, NgIf } from '@angular/common';
import { AuthService } from '../../core/auth.service';
import { IconComponent } from '../../shared';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [RouterLink, NgFor, NgIf, IconComponent],
  templateUrl: './home.component.html',
  styleUrl: './home.component.scss',
})
export class HomeComponent {
  readonly auth = inject(AuthService);

  readonly modules = [
    {
      icon: 'paw-print',
      title: 'Élevage',
      text: 'Animaux, lots, santé vétérinaire, mouvements et suivi individuel.',
    },
    {
      icon: 'package',
      title: 'Exploitation',
      text: 'Stocks, seuils d’alerte, tâches terrain et personnel.',
    },
    {
      icon: 'shopping-cart',
      title: 'Commercial',
      text: 'Partenaires, achats, ventes, livraisons, factures et paiements.',
    },
    {
      icon: 'wallet',
      title: 'Trésorerie',
      text: 'Caisse, banque, Mobile Money, dettes et créances en FCFA.',
    },
    {
      icon: 'bar-chart-3',
      title: 'Pilotage',
      text: 'Tableau de bord, alertes sanitaires et rapports d’exploitation.',
    },
    {
      icon: 'clipboard-list',
      title: 'Mobile terrain',
      text: 'Saisie hors ligne, synchronisation et file d’opérations.',
    },
  ];
}
