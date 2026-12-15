# QualiChain · Rapport de vérification des chantiers 02 à 08

La chaîne industrielle a été exécutée dans Edge sur un build de production local. Le scénario fictif MEGA a lié la gamme à une PFMEA approuvée, vérifié le plan de surveillance contre les preuves MSA et SPC, puis produit un dossier PPAP avec justificatif exact et signature applicative. **La clôture définitive reste ouverte.** La [matrice des 56 exigences](MATRICE-CONFORMITE-CDC.md) conserve 21 lignes partielles, dont 19 obligatoires. Le [guide de recette](RECETTE-UTILISATEUR.md) fournit les commandes Windows et une procédure reproductible.

## Réalisations vérifiées

| Chantier | Fonctionnement et preuves |
| --- | --- |
| 02 · Référentiel | Les nomenclatures conservent le sous-ensemble et sa version figée. L’import Excel et CSV charge les opérations, transitions et spécifications dans des brouillons identifiés par leurs codes. Edge a confirmé les imports et la persistance, puis vérifié que la gamme figée est intacte. L’éditeur PDF a été éprouvé sur une deuxième page tournée avec zoom, création, déplacement rechargé et retrait. |
| 03 · APQP | Les projets sont initialisés depuis des modèles versionnés. Le planning affiche les phases, les préalables des livrables et les tâches rattachées que l’utilisateur peut lire. Les tests couvrent les cycles, les créations de versions concurrentes et le passage de Stop à Go sous réserves. La fiche expose les symboles et exigences exactes de la révision ainsi que les classifications du client choisi. |
| 04 · AMDEC | La PFMEA du scénario a repris les opérations de la gamme exacte et un contrôle de la caractéristique canonique. Un compte Qualité distinct du soumetteur a approuvé la version. Les suites AMDEC vérifient le cycle, la recotation et les exports génériques de versions approuvées. |
| 05 · Plan de surveillance | Le plan généré garde la PFMEA, l’opération, la caractéristique, le poste et les preuves exactes. Les rapports PDF/XLSX de travail et le paquet JSON ont été lus depuis le build de production. Les tests couvrent les preuves MSA, l’étalonnage et les refus hors périmètre. D-14 bloque la publication. |
| 06 · MSA | Le scénario a enregistré un étalonnage et une étude attributaire approuvée par un second compte. Un rejet bloque l’usage métrologique. Les rapports et graphiques exposent les résultats figés, leurs règles et la décision. Les suites de calcul couvrent des valeurs de référence indépendantes et des cas indéterminés. |
| 07 · SPC | Sept familles de cartes sont disponibles. Les imports CSV sont atomiques et idempotents. Le Ppk de l’échantillon fictif est lié au paquet PDS sur les mêmes limites de spécification et le même instrument. Les tests couvrent la dispersion, l’histogramme, les rapports et le refus de clôture avant vérification. |
| 08 · PPAP | Edge a affiché les 18 éléments, relié la pièce privée à la révision A et signé le PSW. L’archive contient les PDF/XLSX, le manifeste et la pièce binaire vérifiée par empreinte. Une MSA obligatoire sans revue bloque la signature. L’archive et l’interface indiquent que l’admissibilité industrielle reste à évaluer. Les refus avant signature, par un opérateur et depuis l’entreprise témoin ont été vérifiés. |

## Vérifications et environnement

- La suite générale du lot `ce6e16e` a réussi avec **192 tests dans 46 fichiers**. Les suites ciblées APQP, SPC et référentiel ont également réussi avec **23 tests**. TypeScript a réussi sur les sept workspaces et Biome a contrôlé 381 fichiers dans une copie locale aux fins de ligne LF. Le build Next.js de production et `pnpm install --frozen-lockfile` ont réussi.
- Le test de migration a repris une base historique au niveau `879c244`, restauré une sauvegarde isolée, appliqué les migrations jusqu’à 0048 et rejoué l’opération. Les tests ont contrôlé les données d’origine et les liens ajoutés. Le dernier scénario Edge utilise `.data/mega-02-prod-cloture-web-2`, créée à neuf avec les commandes du guide. La base isolée `.data/mega-02-prod-cloture` a servi à la recette de l’éditeur PDF.
- Edge a aussi vérifié, sur le dernier jeu, la création d’un modèle APQP, la création d’une tâche liée au planning, l’affichage des références exactes avec l’administration, le CSV SPC et la clôture après vérification. Le processus utilise uniquement le port 3122. Les accès aux bases habituelles et à localhost:3001 restent indépendants.
- Les sauvegardes historiques existantes sont dans `.data/backups/chantier-02-b-20261213-233007` et `.data/backups/chantier-02-final-20261214-012111`. Les scripts de recette créent un nouveau dossier par exécution. Les bases habituelles ont été préservées.
- Les secrets, pièces, fichiers de messagerie locale et données de recette sont ignorés par Git. Les comptes utilisés en production locale sont des comptes synthétiques autorisés dans une base exclusive. Les mots de passe et l’`AUTH_SECRET` sont générés lors de la création.
- Branche locale `feature/industrial-referential`. Les derniers lots de code sont `951edfe` pour la revue MSA, le planning, les rapports et l’archive PPAP, et `ce6e16e` pour les références APQP et la vérification SPC. Aucun envoi vers GitHub.

## Exigences encore ouvertes

La recette exécutée prouve le fil rouge sur les cas contrôlés. Les lignes partielles de la [matrice](MATRICE-CONFORMITE-CDC.md) restent ouvertes. Le suivi décrit précisément les derniers lots, notamment les compléments transversaux et les parcours dont l’approbation ou la couverture navigateur restent à vérifier.

- Des documents et matrices officiels PPAP, FAI, APQP et AMDEC ont besoin des exemplaires autorisés et des contenus client. Les formats génériques livrés sont utilisables sur les données fictives.
- Les règles et résultats qui servent à une décision industrielle exigent des jeux et seuils de référence validés par le client. Les indices SPC affichés et les études exploratoires conservent leur qualification.
- La publication du PDS dépend de la vérification du paquet sur un appareil, des affectations au poste et du parcours mobile prévu en D-14. Le chantier 09 reste hors de cette intervention.
- Le PSW et les approbations web sont des décisions applicatives auditées. Une signature qualifiée exigerait un dispositif et un cadre autorisés.
- APQP doit encore gérer les dépendances directes entre tâches et le responsable des réserves par jalon. Les liens actuels concernent les livrables et la vue du planning.
- AMDEC doit encore catégoriser ses bibliothèques par famille et terminer la recette DFMEA et PFMEA en sept étapes.
- Pour le PDS, la revue formelle web et l’usage métrologique des caractéristiques partagées entre plusieurs projets restent à couvrir. Les services MSA et SPC déduisent aujourd’hui ce projet du rattachement historique de la révision dans plusieurs parcours.
- MSA conserve une saisie structurée à préparer pour les études R&R. SPC trace les auteurs, mais exige encore une affectation de responsable ainsi qu’une diffusion de la boîte d’envoi.
- PPAP doit encore relier la matrice et les exigences client versionnées avec un accès externe nominatif et révoquable. Le partage testé vise actuellement les membres autorisés.
- Le référentiel doit étendre les échanges aux rattachements d’opération et aux versions indépendantes de spécification processus. La couverture des impacts, de l’audit et des non-conformités entre les modules ainsi que la recette bilingue exhaustive restent ouvertes.

La recette utilisateur part d’un nouveau dossier de données. Elle peut reprendre les imports, les refus et le scénario PPAP sans utiliser le dossier déjà signé par la recette technique. [Guide de recette Windows](RECETTE-UTILISATEUR.md)
