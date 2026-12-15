# Enrichir, compléter et ordonner pages & fonctionnalités

Méthode pour faire évoluer chaque écran sans chaos : **priorité métier → parcours utilisateur → profondeur UI → qualité**.

## 1. Ordre de priorité (quoi d’abord)

Ordre CDC / usage quotidien ferme familiale :

| Rang | Module | Pourquoi |
|------|--------|----------|
| 1 | Auth + ferme active | Sans `X-Farm-Id`, rien ne marche |
| 2 | Tableau de bord | Pilotage du jour (alertes, soldes, tâches) |
| 3 | Animaux / lots / santé | Cœur élevage |
| 4 | Stocks + mouvements | Consommation terrain |
| 5 | Tâches + personnel | Organisation quotidienne |
| 6 | Achats (demande → approbation gérant) | Flux critique, seul le gérant approuve |
| 7 | Ventes / livraisons / factures | Cycle commercial |
| 8 | Paiements / trésorerie | Finance après le commercial |
| 9 | Rapports / PDF | Lecture consolidée |
| 10 | Sync mobile / outbox | Terrain offline |
| 11 | Installations / audit / SaaS admin | Secondaires ou admin |

Ne pas enrichir un module bas de liste tant que le parcours du rang supérieur n’est pas **utilisable de bout en bout**.

## 2. Structure standard d’une page (web)

Chaque page suit le même squelette :

1. **En-tête** — titre métier + une phrase d’intention
2. **Actions primaires** — 1–2 CTA max (Créer, Approuver, Exporter)
3. **Filtres** — recherche, statut, période (pas tout d’un coup)
4. **Liste / tableau** — colonnes utiles au métier, pas dump API
5. **Détail** — panneau ou route `/…/:id` (édition, historique, documents liés)
6. **États** — chargement, vide, erreur, droits insuffisants

Mobile : même logique, mais **liste → détail → action**, et **jamais** d’approbation financière offline.

## 3. Niveaux de complétion par fonctionnalité

Pour chaque feature, viser ces paliers dans l’ordre :

| Niveau | Contenu | Exemple Achats |
|--------|---------|----------------|
| L0 MVP | Liste + création minimale | Demande + submit |
| L1 Flux | Transitions de statut + droits | Approve / reject gérant |
| L2 Liens | Documents liés distincts | Demande → commande → réception → facture |
| L3 UX | Filtres, totaux, alertes | En attente, montants FCFA |
| L4 Docs | PDF / export / impression | PDF facture |
| L5 Analytics | Rapport agrégé | `/api/reports/commercial/` |

Règle : **ne pas sauter L1** pour faire du L4 cosmétique.

## 4. Comment enrichir une page existante

Checklist courte à chaque itération :

- [ ] Colonnes / champs manquants du CDC (FR, FCFA, dates locales)
- [ ] Actions selon **rôle** (employé vs gérant)
- [ ] Navigation vers l’entité suivante du flux
- [ ] Validation côté UI alignée API (messages d’erreur lisibles)
- [ ] Empty state avec CTA (« Créer le premier animal »)
- [ ] Tests API du parcours critique déjà verts

### Exemples concrets (état actuel → prochain pas)

| Page | Aujourd’hui | Enrichissement suivant |
|------|-------------|------------------------|
| Dashboard | **Branché** `/api/reports/dashboard/` + listes actionnables | Graphiques période, widgets personnalisables |
| Animaux | Liste + **fiche détail** (poids, santé, mouvements, archive) | Photo, pedigree libellés, courbe poids |
| Santé | **Page dédiée** actes + rappels + filtres | Coût cumulé, calendrier vaccinal |
| Lots | Création + événements effectif + **clôture** | Composition animaux individuels, transfert |
| Stocks | Liste + alertes + **mouvements + historique** | Transferts entre lieux, valorisation FIFO |
| Partenaires | CRUD + **soldes créances/dettes** | Contacts, historique docs liés |
| Achats | **L2** demande → commande → réception → facture | Paiement fournisseur + filtres période |
| Ventes | **L2** devis → commande → livraison → **facture** | Paiement client depuis vente |
| Factures | Liste + PDF + **payer** (partiel/total) | Encaissement client rapide, rappels échéance |
| Trésorerie | Comptes + **mouvements + transferts + journal** | Rapprochement Mobile Money |
| Tâches | Création + assignation + filtres + statuts | Lien animal/lot, checklist récurrence |
| Rapports | Bundle 4 blocs | Filtres période, export CSV, graphiques |
| Mobile | Auth, animaux, tâches, outbox | Brouillon achat, lecture seule finance |

## 5. Ordonner la navigation (IA / menus)

Regrouper par **intention**, pas par table SQL :

- **Pilotage** — Dashboard, Rapports
- **Élevage** — Animaux, Lots, Santé, Installations
- **Exploitation** — Stocks, Tâches, Personnel
- **Commercial** — Partenaires, Achats, Ventes, Livraisons, Factures
- **Finance** — Paiements, Trésorerie *(gérant)*
- **Système** — Sync / Outbox (mobile), Abonnement, Audit

Sur mobile : Accueil → Animaux, Santé (hors ligne), Tâches, Achats brouillon, Sync.

## 6. Cadence recommandée

1. Choisir **un module** (ex. Achats L2)
2. Compléter API + tests
3. Enrichir **une** page web
4. Si terrain : écran mobile offline-safe
5. Mettre à jour roadmap + ce fichier

Éviter de retoucher 8 pages en parallèle : la dette UX devient illisible.

## 7. Phase 10 (stabilisation)

Avant d’enrichir davantage : suite pytest verte, build web OK, Expo 58, checklist [phase-10-checklist.md](phase-10-checklist.md), déploiement [deployment.md](deployment.md).

## 8. Critères « page terminée »

Une page est considérée complète quand :

- le parcours métier principal fonctionne avec données réelles
- les rôles sont respectés (surtout approbation gérant)
- les montants sont en FCFA et les libellés en français
- les documents liés restent distincts (pas de fusion demande/facture)
- un test automatisé couvre le happy path API
- l’état vide et l’erreur réseau sont gérés
