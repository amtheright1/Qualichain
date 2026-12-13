# Chantier 02-A — Diagnostic du référentiel industriel

## État initial et base locale

La branche de travail `feature/industrial-referential` existait déjà au commit `2eaf548`. Le fetch confirme que ce commit correspond à `origin/feature/auth-governance` et que `origin/main` pointe sur `c5f9956`. La branche 02-A contient les deux commits du chantier 01. Aucun commit entrant ni branche 02-A homonyme distante n’a été détecté. `apps/web/next-env.d.ts` était modifié par le serveur Next.js avant le diagnostic. Il est exclu du commit 02-A.

Le journal de lancement identifie `.data/pglite-plateforme-test` comme base utilisée par `localhost:3001`, avec messagerie locale. Les tests 02-A créent leurs propres bases PGlite en mémoire. Aucun changement de schéma ni écriture de recette sur la base de l’utilisateur n’est nécessaire pour cette intervention. Pour une future migration persistante, arrêter les processus qui utilisent la base, copier son répertoire fermé et les pièces jointes de façon cohérente, puis vérifier une restauration sur une copie isolée. Les pièces jointes sont sous `.data/attachments` par défaut ou dans `ATTACHMENT_STORAGE_DIR` si configuré. Conserver les copies dans un emplacement privé.

Le diagnostic vise TRA-01 à TRA-05, APQP-04 et les critères CA-02, CA-03, CA-04 et CA-09. Il rapproche le code du [cahier des charges](../cahier_des_charges_core_tools.md), du [plan](PLAN-IMPLEMENTATION.md), du [modèle](MODELE-DONNEES.md) et des [décisions](DECISIONS-ET-QUESTIONS.md).

## Architecture actuelle

Le monorepo pnpm réunit Next.js, Expo et les packages partagés d’authentification, validation, domaine, données et calcul qualité. Les pages et les Server Actions appellent les services métier. Drizzle accède à PGlite en local et le client applique les fichiers SQL par nom. Le PostgreSQL managé du TRD reste une cible de déploiement à vérifier séparément. Expo utilise SQLite et une outbox hors ligne. La route HTTP mobile transmet les mesures au serveur sans transformer l’application mobile en source canonique. [Client PGlite](../packages/db/src/client.ts) · [Migrations](../packages/db/src/migrate.ts) · [Schéma Drizzle](../packages/db/src/schema.ts) · [API mobile](../apps/web/src/app/api/mobile/sync/route.ts)

Une session sélectionne une appartenance active. Les services contrôlent l’entreprise, puis le site et le projet selon la ressource. Les affectations rattachent des rôles actifs aux appartenances de l’équipe. Les relations de gouvernance sensibles utilisent des FK composites. Des relations industrielles historiques utilisent un UUID seul comme FK et contrôlent l’égalité des tenants dans les services. Aucune politique RLS n’a été trouvée dans les migrations. [Session](../apps/web/src/server/session.ts) · [Droits projet](../apps/web/src/server/project-role-access.ts) · [Gouvernance](../packages/db/migrations/0023_governance.sql) · [Périmètres](../packages/db/migrations/0025_scoped_governance_roles.sql)

## Cartographie des données

```mermaid
flowchart LR
  O[Organisation] --> S[Site] --> P[Projet APQP]
  O --> U[Appartenance] --> E[Équipe et rôles projet] --> P
  O --> A[Produit] --> R[Révision produit]
  S -. site optionnel .-> R
  P -. projet optionnel .-> R
  R --> G[Processus] --> T[Opérations ordonnées] --> M[Éléments 4M]
  R --> C[Caractéristiques]
  T <-->|table de liaison| C
  R --> D[Pièces et nomenclature plate]
  R --> F[AMDEC]
  C --> F
  F --> L[Révision de plan de surveillance]
  C --> L
  C --> V[Mesures et études MSA et SPC]
  S --> I[Instruments et étalonnages] --> V
  R --> Q[PPAP et FAI]
  V -. preuves .-> Q
  L -. preuves .-> Q
```

