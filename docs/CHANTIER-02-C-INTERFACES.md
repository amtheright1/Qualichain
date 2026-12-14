# Chantier 02-C — Interfaces du référentiel industriel

Cette tranche expose les fondations [02-B](CHANTIER-02-B-ARCHITECTURE.md) sur la branche `feature/industrial-referential`, à partir de `927fd60`. Le catalogue réutilise les articles, révisions et spécifications existants. La migration 0026 et le workflow d’approbation des révisions restent les sources de référence.

## Pages disponibles

| Route | Parcours |
| --- | --- |
| `/reference` | Accueil par famille, sélection d’un contexte autorisé et compteurs calculés dans ce périmètre. Les spécifications liées sont comptées par spécification distincte. Les accès vers les sites et la métrologie utilisent les modules existants. |
| `/reference/articles` | Tableau pleine largeur, recherche insensible à la casse et aux accents, filtres type/statut, ordre naturel des codes, pagination de 10, 25 ou 50 lignes et choix des colonnes. En contexte projet, liste des révisions réutilisables selon les droits. |
| `/reference/articles/[id]` | Informations générales, révisions et spécifications accessibles, rattachements, fichiers APQP autorisés et historique d’article selon les droits. Création d’une révision, édition des métadonnées de l’article ou archivage dans un panneau à la demande. Le code article reste immuable dans cette interface. |
| `/reference/revisions/[id]` | Métadonnées techniques et workflow D-10 dans le périmètre historique autorisé. Rattachements, périodes et spécifications exactes dans le contexte autorisé. Un lien contextuel passe par `?context=<UUID>`, vérifié côté serveur avec l’UUID de la révision. |
| `/reference/characteristics`, `/reference/characteristics/[id]` | Liste des spécifications et lien vers la version utilisée. La fiche distingue identité permanente, UUID exact, version, nature et limites ou critère. L’historique transversal exige `reference:history`. |
| `/reference/characteristics/new` | Création en brouillon. Depuis une spécification approuvée, le bouton de succession ouvre le même formulaire avec le code et le prédécesseur imposés. Le serveur vérifie l’article, la révision cible et le motif. |
| `/reference/processes` | Arbre et formulaires existants dans le périmètre de session. L’affichage contextualisé montre les gammes et opérations des révisions rattachées au site ou projet. |
| `/reference/documents` | Consultation des pièces privées existantes dans les projets APQP autorisés et les révisions visibles. Les liens ouvrent la fiche pièce jointe existante avec ses propres contrôles serveur. |

Le menu sépare Espace de travail, Données industrielles, Core Tools et Administration. Le lien SPC indépendant vise `/spc` et suit `quality:read`, y compris via un rôle de projet. Le rôle intégré Administrateur client seul n’accorde pas cette permission. Le projet APQP propose un accès contextualisé quand le rôle et le site le permettent. Le sélecteur d’organisation existant reste le point d’entrée pour changer de tenant.

## Rattachement, applicabilité et droits

1. Un rôle qui possède `reference:reuse` au niveau organisation ouvre une révision et la rattache à un site entier ou à un projet du site. La provenance historique ou explicite est affichée.
2. Un membre de projet titulaire de `reference:context_read` voit les révisions rattachées au projet. Avec `reference:reuse`, le membre peut sélectionner les révisions approuvées mises explicitement à disposition du site. Un ancien rattachement au site ne donne pas, à lui seul, ce droit.
3. Avec `reference:apply`, planifier une période pour la révision approuvée, avec un motif. La date de fin est exclusive. Une période du site entier couvre aussi ses projets. Une approbation et une période sont deux décisions distinctes.
4. Clôturer une période à la date souhaitée. Une clôture au jour de début annule une période planifiée. Le motif, la date prévue initialement et l’auteur de la clôture restent visibles. La base refuse les chevauchements et une décision concurrente devenue périmée.
5. Les opérations globales de définition, d’archivage et d’historique transversal exigent respectivement `reference:define`, `reference:archive` et `reference:history` dans la portée organisation. Les permissions existantes de création héritée et de workflow s’appliquent aux parcours correspondants. Le catalogue des rôles affiche les dépendances en français et en anglais. Les rôles existants acquièrent les nouvelles permissions uniquement par attribution explicite.

Les contrôles sont exécutés dans les services appelés par les pages et Server Actions. Une URL forgée ne fournit pas un autre site ou projet. L’édition et l’archivage d’un article vérifient la dernière date de modification et enregistrent l’action dans l’audit. Le contenu de chaque spécification et les approbations restent attachés à leur version.

Une révision créée avec l’ancien formulaire après la migration 0026 peut encore porter uniquement ses anciennes colonnes site et projet. Sa définition reste accessible dans le périmètre historique. Pour l’utiliser dans les nouvelles vues contextuelles, un responsable habilité peut créer le rattachement depuis la fiche de la révision.

## Composants communs

