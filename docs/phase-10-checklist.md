# Phase 10 — Tests et stabilisation

## Expo

| Attendu | Constat |
|---------|---------|
| Expo SDK 58 | `expo: ~58.1.3` dans `mobile/package.json` |
| Modules Expo 58 | `expo-sqlite ~58`, `expo-secure-store ~58`, `expo-status-bar ~58` |
| Typecheck mobile | `npx tsc --noEmit` OK |

## Résultats tests backend (USE_SQLITE=True)

| Domaine | Statut |
|---------|--------|
| Isolation multi-fermes | OK |
| Permissions / rôles (approbation gérant) | OK |
| SaaS + licence LIFETIME | OK |
| Élevage (animaux, lots, santé, poids) | OK |
| Stocks / tâches / overdue | OK |
| Achats L2 + facture fournisseur | OK |
| Paiements / trésorerie | OK |
| Sync offline | OK |
| Rapports + PDF facture | OK |
| Suite complète | **37 passed** |

## Build front

| Cible | Statut |
|-------|--------|
| `web` `npm run build` | OK |
| Mobile TypeScript | OK |

## Exports

| Export | Endpoint | Statut |
|--------|----------|--------|
| PDF facture | `/api/reports/invoices/{id}/pdf/` | Testé (header `%PDF`) |
| Rapports JSON | `/api/reports/dashboard/` | Testé |

## Déploiement

Voir [deployment.md](deployment.md) — Postgres via compose, gunicorn Dockerfile, build Angular, Expo 58.

## Corrections appliquées en phase 10

- Doc déploiement + checklist
- Roadmap phase 10
- Installation mise à jour (web/mobile plus « à venir »)