- Les clés principales sont des UUID. Les codes produit, projet, caractéristique et catalogue sont uniques par entreprise. Le numéro de révision est unique par produit, le code processus par révision, et le code et le rang d’opération par processus. La table de liaison déduplique chaque paire caractéristique–opération. Une révision peut exister sans projet et sans site. Son éventuel rattachement unique ne modélise pas encore ses usages multiples. [SQL 0001](../packages/db/migrations/0001_reference.sql)
- Les modules réutilisent l’UUID de caractéristique pour la ligne d’une révision donnée. Cette ligne porte les tolérances et appartient à une seule révision. La séparation entre identité métier, spécification versionnée et applicabilité reste à concevoir pour suivre une même caractéristique entre révisions sans modifier les preuves existantes. [Service référentiel](../apps/web/src/server/reference-services.ts)
- Les instantanés de jalon, résultats calculés, exports et paquets mobiles conservent certaines valeurs à des fins de preuve ou d’exécution. Les codes et descriptions de nomenclature sont des valeurs importées sans FK vers un article. Les preuves PPAP utilisent aussi une référence de source de type et de version variables. Préserver les instantanés historiques et traiter les doublons de catalogue séparément. [Pièces et nomenclatures](../packages/db/migrations/0006_apqp_risks_attachments.sql) · [PPAP](../packages/db/migrations/0019_ppap_core.sql)

| Core Tool | Relations existantes |
| --- | --- |
| APQP | Projet, équipe, phases, livrables, jalons et risques. L’écran liste les caractéristiques des révisions rattachées au projet. [Service APQP](../apps/web/src/server/apqp-services.ts) |
| AMDEC | DFMEA/PFMEA liée éventuellement à une révision produit. Les éléments de structure et les causes peuvent citer des étapes ou caractéristiques de cette révision. Workflow de revue propre à l’AMDEC. [AMDEC](../apps/web/src/server/fmea-services.ts) · [Workflow](../apps/web/src/server/fmea-workflow.ts) |
| PDS | La révision de plan dérive d’une PFMEA approuvée. Les lignes gardent le contrôle source, la caractéristique et éventuellement l’étape. Les transitions ont des critères audités et la publication reste fermée. [PDS](../apps/web/src/server/control-plan-services.ts) |
| MSA | Études liées à un instrument, un jeu de règles et souvent une caractéristique. Le site de l’instrument doit correspondre au projet de la caractéristique. Validité à une date selon études, étalonnages et dérogations. [MSA](../apps/web/src/server/msa-services.ts) |
| SPC | Mesures, cartes, annotations et capabilité liées à la caractéristique et à l’instrument. L’ingestion consulte la validité MSA et vérifie l’éventuel lien au PDS. [SPC](../apps/web/src/server/spc-services.ts) |
| PPAP | Dossier lié à une révision produit approuvée. Résolution de preuves APQP, AMDEC, PDS, MSA, SPC et pièces par type, ID et version. FAI lié aux caractéristiques de la révision. [PPAP](../apps/web/src/server/ppap-services.ts) · [FAI](../apps/web/src/server/ppap-increment16.ts) |

## Inventaire du référentiel

Le niveau « opérationnel » vise le parcours décrit dans la colonne Existant. Les limites précisent les écarts à la cible. Les points de déploiement non contrôlés sont indiqués « à vérifier » plus bas.

