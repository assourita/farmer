# Maquettes visuelles FARM MANAGER

- `landing.html` : landing page (ouvrir dans un navigateur ; s'adapte au mobile en réduisant la fenêtre).
- `mobile.html` : planche des 12 écrans de l'application mobile. Ajouter `#gerant`, `#oeufs`, etc. à l'adresse pour n'afficher qu'un écran.
- `png/` : images exportées (landing desktop 1440 px, landing mobile 390 px, planche mobile, un PNG par écran).

Fichiers autonomes (CSS et icônes intégrés). Les tarifs affichés sont des exemples.
- `espaces-roles.html` : accueil + sidebar ouverte des 9 rôles (ajouter `#gerant` ou `#gerant-menu` à l'adresse pour un seul écran). Images dans `png/espaces/` et `png/espaces-roles-planche.png`.
- `gerant.html` : les 16 écrans du gérant (`#approbations`, `#tresorerie`…). Images dans `png/gerant/` et `png/gerant-planche.png`.
- `roles-<rôle>.html` : tous les écrans de chaque rôle (proprietaire, admin, elevage, veterinaire, magasinier, comptable, commercial, employe). Images dans `png/<rôle>/` et `png/<rôle>-planche.png`.
- `web/<rôle>.html` : écrans de l'application web pour chaque rôle (1440 × 900). Images dans `web/png/<rôle>/` et `web/png/<rôle>-planche.png`.
