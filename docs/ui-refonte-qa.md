# QA — Refonte UI/UX FARM MANAGER

Date : 2026-12-12

## Builds

| Cible | Résultat |
|-------|----------|
| `web` `npm run build` | OK (warnings optionnels chaînage `?.`) |
| `mobile` `npx tsc --noEmit` | OK |
| Smoke proxy login + `localhost:4200` | HTTP 200 |

## Smoke manuel recommandé

1. Web `http://localhost:4200` — login `gerant_familial` / `ChangeMe123!`
2. Sidebar collapse + navigation groupes
3. Recherche globale (≥2 caractères) animaux / partenaires / stocks
4. Cloche notifications (rappels + achats pending)
5. Dashboard : KPIs, donut espèces, tâches, commercial
6. Une action gérant (approuver achat ou payer facture)
7. Mobile : bottom tabs Accueil / Animaux / Tâches / Rapports / Plus
8. Sync : badge « Synchronisé » uniquement si `pending === 0`

## Anomalies restantes (connues)

- Pas de pagination globale sur les listes web (première page API).
- Changement de ferme : reload page (simple, fiable).
- Mobile : pas de mise à jour optimiste du cache tâches après création.
- Mobile : `refresh_token` stocké mais non rafraîchi automatiquement.
- Modules sans API (Reproduction, Alimentation, Production) absents du menu (volontaire).
- Installations / Catalogue backend présents mais pas encore branchés UI web.
- Icônes web : subset SVG local (pas `@lucide/angular` — conflit de versions).
- Budget style shell élargi à 8/16 kB.

## Non-régression métier

- Approbation financière gérant inchangée.
- Sync offline : 5 types d’opérations conservés, pas d’approbation finance offline.
- PDF factures et flux ventes/achats préservés.
