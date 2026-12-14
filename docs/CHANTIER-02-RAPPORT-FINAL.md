# QualiChain — Rapport du chantier 02

Branche locale `feature/industrial-referential`. Reprise au commit `b72b063` avec la spécification 02-H en cours dans le répertoire de travail. Les lots 02-A à 02-G ont été repris depuis le suivi et leurs commits.

| Lot | État | Périmètre livré et reste à faire |
| --- | --- | --- |
| 02-A | Livré · `879c244` | Diagnostic ciblé et délégation des équipes projet. Les tests de gouvernance couvrent les droits effectifs et les appels directs. |
| 02-B | Livré · `927fd60` | Identités article et caractéristique, spécifications exactes, contextes et périodes d’applicabilité audités. |
| 02-C | Livré techniquement · `c628893` | Navigation, tableaux et fiches du référentiel, interfaces FR/EN selon le périmètre. Le correctif de rattachement hérité de 0027 récupère les contextes cohérents. Une association de site héritée ne donne pas de droit de partage. |
| 02-D | Partiel · `ad965d2` | Tiers, références client/fournisseur, familles et exigences versionnées. Intégration des conventions client dans les modèles Core Tools à compléter. |
| 02-E | Livré pour les nomenclatures canoniques · `73ba442` | Version gelée, lignes modifiables en brouillon, sous-ensemble épinglé, arborescence, usages inverses, contrôle des cycles et de la concurrence. Rapprochement des imports CSV historiques à poursuivre. |
| 02-F | Partiel · `c42d4e9` | Bibliothèque privée, pièces versionnées, revue qualité distincte, intégrité SHA-256, repères sur PDF dérivé, liens vers les objets. Analyse antivirus externe et aperçu natif CAO ou bureautique à compléter. |
| 02-G | Partiel · `b72b063` | Hiérarchie site/atelier/poste, moyens et instruments MSA, gammes et opérations versionnées, transitions relationnelles, liens et gel. Éditeur graphique avancé, QR et qualification assistée à compléter. |
| 02-H | Partiel · `0e1af7e` | Modes de spécification, limites calculées, unités et dimensions, sources exactes, influences produit/processus et historique. La succession indépendante d’une révision produit et le classement par client sont à compléter. |
| 02-I | Partiel · `b68c903` | XLSX/CSV pour articles et tiers, choix de feuille, mapping, contrôle par ligne, confirmation atomique, anti-rejeu, historique et exports XLSX. Import des autres catégories, exports PDF, édition en masse et vues enregistrées à compléter. |
| 02-J | Partiel · `1d04db1` | « Mon travail », tâches par projet, agrégation des livrables APQP et actions AMDEC, soumission, vérification facultative, approbation distincte, justification et historique. Configurations multiniveaux, notifications e-mail et projets APQP en brouillon partiel à compléter. |
| 02-K | Partiel · `43950d5` | Passeport article, analyse d’impact par référence exacte, règles consultatives et décision humaine. Réutilisation d’une révision approuvée et explicitement liée dans la création AMDEC avec permission. Intégration d’écriture complète des autres Core Tools, comparaison d’autres objets, et règles client de gravité/capabilité à compléter. |
| 02-L | Recette locale exécutée | Jeu MEGA INDUSTRIES, seconde organisation fictive, recette Edge et rapport de reprise. |

## Données et migrations

La sauvegarde fermée `.data/backups/chantier-02-final-20261214-012111/pglite` correspond au dossier source `.data/chantier-02-b-restauration-finale`. Les 1 568 fichiers ont de nouveau été comparés par SHA-256. Le dossier de pièces de la source désignée était absent et la table des pièces était vide. La base habituelle et la source ont été préservées.

Les migrations 0027 à 0034 ont été appliquées sur `.data/chantier-02-final-recette`. Chaque étape a été rejouée. La comparaison avant/après a inclus 5 organisations, 11 utilisateurs, 3 sites, 2 projets, 8 appartenances, 6 affectations, 1 article, 1 révision, 1 caractéristique et 151 événements d’audit. Le test de restauration historique utilise en complément de vraies références de base de données AMDEC, PDS, MSA, SPC, PPAP/FAI et mobile. Il compare leurs instantanés avant et après l’application des migrations.

