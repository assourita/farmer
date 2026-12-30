# Règles officielles de fonctionnement — FARM MANAGER

Décisions retenues (cahier des charges + permissions Django).

## 1. Propriétaire et gérant

- Trois **rôles** : `OWNER` (supervision + **approbation financière**), `FARM_MANAGER` (gestion quotidienne, prépare) et `COURIER` (livraisons).
- **Cumul autorisé** sur le même compte (ex. propriétaire aussi gérant).
- Seul le propriétaire (`OWNER`) peut approuver achats, dépenses et engagements.

## 2. Gestion d’équipe

- Chaque responsable peut gérer son équipe via `Employee.reports_to`.
- Permission `team.manage` : affecter des tâches aux **subordonnés**.
- Permission `tasks.manage` : affectation à l’échelle de la ferme (gérant).

## 3. Paiements

| Opération | Qui |
|-----------|-----|
| Autoriser un engagement / facture fournisseur | **Propriétaire** |
| Enregistrer un paiement sur facture déjà autorisée | **Gérant** (`payments.record`) |
| Avance / remboursement / décaissement hors facture (y compris sortie manuelle de trésorerie) | Demande du **gérant**, accord du **propriétaire** |
| Encaissement client | **Gérant**, ou clôture d’une livraison du coursier |

API : `POST /api/payments/invoices/:id/authorize/` puis `…/pay/`.

## 4. Rapports des employés

- Les employés n’ont pas de compte : leurs messages WhatsApp sont collés dans le **journal** par le gérant.
- Statuts : à vérifier, validé, corrigé ; le texte précédent est conservé.
- Une ligne reportée dans les œufs ou le lait est cochée automatiquement.

## 5. Cumul de rôles

- Un membership = plusieurs rôles (`roles` M2M) ; permissions = **union**.
- L’approbation financière reste conditionnée à la présence du rôle `OWNER`.

## 6. Traçabilité

- Toute action sensible passe par `AuditLog` (`user`, date, old/new, motif).
- Lecture : `GET /api/audit/logs/` (`audit.view`).
