# QualiChain · Rapport de clôture technique web 02 à 08

## Actualisation web du 16 décembre 2026

Les 56 lignes de la [matrice](MATRICE-CONFORMITE-CDC.md) incluent désormais le tableau de bord TRA-07 dans la recette web. **40 mécanismes sont couverts** dans les limites indiquées par ligne. Deux dépendent des modèles autorisés (AMD-07 et PPAP-04), PDS-05 reste volontairement verrouillé par D-14 et 13 concernent les appareils ou la V2. Cette répartition est une synthèse des preuves techniques cumulées. Elle ne vaut pas recette exhaustive de toutes les combinaisons de rôles, approbation client ou certification.

- La gouvernance distingue les droits d’organisation et de projet et sépare davantage les opérations MSA, SPC et PPAP. Pour les anciens rôles personnalisés de préparation PPAP, vérifier explicitement l’autorisation de partage externe.
- Les partenaires ont deux actions de création distinctes. Les familles et emplacements peuvent être renommés ou archivés avec motif et contrôle d’utilisation. Le poste reste lié aux révisions et preuves concernées.
- Les menus rétractables, formulaires, tableaux et compteurs sont communs au web. Le portefeuille présente les livrables réellement terminés par projet. Mon travail distingue les tâches en retard.
- La migration additive 0056 conserve les identifiants. La 0057 ajoute le stockage privé en base pour le mode PostgreSQL. Le mode local conserve ses fichiers. Aucun transfert automatique entre les deux modes.
- Lancement et comptes privés dans le [guide de démonstration](SCENARIO-DEMONSTRATION-WEB.md). Le [suivi web](WEB-FINALISATION-SUIVI.md) donne les contrôles de la dernière campagne et les réserves. Pour le déploiement, consulter le [guide HTTPS](RECETTE-UTILISATEUR.md).

## Historique de la campagne 02–08

**15 décembre 2026 · Branche locale `feature/industrial-referential` · Code vérifié `59b4312`**

La reprise part de `5a3ac48`. Les onze exigences partielles ont reçu des compléments ou une preuve d’usage. La [matrice](MATRICE-CONFORMITE-CDC.md) distingue **39 mécanismes opérationnels**, deux dépendances documentaires, un verrou mobile et 14 exigences hors de cette clôture. Aucune ligne n’est classée partielle. Ce résultat concerne le périmètre web sur données fictives. La qualification industrielle, les contenus sous licence et les essais du client restent distincts.

Le [guide Windows](RECETTE-UTILISATEUR.md) permet d’ouvrir le jeu de recette déjà préparé. Le [suivi](SUIVI-DEVELOPPEMENT.md) conserve l’historique des lots.

## Réalisations vérifiées

| Chantier | Fonctionnement et preuves |
| --- | --- |
| 02 · Référentiel | Les nomenclatures conservent le sous-ensemble et sa version figée. L’import Excel et CSV charge les opérations, transitions et spécifications dans des brouillons identifiés par leurs codes. Edge a confirmé les imports et la persistance, puis vérifié que la gamme figée est intacte. Lors du lot précédent, l’éditeur PDF a été éprouvé sur une deuxième page tournée avec zoom, création, déplacement rechargé et retrait. |
| 03 · APQP | Les projets sont initialisés depuis des modèles versionnés. Le planning affiche les phases, les préalables des livrables et les tâches rattachées que l’utilisateur peut lire. Les tests couvrent les cycles, les créations de versions concurrentes et le passage de Stop à Go sous réserves. Les tâches peuvent référencer un prédécesseur et une réserve de jalon. La fiche expose les symboles et exigences exactes de la révision ainsi que les classifications du client choisi. |
| 04 · AMDEC | La PFMEA du scénario a repris les opérations de la gamme exacte et un contrôle de la caractéristique canonique. Un compte Qualité distinct du soumetteur a approuvé la version. Les bibliothèques se filtrent par famille, la matrice de priorité et l’affichage du RPN sont paramétrables. Les suites AMDEC vérifient le cycle, la recotation et les exports génériques de versions approuvées. |
| 05 · Plan de surveillance | Le plan généré garde la PFMEA, l’opération, la caractéristique, le poste et les preuves exactes. Les rapports PDF/XLSX de travail et le paquet JSON ont été lus depuis le build de production. Les tests couvrent les preuves MSA, l’étalonnage et les refus hors périmètre. La revue web sur instantané est distincte de la publication verrouillée par D-14. |
| 06 · MSA | Le scénario a enregistré un étalonnage et une étude attributaire approuvée par un second compte. La saisie R&R vérifie l’équilibre du plan. Un rejet bloque l’usage métrologique. Les rapports et graphiques exposent les résultats figés, leurs règles et la décision. Les suites de calcul couvrent des valeurs de référence indépendantes et des cas indéterminés. |
| 07 · SPC | Sept familles de cartes sont disponibles. Les règles de zone, l’affectation, la diffusion des alertes et les relances dépendent des paramètres et des droits du projet. Les imports CSV sont atomiques et idempotents. Le Ppk de l’échantillon fictif est lié au paquet PDS sur les mêmes limites de spécification et le même instrument. Les tests couvrent la dispersion, l’histogramme, les rapports et le refus de clôture avant vérification. |
| 08 · PPAP | Les niveaux 1 à 5 appliquent le profil versionné du client. Edge a affiché les 18 éléments, relié la pièce privée à la révision A et signé le PSW. L’archive contient les PDF/XLSX, le manifeste et la pièce binaire vérifiée par empreinte. Une MSA obligatoire sans revue bloque la signature. L’archive et l’interface indiquent que l’admissibilité industrielle reste à évaluer. Les refus avant signature, par un opérateur et depuis l’entreprise témoin ont été vérifiés. |

