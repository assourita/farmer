# Scénarios plateforme (automatisés)

Catalogue des parcours couverts par `apps/farms/tests/test_platform_scenarios.py`  
et des données créées par `python manage.py seed_demo_platform`.

## Données démo

```bash
cd backend
python manage.py seed_demo_platform
# ou reset propre :
python manage.py seed_demo_platform --reset
```

Comptes (mdp `Ferme2026!`) : `prop.ferme`, `admin.ferme`, `gerant.ferme`, `elevage.ferme`, `vet.ferme`, `magasin.ferme`, `compta.ferme`, `commercial.ferme`, `ouvrier.ferme`, `platform.admin`.

Ferme slug : `ferme-demo`.

## Matrice des scénarios

| ID | Domaine | Acteurs | Objectif |
|----|---------|---------|----------|
| S01 | Auth / ferme | tous | Accès API avec `X-Farm-Id`, isolation |
| S02 | RBAC | chaque rôle | Permissions distinctes (finance, stocks, santé…) |
| S03 | Élevage | élevage, ouvrier | Lister / créer animal, lot |
| S04 | Santé | ouvrier → véto | Observation directe ; acte sensible |
| S05 | Œufs | ouvrier | Collecte du jour sur lot |
| S06 | Stocks | magasinier | Réception / sortie, seuil bas |
| S07 | Achats | ouvrier → gérant | DA → soumission → approbation |
| S08 | Ventes | commercial | Client → devis/commande (si dispo) |
| S09 | Trésorerie | gérant / compta | Comptes caisse lisibles |
| S10 | Personnel | gérant / admin | Fiches, multi-rôles, présences |
| S11 | Tâches | élevage / véto | Liste tâches ouvertes assignées |
| S12 | Rapports | gérant / propriétaire | Dashboard / période |
| S13 | Équipe | admin / propriétaire | Liste rôles ferme |
| S14 | Sync | ouvrier | Endpoint sync push/pull basique |

## Lancer les tests

```bash
cd backend
python -m pytest apps/farms/tests/test_platform_scenarios.py -q
# suite complète :
python -m pytest -q
```

Statut : **15/15** scénarios S01–S14 verts (API).