| Migration | Modification additive |
| --- | --- |
| 0026 | Identités, versions et applicabilité. Elle était déjà présente à la reprise. |
| 0027–0030 | Tiers et articles, reprise des contextes historiques, nomenclatures, documents, gammes et ressources. |
| 0031 | Modes, unités, sources de spécification et relations d’influence. |
| 0032 | Aperçus et confirmations d’import persistés par organisation et importateur. |
| 0033 | Tâches projet et événements d’étape immuables. |
| 0034 | Décisions d’impact immuables, liées à deux spécifications et à la tâche éventuelle. |

## Parcours, accès et exigences vérifiées

- Un administrateur doté de `reference:define` peut créer les données et confirmer un import de son organisation. La consultation du catalogue global utilise `reference:read`. L’historique et l’analyse utilisent `reference:history` et les droits du module avant d’afficher chaque usage. La réutilisation d’une révision produit nouvelle dans une AMDEC exige `reference:reuse`, `fmea:manage` et un rattachement explicite dans un projet autorisé.
- Le gestionnaire APQP affecte une tâche à des membres actifs du projet. Les décisions du préparateur, du vérificateur éventuel et de l’approbateur sont vérifiées côté serveur. Les preuves historiques et les portes D-10 à D-14 restent soumises à leurs services métier.
- TRA-01 et APQP-04 ont été enrichies pour le référentiel et ses usages contextualisés. Les décisions et snapshots exacts renforcent TRA-03/04/05 et CA-04/09 pour les parcours concernés. TRA-08 reste partielle. Les preuves Core Tools et les exigences de publication conservent la couverture décrite dans le plan d’implémentation.
- Les tests d’acceptation ont exercé la restauration et les UUID historiques, les versions figées, le cycle de nomenclature, le PDF dérivé, les conversions, la version de spécification, la validation XLSX et CSV, le retour arrière concurrent de l’import, l’affectation et la séparation des décisions, ainsi que l’isolement des usages d’impact par organisation et projet.

## Vérifications finales

- Suite complète Vitest, 43 fichiers et 174 tests réussis, dont les suites APQP, AMDEC, PDS, MSA, SPC, PPAP et mobile.
- Vérification TypeScript avec `pnpm typecheck`, tous les workspaces réussis. Biome, 339 fichiers contrôlés sur une copie locale normalisée en LF pour isoler les fins de ligne Windows. Après les corrections de format, de chaînage optionnel et de type du test AMDEC, six tests ciblés référentiel, import et documentation ont été relancés avec succès.
- Build standard `pnpm build` réussi avec Turbopack et 54 pages générées. Routes de référence, d’import, de tâches et d’impact présentes.
- Edge piloté par Playwright sur le jeu MEGA en développement, sept profils. Parcours passeport et impact, langues, import XLSX, conversion d’unités, phases de la tâche et accès aux données par site et organisation vérifiés. Le helper navigateur intégré échouait au démarrage. Edge a reçu le PDF annoté authentifié. Le cadre PDF natif restait gris dans la capture sans fenêtre. Le repère et le contenu ont été contrôlés sur le rendu Poppler du PDF servi.
- Edge en production sur une base séparée, avec un compte fictif hors démo passé par l’inscription, la vérification locale de l’e-mail, l’activation administrative et la configuration. Connexion, référentiel, « Mon travail », export XLSX et refus anonyme vérifiés sur le build standard.
- Le code et les migrations ont été vérifiés avec PGlite. La validation d’un PostgreSQL managé reste ouverte.

`localhost:3001` répond sur l’instance de production liée à la copie restaurée. La recette MEGA de développement est disponible sur `localhost:3117`. Les mots de passe de recette et les courriels locaux restent dans `.data`, ignoré par Git.

Le jeu MEGA INDUSTRIES, les emplacements de données et le parcours à suivre sont décrits dans [la recette utilisateur](CHANTIER-02-RECETTE-UTILISATEUR.md).
