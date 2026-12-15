# ADR 0002 — Licence LIFETIME vs abonnements

## Contexte

La ferme familiale bénéficie d’un paiement unique permanent. Les autres fermes souscrivent à des formules configurables.

## Décision

- Entités distinctes : `SubscriptionPlan`, `Subscription`, `License`, `SubscriptionPayment`.
- `License.LIFETIME` : `ends_at = null`, jamais soumise aux règles de suspension d’abonnement.
- Les tarifs des plans vivent en base (`price_xof`) et sont modifiables via l’admin SaaS.
- `Farm.has_lifetime_license` est un cache dénormalisé synchronisé à l’enregistrement de la licence.
- L’admin plateforme (`is_platform_admin`) gère plans/licences/paiements ; il n’obtient pas l’accès métier aux données de ferme.

## Conséquences

- `refresh_subscription_status` ignore les fermes LIFETIME.
- Impossible de créer / suspendre un abonnement commercial sur une ferme LIFETIME.
- Initialisation via `python manage.py bootstrap_saas`.