## Interconnexion et contrôle des décisions

- `8ddfc3f` et 0054 lient exigences, symboles et classifications aux révisions accessibles. Les profils PDS, SPC et PPAP conservent les identifiants exacts choisis. Les versions en vigueur dans le catalogue restent distinguées de celles du profil. Le serveur contrôle l’organisation, le périmètre de lecture et le rattachement du client à l’article.
- `185b41e` ajoute aux échanges les rattachements d’opération et le versionnement indépendant des caractéristiques processus. Les tests relisent le classeur et refusent une cible d’une autre révision.
- `56e6136` et 0055 distinguent projet porteur de la révision et projet utilisateur des mesures et études. Les études historiques sans projet explicite conservent leur portée initiale. Les contrôles prennent en compte l’applicabilité à la date considérée, les références PFMEA, le poste, l’étalonnage, l’étude MSA et les limites de capabilité. L’impact est recalculé à la consultation et lors des contrôles. Les mises à jour restent soumises à une décision humaine.
- `ee7696e` invalide la session externe à la déconnexion et vérifie les traces de décision, l’identité de l’invitation, la révocation et l’absence de secrets dans l’audit. Un retour du destinataire ne change ni le PSW ni les décisions qualité.
- `f8d6765` vérifie explicitement les nouvelles colonnes nulles sur historique. `59b4312` complète les messages FR/EN, traduit le statut d’action et distingue la lecture SPC restreinte de l’absence de Ppk.

## Campagne technique séquentielle

| Vérification | Résultat observé |
| --- | --- |
| Vitest | 47 fichiers, 195 réussites sur 196 au premier passage avec un worker. L’unique différence portait sur les deux colonnes supplémentaires nulles de l’AMDEC et de la MSA. Après correction de l’attendu, les deux tests de la suite de migration passent. Deux nouveaux tests de traduction passent aussi. Bilan cumulé de 198 cas distincts dans 48 fichiers. La suite entière n’a pas été relancée après ces ajustements. |
| Données et restauration | Création, sauvegarde PGlite puis restauration du jeu historique synthétique au schéma `879c244`. Double application jusqu’à 0055, comparaison des versions, liens et instantanés, refus d’altération et échec transactionnel sur données incohérentes. Contrôle indépendant des 56 migrations présentes dans la base manuelle. |
| Calculs et droits | Les suites qualité, MSA, SPC et services vérifient résultats numériques fictifs, conditions indéterminées, versions, concurrence, permissions et isolation. Les tests ciblés incluent les usages d’une même caractéristique dans deux projets et le refus des justificatifs étrangers. |
| TypeScript et Biome | `pnpm.cmd -r --workspace-concurrency=1 typecheck` réussi sur sept workspaces. La compilation web finale a revérifié TypeScript. Biome passe sur 390 fichiers suivis dans une copie LF pour éviter de réécrire les fins de ligne Windows du dépôt. |
| Production | Build Next.js 16.5.1 réussi, puis recompilation du web après les corrections de libellés. Démarrage isolé sur 127.0.0.1:3122 et réponse HTTP 200 à la connexion. |