- `ReferenceBreadcrumb`, `ReferenceScope` et `IndustrialTable` fournissent un fil d’Ariane, un sélecteur limité aux contextes lisibles, des paramètres d’URL reproductibles et le rendu d’un état vide distinct du refus d’accès.
- `IndustrialPanel` utilise un dialogue natif avec fermeture au clavier. `IndustrialForm` conserve les champs côté client, présente les erreurs par champ et bloque une seconde soumission pendant le traitement. Les créations simples utilisent les panneaux. La création complexe de spécification a sa propre page.
- Le tableau accepte des colonnes et des cellules fournies par la page. Il pagine après le filtrage dans le périmètre autorisé, côté serveur applicatif. Ses paramètres sont réutilisables par de futures vues enregistrées. L’édition des cellules, la sélection multiple, l’import Excel et le collage en masse relèvent des tranches suivantes.

Les catégories Clients et Importation/exportation affichent leur disponibilité future. Les sites, instruments et pièces jointes pointent vers les fonctions existantes selon les droits. Les familles, nomenclatures, moyens avancés, documents avancés, moteur d’impact et projet APQP en brouillon restent à planifier. La publication PDS et les paquets mobiles suivent toujours D-14. Les anciennes fiches de paramètres et les formulaires du workflow conservent leurs composants historiques.

## Recette

Utiliser la copie migrée avec les données de recette déjà saisies. Depuis la racine sous PowerShell, si le service 3001 est arrêté.

```powershell
$env:ATTACHMENT_STORAGE_DIR = '.data/chantier-02-b-fichiers'
.\scripts\dev-local.ps1 -DataDir '.data/chantier-02-b-restauration-finale' -Port 3001 -PublicUrl 'http://localhost:3001' -MailProvider local -LocalMailDir '.data/chantier-02-b-mail'
```

- Avec le rôle d’organisation, ouvrir **Données industrielles → Catalogue des articles**. Enregistrer un article, ouvrir sa fiche et créer une révision sans choisir un projet.
- Sans changer le circuit D-10, faire approuver la révision par un ingénieur qualité distinct du soumetteur. Mettre cette révision à disposition du site et vérifier l’état vide de l’applicabilité. Créer une période, tester le chevauchement puis la clôture.
- Depuis un compte de projet, ouvrir le référentiel depuis la fiche APQP. Réutiliser la révision mise à disposition avec le droit correspondant. Contrôler les accès directs à un autre contexte, à la création globale et à l’audit.
- Dans les caractéristiques, ouvrir la version exacte puis créer un successeur dans une nouvelle révision brouillon avec le droit de définition. Comparer la tolérance précédente à la nouvelle.
- Basculer FR/EN, vérifier le lien SPC selon la permission et essayer le panneau et les tableaux au clavier sur une largeur réduite.

Les données du port 3001 sont réservées à la recette manuelle. Les tests Vitest emploient PGlite en mémoire. La recette HTTP utilise le port 3133 et des comptes fictifs dans `.data/chantier-02-c-browser`. Aucune migration SQL ou reprise de données propre au chantier n’est requise.

Les contrôles de régression couvrent TRA-01 pour la consultation du référentiel, CA-02 pour les spécifications exactes, CA-04 pour la séparation approbation/applicabilité et CA-09 pour les décisions tracées. CA-03 reste partiel.

## Vérifications techniques

- Vitest a réussi 166 tests sur 37 suites. La dernière relance ciblée des tests de référentiel et de tableau a également réussi après l’ajustement du rôle de définition. Les tests couvrent les appels directs des Server Actions, le refus de modifier un article depuis le projet et les conflits de mise à jour.
- TypeScript a réussi dans tous les workspaces. Biome a contrôlé les 25 fichiers source concernés.
- Le build standard de production `pnpm build` a réussi avec Next.js 16.5.1 et Turbopack. L’essai de repli avec Webpack a compilé avec des avertissements de résolution liés à la gouvernance, puis a échoué à la connexion avec une erreur de lecture de fichier. La recette s’appuie sur le build standard.
- La recette HTTP en développement a validé les pages catalogue et caractéristiques avec un administrateur, la bascule FR/EN et l’accès SPC avec un ingénieur qualité, ainsi que le catalogue limité au projet avec un opérateur affecté. Les refus d’accès direct et les mutations ont aussi été testés dans les services et les Server Actions.
- Sur le build standard lancé en production, la page de connexion a répondu et le compte de démonstration a été refusé par la politique existante. La vérification automatique a bloqué la conversion de comptes de démonstration en comptes ordinaires sur la base isolée. Une recette authentifiée sur le build de production requiert un compte non-démo obtenu par le parcours autorisé.

Les deux outils de pilotage du navigateur ont échoué à l’initialisation. Les vérifications de rendu, de navigation clavier et de dialogue dans un navigateur restent à faire. Les vérifications HTTP et les tests des services apportent une couverture distincte.

Les changements portent sur les [pages du référentiel](../apps/web/src/app/(app)/reference), la [navigation](../apps/web/src/app/(app)/layout.tsx), la [fiche APQP](../apps/web/src/app/(app)/apqp/projects/[id]/page.tsx), les [formulaires partagés](../apps/web/src/components/industrial-form.tsx), les [actions serveur](../apps/web/src/actions/industrial-reference.ts), les [services industriels](../apps/web/src/server/industrial-reference.ts), les [lectures historiques](../apps/web/src/server/reference-services.ts), le [catalogue de permissions](../packages/domain/src/permission-catalog.ts), les tests et la documentation. Le détail des fichiers figure dans le commit local.