| Catégorie | Niveau | Existant et réemploi | Limite et suite |
| --- | --- | --- | --- |
| Clients industriels et exigences spécifiques | Partiellement implémenté | Symboles configurables et profils PPAP avec exigences et règles de niveau. [Catalogues](../apps/web/src/server/reference-services.ts) · [PPAP](../apps/web/src/server/ppap-services.ts) | Créer une identité client canonique et des exigences versionnées applicables à plusieurs usages. |
| Familles et sous-familles | Absent | Produits présents. Les catégories 4M classent les opérations et leurs éléments. [SQL 0001](../packages/db/migrations/0001_reference.sql) | Prévoir arborescence, règles de déplacement et rattachement des articles. |
| Produits, composants, matières et sous-ensembles | Partiellement implémenté | Produit avec code, nom et description, révisions distinctes. [Référentiel](../apps/web/src/server/reference-services.ts) | Prévoir types d’articles, réemploi et liens de composition. |
| Révisions produit | Opérationnel | Brouillon, édition limitée, revue et approbation distinctes, historique, verrouillage. [Workflow produit](../apps/web/src/server/product-revision-workflow.ts) | Séparer l’usage multisite/multiprojet et la mise en application. |
| Nomenclatures multiniveaux | Partiellement implémenté | Lignes plates de nomenclature par révision, ordre, quantité, unité et source CSV. [Import](../apps/web/src/server/attachment-services.ts) | Ajouter liens parent-enfant vers articles et révisions, détection des cycles et rapprochement explicite des codes. |
| Fournisseurs qualité | Absent | Un type de changement PPAP V2 peut mentionner un fournisseur. [Schéma](../packages/db/src/schema.ts) | Créer les fiches fournisseurs et leur applicabilité aux articles, sites et preuves. |
| Documentation technique | Partiellement implémenté | Plans PDF/DXF et preuves privées, version, empreinte et contrôle de téléchargement. [Fichiers](../apps/web/src/server/attachment-services.ts) · [Stockage](../apps/web/src/server/attachment-storage.ts) | Prévoir identité documentaire, archivage et applicabilité hors projet, rétention et analyse des fichiers. |
| Processus, gammes et opérations | Partiellement implémenté | Processus par révision, étapes ordonnées, catégories et éléments 4M. [Écran des processus](../apps/web/src/app/(app)/reference/processes/page.tsx) | Prévoir révision de gamme indépendante, partage entre articles et moyens canoniques. |
| Caractéristiques produit et processus | Partiellement implémenté | Fiche et UUID canonique, liaison à des opérations, références intermodules. [Référentiel](../apps/web/src/server/reference-services.ts) | Séparer identité durable et version de spécification et préciser le type produit/processus. |
| Spécifications, tolérances et unités | Partiellement implémenté | Nominal, limites, unité libre et ordre des bornes vérifié. [Validation](../packages/validation/src/reference.ts) · [SQL 0001](../packages/db/migrations/0001_reference.sql) | Définir unités, précision, conversions autorisées et spécifications réutilisables. |
| Caractéristiques spéciales | Opérationnel | Classes et symboles configurables, fiches et affichage projet. [Paramètres du référentiel](../apps/web/src/app/(app)/reference/settings/page.tsx) | Lier les conventions à un client et à une version autorisée. Les exemples restent non normatifs. |
| Machines, équipements et outillages | Absent | Les éléments 4M permettent la description textuelle. Les instruments MSA forment un registre spécialisé. [SQL 0001](../packages/db/migrations/0001_reference.sql) | Modéliser les moyens de production, opérations, sites et états de disponibilité. |
| Instruments et étalonnages | Opérationnel | Parc MSA par site, retrait, étalonnages append-only, échéances et règles de validité utilisées par SPC. [MSA](../apps/web/src/server/msa-services.ts) · [SQL 0014](../packages/db/migrations/0014_msa_core.sql) | Relier le parc transversal et valider les références des lignes PDS avant de traiter leur publication. |
| Sites, ateliers, lignes et postes | Partiellement implémenté | Sites industriels et accès par site. Identifiant de poste réservé dans le contrat PDS et le paquet mobile. [Sites](../apps/web/src/app/(app)/sites/page.tsx) · [Mobile](../apps/web/src/server/mobile-sync-services.ts) | Ateliers, lignes et postes canoniques à définir avec la hiérarchie des sites et les opérations. |
| Imports et exports Excel/CSV/PDF | Partiellement implémenté | Nomenclature CSV, dépôt de PDF/DXF, export XLSX/PDF générique d’AMDEC approuvée. [CSV](../apps/web/src/server/bom-csv.ts) · [Export AMDEC](../apps/web/src/server/fmea-export.ts) | Prévoir modèles Excel, correspondance des colonnes, aperçu des erreurs et reprise idempotente. |
| Versionnement et approbations | Partiellement implémenté | Révision produit et AMDEC approuvables, décisions d’étape PDS, jalons APQP et PSW figé. [Produit](../apps/web/src/server/product-revision-workflow.ts) · [AMDEC](../apps/web/src/server/fmea-workflow.ts) · [PDS](../apps/web/src/server/control-plan-services.ts) | Distinguer approbation et mise en application. Généraliser progressivement les contrats en préservant D-10 à D-14. |
| Analyse d’impact | Partiellement implémenté | Inventaire des références directes d’une révision et comparaison PFMEA–PDS avec proposition de brouillon. [Produit](../apps/web/src/server/product-revision-workflow.ts) · [PDS](../apps/web/src/server/control-plan-services.ts) | Construire les liens versionnés avant le graphe transverse et le suivi d’impact. |
| Contrôles de cohérence | Partiellement implémenté | Validation des liens du référentiel, analyse PFMEA–PDS à la demande, porte MSA et contrôles avant mesure. [PDS](../apps/web/src/server/control-plan-services.ts) · [SPC](../apps/web/src/server/spc-services.ts) | Ajouter couverture transverse, déclenchement continu, preuve et résolution humaine. |
| Journal d’audit | Opérationnel | Acteur, périmètre, objet et métadonnées, consultation et filtres. Journaux métier et protections append-only sur plusieurs workflows. [Audit](../apps/web/src/app/(app)/audit/page.tsx) · [SQL 0000](../packages/db/migrations/0000_init.sql) | Compléter la rétention et les protections du journal général, qui ne reçoit pas les mêmes triggers que certains journaux métier. |
| Gestion des tâches et notifications | Partiellement implémenté | Livrables APQP et actions AMDEC au tableau de bord, mail d’affectation et outbox d’alertes SPC. [Dashboard](../apps/web/src/server/dashboard-services.ts) · [Mail](../apps/web/src/server/governance-mail.ts) | Espace « Mon travail » transverse, file de validation et diffuseur de l’outbox SPC à compléter. |

