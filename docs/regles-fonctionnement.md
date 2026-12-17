# Règles officielles de fonctionnement — FARM MANAGER

Décisions retenues (cahier des charges + permissions Django).

## 1. Propriétaire et gérant

- Deux **rôles distincts** : `OWNER` (supervision / consultation) et `FARM_MANAGER` (opérations + **approbation financière**).
- **Cumul autorisé** sur le même compte (ex. propriétaire aussi gérant).
- Seul le gérant (`FARM_MANAGER`) peut approuver achats, dépenses et engagements.

## 2. Gestion d’équipe

- Chaque responsable peut gérer son équipe via `Employee.reports_to`.
- Permission `team.manage` : affecter des tâches aux **subordonnés**.
- Permission `tasks.manage` : affectation à l’échelle de la ferme (gérant).

## 3. Paiements

| Opération | Qui |
|-----------|-----|
| Autoriser un engagement / facture fournisseur | **Gérant** |
| Enregistrer un paiement sur facture déjà autorisée (ou achat approuvé) | **Comptable** (`payments.record`) |
| Avance / remboursement / décaissement hors facture (y compris sortie manuelle de trésorerie) | **Gérant** |
| Encaissement client | Comptable / commercial selon permissions |

API : `POST /api/payments/invoices/:id/authorize/` puis `…/pay/`.

## 4. Observations ouvriers

- Type `OBSERVATION` : saisie **directe** (validée immédiatement), y compris hors ligne.
- Actes sensibles (maladie, traitement, vaccination, etc.) : **PENDING** jusqu’à validation (`health.validate` / `health.manage`).
- Permission `health.report` pour les ouvriers.

## 5. Cumul de rôles

- Un membership = plusieurs rôles (`roles` M2M) ; permissions = **union**.
- L’approbation financière reste conditionnée à la présence du rôle `FARM_MANAGER`.

## 6. Traçabilité

- Toute action sensible passe par `AuditLog` (`user`, date, old/new, motif).
- Lecture : `GET /api/audit/logs/` (`audit.view`).
