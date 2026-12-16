# QualiChain · Rapport de reprise des chantiers 02 à 08

Date de reprise · 14 décembre 2026. Branche locale `feature/industrial-referential`.

Le dernier commit au moment de la reprise était `da55a10`. Les migrations 0038 et 0039 et leurs changements de service étaient présents dans l’arborescence de travail. La reprise a conservé ces changements, complété l’approbation séquentielle, puis avancé sur chaque module jusqu’au PPAP.

| Chantier | Réalisations de la reprise | Vérification ciblée | Travaux à poursuivre |
| --- | --- | --- | --- |
| 02 · Référentiel | Versions de travail des spécifications processus liées à l’identité canonique. Vues privées et édition groupée auditée des types d’articles. Jusqu’à deux approbateurs intermédiaires facultatifs et distincts, avec réinitialisation des étapes après correction. | 20 tests référentiel et migration, puis 3 tests tâches et migration historique après 0040. | Imports de nomenclatures, gammes et spécifications. Annotation graphique des plans PDF. Notifications hors application. Traçabilité d’impact pour les usages encore absents du référentiel. |
| 03 · APQP | La fiche du projet présente les révisions rattachées et ouvre leur contexte exact. | 12 tests APQP et référentiel, avec contrôle interprojets et interentreprises. | Dépendances du Gantt, checklists par standard et modèles dont les droits d’usage sont établis. |
| 04 · AMDEC | Caractéristiques issues de la révision rattachée. Étapes limitées au site du projet ou aux processus sans site de cette même révision. | 6 tests AMDEC, revue et export. | Liaison aux opérations des gammes versionnées et bibliothèques et modèles autorisés. |
| 05 · Plan de surveillance | Rattachement au brouillon d’un poste, d’un instrument, d’un étalonnage courant et d’une étude MSA acceptable pour la caractéristique. L’outil réévalue les preuves en consultation. | 3 tests PDS dont un scénario de preuve complète, de poste hors site et d’étalonnage devenu invalide. | Validation du paquet mobile au poste selon D-14 avant publication. Rattachement des données Ppk. |
| 06 · MSA | Résultats de référence indépendants pour les deux méthodes R&R, le kappa, le biais, la linéarité et la stabilité. Calcul de dispersion en un passage après la moyenne. | 7 tests MSA et résultats de référence. | Validation des jeux et seuils client pour les usages qualité. Biais, linéarité et stabilité restent exploratoires. |
| 07 · SPC | Nouvelle carte X̄/S avec paramètres versionnés, points et limites de dispersion, alertes sur les moyennes et provenance complète par sous-groupe. | 8 tests SPC et migration, dont un résultat de référence calculé à la main. | Cartes attributaires, alertes sur la carte des écarts-types et transport des notifications. |
| 08 · PPAP | Création à partir d’une révision approuvée et rattachée au projet, provenance des preuves au bon projet ou site et révision exacte conservée par le PSW. | 8 tests PPAP et compléments. La suite principale a été rejouée avec une preuve MSA et SPC d’un autre site et leur exclusion du dossier a été confirmée. | Matrices et modèles client autorisés. Les preuves libres des éléments manuels et le parcours de partage client restent à compléter. |

Le suivi conserve le détail des résultats, des décisions et des commits. [Suivi du développement](SUIVI-DEVELOPPEMENT.md)

## Migrations et données

- 0038 ajoute le stockage des versions de travail des spécifications processus. 0039 ajoute les vues personnelles. 0040 ajoute les approbateurs intermédiaires avec des valeurs par défaut qui préservent les tâches existantes. 0041 étend les types de carte SPC admis.
- Les tests ont utilisé des bases PGlite déconnectées de la base de travail. La suite de migration historique a vérifié l’application à des données créées avec le schéma antérieur. Une deuxième vérification s’est appuyée sur une base fictive persistante dans `.data/mega-02-chantiers-02-08`.
- Les sauvegardes antérieures et les données d’origine ont été conservées. Les paramètres locaux, les identifiants fictifs et PGlite sont ignorés par Git.

## Vérification générale

- Vitest · 183 tests réussis dans 44 fichiers. Les suites ciblées ci-dessus se recouvrent avec ce total.
- `pnpm typecheck` · tous les workspaces réussis.
- `pnpm build` · build de production Next.js réussi avec cache et données isolés. Une propriété obligatoire a été ajoutée au jeu de test PPAP après la première vérification TypeScript du build.
- Edge sur `localhost:3121` · authentification, ouverture du référentiel et des six modules, lien APQP vers le contexte exact, création d’un dossier PPAP depuis la révision partagée et présence de l’option X̄/S. Aucune erreur JavaScript. La recette utilise Next dev car le mode production bloque les comptes fictifs.
- La recette utilisateur reste à réaliser sur les données représentatives et les règles de l’entreprise. [Guide de recette utilisateur](RECETTE-UTILISATEUR.md)

## Décisions et dépendances avant livraison complète

- Les approbations D-10 et D-11 et le PSW sont des événements applicatifs audités. Demander les modèles, règles et droits d’usage client nécessaires avant une recette normative.
- D-13 conserve l’ordre de phases et les critères du plan sous contrôle de l’entreprise. D-14 conditionne la publication à une validation intégrée du paquet au poste. Le rattachement des preuves métrologiques constitue une étape de ce parcours.
- Les fonctions d’envoi et de scan nécessitent des services externes réels dans un environnement prévu pour leur validation.
- Reprendre en priorité les imports spécialisés du référentiel et les tests d’intégration entre les gammes et l’AMDEC. Le suivi identifie aussi les écarts indépendants qui peuvent avancer pendant la collecte des données client.