## Principaux écarts et risques

1. **Identité et applicabilité.** Séparer identité durable, version et usage avant de multiplier les liens contextuels. Préserver les anciens UUID référencés par les documents approuvés et les mesures. La création d’un projet depuis l’interface APQP exige aujourd’hui un site et un modèle actifs, et le projet est créé actif. Le brouillon de projet avec saisie partielle reste à concevoir.
2. **Intégrité et périmètres.** Vérifier les lignes historiques, les sites nuls et les rattachements incohérents avant de renforcer les FK multi-colonnes. Les services du référentiel historique combinent surtout tenant, site et permissions système. Les prochains services doivent appliquer aussi les droits du projet aux objets qui en relèvent, tout en traitant les objets canoniques utilisables hors projet. [Référentiel](../apps/web/src/server/reference-services.ts) · [Workflow produit](../apps/web/src/server/product-revision-workflow.ts)
3. **Migrations et preuves.** Ajouter de nouvelles migrations plutôt que modifier celles déjà identifiées par leur nom. Évaluer les suppressions en cascade, préserver les instantanés approuvés et mettre en quarantaine les rapprochements ambigus. Vérifier les références polymorphes des preuves, les fichiers privés et les contrats mobiles sur une copie.
4. **Import et propagation.** Définir les clés de rapprochement et les unités avant l’import Excel et le copier-coller en masse. Prévoir un aperçu des erreurs, l’idempotence et l’application explicite. Commencer l’impact par des liens vérifiables et soumettre les propositions à un humain. Garder la publication PDS derrière son contrôle serveur.
5. **À vérifier.** Restauration sur PostgreSQL cible avec fichiers privés, volumétrie, politiques RLS si retenues, livraison de notifications et parcours physique mobile. Le référentiel doit fonctionner de façon autonome. Une future intégration ERP ajoutera des identifiants externes distincts des UUID canoniques.

## Gouvernance projet

Avant 02-A, `project:team_manage` permettait déjà une gestion limitée aux permissions détenues sur le projet. La Server Action permettait d’ajouter, remplacer et retirer les rôles. Le responsable affiché restait le créateur, et les protections contre la modification d’un autre responsable dépendaient de l’appartenance sélectionnée ou du rôle retiré.

L’administrateur peut désormais cocher **Désigner comme chef de projet** lors de l’attribution d’un rôle contenant la gestion d’équipe. La transaction met à jour le responsable existant et journalise l’ancien et le nouveau. Ce champ d’affichage ne confère aucun droit. Le serveur protège le chef désigné, les administrateurs et les membres qui portent la gestion d’équipe sur ce projet, y compris via une autre appartenance. Les rôles hérités restent protégés. Une révocation de rôle ne change pas automatiquement le responsable administratif affiché. L’administrateur utilise la désignation explicite pour le remplacer.

