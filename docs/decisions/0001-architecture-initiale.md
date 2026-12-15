# ADR 0001 — Architecture initiale

## Contexte

FARM MANAGER est un ERP élevage SaaS multi-fermes (Mali, FCFA). Le cahier des charges impose un monolithe modulaire Django, une app Angular, une app React Native/Expo, et une isolation stricte par ferme.

## Décision

- Monorepo `backend/` + `web/` + `mobile/` + `docs/`.
- Backend : Django 5 + DRF + SimpleJWT + PostgreSQL + OpenAPI (drf-spectacular).
- Isolation initiale : base partagée avec `farm_id` et vérifications d’appartenance côté serveur.
- Rôles métier dans `apps.permissions` ; règle dure : seul `FARM_MANAGER` peut approuver financièrement.
- Admin SaaS (`is_platform_admin`) distinct de l’admin de ferme ; pas d’accès automatique aux données métier.
- SQLite autorisé uniquement pour smoke tests locaux (`USE_SQLITE=True`).

## Conséquences

- Évolution possible vers un partitioning plus fort sans réécriture métier.
- Les modules métier (élevage, commercial, finance) s’ajoutent comme apps Django sous `backend/apps/`.
- Les clients web/mobile consomment la même API ; le header `X-Farm-Id` sélectionne la ferme active parmi les appartenances.
