# Espaces & menus par rôle (strict)

Le menu latéral est **piloté par le rôle principal**, pas par une union de permissions « tout voir ».

| Rôle | Compte | Espace — flux du jour |
|------|--------|------------------------|
| Employé | `ouvrier.ferme` | Ses tâches, observations, besoin matériel |
| Resp. élevage | `elevage.ferme` | Tâches équipe, pesée, lots/événements, animal, demandes |
| Vétérinaire | `vet.ferme` | Actes, validations, rappels, tâches, besoin médical |
| Magasinier | `magasin.ferme` | Articles, mouvements, réceptions, réappro stock bas |
| Commercial | `commercial.ferme` | Clients, devis→commande→livraison→facture, PDF |
| Comptable | `compta.ferme` | Encaissements libres / décaissements autorisés, soldes |
| Gérant | `gerant.ferme` | Alertes, approbations, commandes, autoriser paiements |
| Admin | `admin.ferme` | Comptes, rôles, fiches RH, filtres, SaaS |
| Propriétaire | `prop.ferme` | Supervision lecture seule (KPIs, factures PDF, trésorerie) |

Mot de passe démo : `Ferme2026!` — voir `comptes-demo.md`.

Les formulaires hors permission sont masqués ; les routes hors périmètre redirigent vers l’espace du rôle.