Entrées : [section équipe](../apps/web/src/app/(app)/apqp/projects/[id]/project-roles.tsx), [formulaire](../apps/web/src/components/project-role-assignment.tsx), [Server Action](../apps/web/src/actions/organization-governance.ts), [service](../apps/web/src/server/organization-governance.ts) et [tests](../apps/web/src/server/governance.test.ts). La gestion d’équipe passe par des Server Actions, sans API REST dédiée. Les tests appellent directement les services d’autorisation utilisés par ces actions.

### Recette utilisateur

1. En administrateur, ouvrir **Rôles et permissions** et créer ou choisir un rôle projet **Chef de projet** avec **Gérer l’équipe du projet**. Ajouter les permissions que le chef pourra déléguer. Préparer des rôles plus limités pour la qualité, les méthodes et la métrologie.
2. Dans **APQP / projets**, créer un projet depuis un modèle et un site actifs. Ouvrir **Équipe et responsabilités**, sélectionner le membre, choisir le rôle, cocher **Désigner comme chef de projet** et confirmer **Attribuer le rôle**. Vérifier le responsable affiché et la désignation dans **Audit**.
3. En chef de projet, ouvrir la même section. Affecter les trois collaborateurs et contrôler que le sélecteur ne propose que des rôles délégables et des appartenances actives compatibles avec le site. Dans la ligne d’un membre, ouvrir **Modifier l’affectation**, puis **Remplacer le rôle**.
4. Utiliser **Retirer de l’équipe** et vérifier, depuis le compte du membre, la perte d’accès au projet. Contrôler les événements d’attribution, de remplacement et de retrait dans **Audit**. Un autre utilisateur habilité seulement à lire ou modifier le planning peut consulter l’équipe selon ses droits de lecture.

Réutiliser l’instance locale si elle tourne déjà. Pour un démarrage depuis la racine du dépôt :

```powershell
.\scripts\dev-local.ps1 -DataDir '.data/pglite-plateforme-test' -Port 3001 -PublicUrl 'http://localhost:3001' -MailProvider local -LocalMailDir '.data/mail-plateforme-test'
```

## Préparation de 02-B

- Valider le premier périmètre du dictionnaire industriel et décider en priorité les identités article/révision et caractéristique/spécification. Définir les critères de réutilisation en organisation, site et projet avant de choisir les écrans et imports.
- Préparer des jeux de recette pour deux entreprises, des sites distincts, plusieurs révisions et des preuves approuvées. Associer la tranche aux critères TRA-01 et CA-02, conserver CA-04 et CA-09 et borner tout engagement sur CA-03.
- Réutiliser le service et les validations du référentiel ainsi que les écrans `/reference`. Ajouter les liaisons nouvelles par migrations additives testées en mémoire et sur copie. Fixer les contrats de traçabilité des six Core Tools avant toute propagation.
- Prévoir la création des objets avant le projet ou depuis un module, via les mêmes services et contrôles. Définir le contexte organisation/site/projet et le chemin de validation avant d’introduire la saisie en masse ou le suivi « Mon travail ».

## Vérifications de 02-A

- Vitest, 45 tests réussis sur 5 suites. Gouvernance, APQP, permissions, référentiel et workflow des révisions produit. Le scénario d’équipe crée un projet avec un administrateur, désigne le chef, ajoute l’ingénieur qualité, l’ingénieur méthodes et le métrologue, vérifie leurs droits, remplace un rôle et contrôle la perte d’accès après retrait. Il couvre les refus directs, l’auto-attribution, les membres protégés, les projets tiers, les sites, les organisations et les événements d’audit.
- TypeScript web et contrôle Biome des huit fichiers TypeScript modifiés réussis. Les liens locaux du diagnostic ont aussi été vérifiés.
- Vérification de l’interface par lecture des composants et vérification des contrats par TypeScript. La recette navigateur et le build de production n’ont pas été exécutés pour cette tranche. Le parcours ci-dessus permet la validation dans l’instance locale. Les tests de mutation passent par les services sur des PGlite isolés.