## Parcours Edge exécutés

La campagne utilise `.data/mega-02-prod-cloture-web-55`. Les scénarios de navigateur sont locaux et ne contiennent pas d’identifiants en clair dans le dépôt. Les comptes synthétiques sont autorisés en production locale.

1. Administration plateforme et MEGA, imports CSV confirmés, relecture des modifications, intégrité de la gamme figée, création d’un modèle APQP et d’une tâche avec prédécesseur, contrôle du planning et des références client. Une sélection du test a été précisée pour distinguer le titre de la tâche de l’option homonyme.
2. Lecture des sept étapes PFMEA et DFMEA dans les deux langues. Création de la DFMEA en anglais avec structure, fonction, effet, mode, cause, notes, action et recotation. Soumission puis approbation en français par Qualité. Vérification du statut traduit après recompilation.
3. Méthodes a validé le critère du PDS puis soumis la revue en anglais. Qualité a accepté en français. L’état courant et le maintien de `publishable: false` ont été contrôlés. Le chef de projet sans accès SPC voit désormais l’explication de la restriction dans les deux langues.
4. Téléchargements PDS, MSA et SPC, import CSV d’une mesure, tentative de clôture prématurée refusée, vérification et clôture de l’alerte. Lecture des identifiants de preuve et du résultat de capabilité dans le paquet.
5. PPAP bloqué avant liaison du justificatif, puis signature, PDF français, classeur anglais et lecture du ZIP avec son binaire et son manifeste. Refus directs de l’opérateur et d’ATLAS. La métrologie de Tanger ne voit pas l’instrument de Kénitra.
6. En développement sur la même base isolée, invitations externes et codes à usage unique via la boîte locale, ouverture et téléchargement, retour motivé et perte d’accès après déconnexion en français ou révocation en anglais. Aucun courrier réel. Le lancement en développement a été corrigé dans le guide après le refus de `--env-file` par le processus enfant Windows.

Ces contrôles portent sur les scénarios indiqués. Ils ne couvrent pas toutes les combinaisons de profils, langues et règles client.

## Environnement remis et préservation

Le jeu distinct `.data/mega-02-prod-recette-55` contient deux entreprises, huit comptes non-démo, six mesures et un dossier PPAP sans PSW. Les huit connexions, l’export XLSX anglais, la disponibilité de la pièce et le refus de signature avant liaison ont été contrôlés. Les répertoires de base, pièces et courrier sont isolés. Le secret généré et les identifiants sont ignorés par Git. Navigateurs de test et serveurs de recette arrêtés. Aucun envoi GitHub.

Les sauvegardes locales préexistantes `.data/backups/chantier-02-b-20261213-233007` et `.data/backups/chantier-02-final-20261214-012111` sont conservées. La restauration a porté sur une sauvegarde de test créée dans la suite de migration. Les bases originales et leurs sauvegardes n’ont pas servi de terrain d’essai.

## Limites et validations à conserver

- **AMD-07 et PPAP-04**. Les exports génériques d’une AMDEC approuvée et les trois vues FAI sont disponibles. Les modèles autorisés du client ou EN9102 et leurs données de comparaison manquent pour certifier le rendu. D-12 interdit de présumer ces contenus.
- **PDS-05**. D-13 impose les critères configurés et D-14 maintient le verrou de publication. Le contrôle sur appareil, l’utilisation réelle au poste et le push mobile relèvent des travaux ultérieurs. Le chantier 09 n’a pas été ouvert.
- **Décisions et mesure**. D-10 et D-11 maintiennent la séparation de l’approbateur qualité et du dernier soumetteur. Les décisions sont applicatives et auditées, sans valeur juridique revendiquée. Le PSW ne certifie pas l’admissibilité industrielle. Une preuve requise manquante ou invalide doit être corrigée. Les seuils, grilles et jeux métrologiques réels nécessitent la validation du client.
- **Recette utilisateur**. Rejouer les scénarios du guide sur les données et rôles du site. Pour la distribution réelle des invitations ou alertes, valider le fournisseur et l’URL HTTPS avec des secrets privés. Les tableaux transversaux du chantier 10 et les extensions V2 restent hors de cette livraison.
