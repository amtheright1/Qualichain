# Chantier 02-B — Référentiel industriel centralisé

La branche `feature/industrial-referential` prolonge le diagnostic [02-A](CHANTIER-02-A-DIAGNOSTIC.md) à partir de `879c244`. Le modèle sépare l’identité, le contenu technique d’une version, son rattachement et son application à une date donnée.

## Modèle livré

| Rôle | Relation | Identité et cardinalité |
| --- | --- | --- |
| Article | `products`, étendue | UUID et code existants. Un code unique par organisation. Types produit fini, sous-ensemble, composant, matière première, intermédiaire et « non classé ». Statut actif ou archivé. |
| Révision produit | `product_revisions`, étendue | UUID et numéro existants. Un numéro par article. Prédécesseur explicite facultatif du même article, auteur et motif pour les nouvelles écritures. |
| Approbation produit | `product_revision_workflow_events`, conservée | Historique append-only. L’ingénieur qualité approuve une révision précise et doit être distinct du dernier soumetteur, conformément à D-10. |
| Identité de caractéristique | `characteristic_identities`, nouvelle | UUID durable, article propriétaire, code unique par organisation, nature produit/processus/non précisée. |
| Spécification | `characteristics`, étendue | L’UUID existant désigne toujours la spécification exacte. Une spécification par identité et révision produit. Numéro séquentiel, prédécesseur explicite, auteur, motif et source libre facultative. Tolérances quantitatives ou critère qualitatif. |
| Lien caractéristique–opération | `characteristic_process_links`, conservée | La spécification exacte pointe vers les étapes du processus de sa révision. Les liens historiques restent attachés à leur version. |
| Contexte de révision | `product_revision_contexts`, nouvelle | Une association par révision, site et projet facultatif. Un contexte à l’échelle du site a un projet nul. Les anciens rattachements simples restent en place. |
| Application datée | `product_revision_applicabilities`, nouvelle | Un contexte peut porter plusieurs périodes successives. Chaque décision conserve l’auteur, la date et le motif. La clôture conserve aussi la date de fin initiale. |

```mermaid
erDiagram
    TENANTS ||--o{ PRODUCTS : possede
    TENANTS ||--o{ SITES : regroupe
    SITES o|--o{ PROJECTS : heberge
    PRODUCTS ||--o{ PRODUCT_REVISIONS : versionne
    PRODUCT_REVISIONS o|--o{ PRODUCT_REVISIONS : precede
    PRODUCT_REVISIONS ||--o{ PRODUCT_REVISION_WORKFLOW_EVENTS : historise
    PRODUCTS ||--o{ CHARACTERISTIC_IDENTITIES : definit
    CHARACTERISTIC_IDENTITIES ||--o{ CHARACTERISTICS : specifie
    PRODUCT_REVISIONS ||--o{ CHARACTERISTICS : fige
    CHARACTERISTICS o|--o| CHARACTERISTICS : precede
    CHARACTERISTICS ||--o{ CHARACTERISTIC_PROCESS_LINKS : relie
    PROCESS_STEPS ||--o{ CHARACTERISTIC_PROCESS_LINKS : controle
    PRODUCT_REVISIONS ||--o{ PRODUCT_REVISION_CONTEXTS : utilise
    SITES ||--o{ PRODUCT_REVISION_CONTEXTS : borne
    PROJECTS o|--o{ PRODUCT_REVISION_CONTEXTS : precise
    PRODUCT_REVISION_CONTEXTS ||--o{ PRODUCT_REVISION_APPLICABILITIES : planifie
```

Le catalogue article réutilise `products`. Les références ERP restent prévues sous forme de relations facultatives séparées par organisation, système source et identifiant externe. Le code interne reste distinct de ces références.

La spécification utilise la ligne historique `characteristics`. Chaque ancienne ligne reçoit sa propre identité durable avec la même valeur d’UUID dans la nouvelle table. Après cette première version, l’identité durable reste fixe et chaque version reçoit un nouvel UUID. Une table de spécifications remplaçant les lignes existantes aurait exigé de reprendre les clés des modules et leurs instantanés. Un regroupement automatique par code ou libellé introduirait des filiations non validées. Toute association historique incertaine relève d’un rapprochement humain.

## Versions, applicabilité et concurrence

- Un article et une révision technique peuvent exister avant tout projet. Une organisation peut rattacher une même révision à plusieurs projets et sites autorisés. Le rattachement désigne une version précise et conserve sa provenance, historique ou explicite.
- Une révision peut être rattachée pendant son élaboration. La mise en application exige une révision approuvée et une décision distincte. Les dates définissent un intervalle `[début, fin)`, à partir du jour courant de la base. La fin peut être ouverte. Le dernier jour applicable précède la date de fin.
- Deux périodes ne peuvent pas se chevaucher pour un même article, sur un même site et dans un même projet. Un contexte portant sur le site entier recouvre tous ses projets. Deux projets distincts ou deux sites distincts peuvent utiliser des versions différentes à la même date.
- La base sérialise les décisions pour un même article et refuse les croisements de périodes, y compris lors d’écritures concurrentes. Une clôture conserve l’échéance initiale, son auteur et son motif. Le contrôle compare la fin attendue et refuse une seconde clôture. Une clôture au jour de début annule une période future.
- Les usages historiques continuent de lire la version approuvée à laquelle ils sont liés. La version suivante d’une caractéristique est créée dans une autre révision produit en brouillon. Elle impose un prédécesseur approuvé du même article et un motif. Son approbation reste celle de sa révision produit.
- L’archivage d’un article conserve les références et l’historique. Il ferme les nouvelles créations de révision ou spécification, les nouveaux rattachements et les nouvelles dates d’application. Les décisions déjà enregistrées restent consultables et une période en cours peut être clôturée explicitement.
- Les modifications en brouillon continuent de suivre le service de révision produit existant. La base protège déjà le contenu des révisions approuvées et les liens techniques associés. Les identités et les rattachements sont immuables. La suppression d’une spécification est bloquée dès sa création pour préserver aussi les instantanés qui la référencent sans clé étrangère. L’archive compare la date de modification attendue. La gestion de conflits dans les futurs éditeurs reste à définir.

## Permissions et intégrité

| Action | Contrôle serveur |
| --- | --- |
| Création et édition des brouillons historiques | `reference:write` et règles existantes du référentiel. Le workflow porte ses propres contrôles d’accès. |
| Définir un type d’article, déclarer une spécification enrichie, créer une version successeur | `reference:define` dans la portée organisation. Un rôle projet ne peut jamais la contenir. |
| Soumettre et vérifier/approuver | `workflow:submit` et `workflow:review`, séparation D-10. |
| Consulter le contexte, réutiliser la révision, gérer les dates | `reference:context_read`, `reference:reuse`, `reference:apply`. Les droits de projet exigent aussi la consultation APQP et une affectation active. Le serveur vérifie organisation, site actif, projet actif et appartenance au site. |
| Historique transversal des spécifications, archivage d’article | `reference:history`, `reference:archive` au niveau organisation. |

Les permissions nouvelles sont attribuables dans les catalogues existants. Aucun rôle existant ne les reçoit automatiquement. Un rôle de projet ne lit que les révisions rattachées à son périmètre. Pour rattacher une autre révision, il lui faut une mise à disposition explicite au site par un rôle d’organisation et la révision doit être approuvée. Le rattachement historique au projet reste utilisable dans ce projet. Un rattachement historique au seul site est conservé comme information de provenance. Une mise à disposition explicite peut être enregistrée directement dans les projets concernés par un responsable d’organisation. L’applicabilité et la mise à disposition sont deux opérations distinctes.

Les clés étrangères composites bornent les nouvelles relations à l’organisation. La relation projet impose aussi le site du projet. Les relations historiques caractère–révision, caractère–classe et caractère–symbole gagnent des contrôles composites après la vérification de la reprise. Les contraintes d’unicité et les index soutiennent les recherches par article, version et contexte. Les dépendances nouvelles utilisent `RESTRICT`. Le workflow D-10, les services projet, site et organisation, ainsi que l’autonomie du chef de projet de 02-A sont conservés.

Sur un futur PostgreSQL managé, la RLS pourrait compléter la protection en cas de requête applicative incomplète. Elle demande un contexte d’organisation sur chaque transaction, y compris avec un pool de connexions, des rôles techniques sans contournement courant et des politiques explicites pour les ressources partagées et l’administration. Une recette dédiée devra couvrir les jobs et les accès privilégiés. Cette tranche valide PGlite et conserve le filtrage serveur. Les clés étrangères historiques hors périmètre seront renforcées par étapes après inventaire des données.

## Contrats de traçabilité

| Module | Références préservées et historique figé | Réutilisation et futur impact |
| --- | --- | --- |
| APQP | Projet et site, UUID de révision et de spécification, lien vers l’opération. La revue de jalon conserve la décision et l’instantané des livrables. | Rattacher explicitement la révision dans le futur parcours. Conserver le lien entre jalon, projet et révision utilisée au moment de la revue. |
| AMDEC | Révision produit, version AMDEC, chaîne/cause, opération et UUID de la spécification. Les approbations et artefacts restent attachés à leur version. | Détecter les causes qui utilisent la version précédente. Une adaptation produit une proposition ou une nouvelle AMDEC et suit D-11. D-12 garde ses modèles génériques versionnés. |
| Plan de surveillance | Révision du plan, AMDEC source exacte, contrôle source, ligne, opération et spécification. | Comparer les liens de provenance et préparer une nouvelle révision. Conserver D-13 et le refus de publication de D-14. |
| MSA | Étude, instrument, étalonnage rattaché lorsque disponible, version du jeu de règles, spécification et contexte applicable. | Réévaluer la couverture d’une nouvelle tolérance sans reprendre implicitement la validité de l’ancienne étude. L’ancienne étude et ses résultats restent attribués. |
| SPC | Mesure brute, spécification exacte, instrument, site/projet et, lorsque fournie, ligne du plan. La série, la règle et le résultat historique restent associés aux IDs d’origine. | Séparer les séries, les rapports et l’évaluation de capabilité par spécification. L’ingestion conserve le contrôle de validité MSA. |
| PPAP / FAI | Soumission, révision produit approuvée, versions et IDs de preuves, PSW et caractéristiques FAI. Une soumission signée reste gelée. | Préparer un impact ou une nouvelle soumission à partir du différentiel, avec décision humaine. Le PSW et les preuves anciennes restent pointeurs de la version d’origine. |
| Mobile | Site, projet, version du plan, spécifications précises, paquet et ETag, mutation idempotente. | Un changement de référence doit produire un nouveau paquet ou une proposition de synchronisation. Les paquets restent non publiables selon D-14. |

Les modules gardent les requêtes historiques sur les rattachements simples. Les nouvelles associations sont utilisables par les services 02-B et leur future intégration se fera au cas par cas. En particulier, rattacher une révision à un deuxième projet ne crée aucune AMDEC, mesure, soumission ou publication et ne rebranche aucune preuve.

## Migration et restauration

La nouvelle migration est [0026_industrial_reference.sql](../packages/db/migrations/0026_industrial_reference.sql). Le runner existant l’applique dans une transaction et consigne son nom. L’option interne `through` permet de reproduire la borne `0025_scoped_governance_roles.sql` pour les tests.

1. Vérifier l’appartenance des révisions et spécifications, y compris la classe et le symbole. Si une incohérence critique existe, la migration échoue avec l’UUID et annule toutes ses écritures.
2. Reporter une identité par spécification existante sans modifier les clés. Conserver les valeurs techniques, leurs dates et leurs références. Les anciens articles prennent le type `unclassified`. Les données sans auteur historique gardent une valeur nulle.
3. Reporter les contextes site/projet historiques cohérents, sans déduire de période d’application. Les rattachements incomplets ou incohérents restent dans les anciennes colonnes. L’absence du nouveau contexte les signale pour examen.
4. Appliquer les contraintes composites et remettre en service le garde de révision après la reprise. Relancer le runner pour vérifier l’idempotence.

La requête suivante identifie les rattachements historiques à rapprocher manuellement. Elle n’écrit rien.

```sql
SELECT r.id, r.tenant_id, r.site_id, r.project_id
FROM product_revisions r
WHERE (r.site_id IS NOT NULL OR r.project_id IS NOT NULL)
  AND NOT EXISTS (
    SELECT 1 FROM product_revision_contexts c
    WHERE c.tenant_id = r.tenant_id AND c.product_revision_id = r.id AND c.origin = 'legacy'
  );
```

Pour une future migration persistante, relever la valeur effective de `PGLITE_DATA_DIR` et de `ATTACHMENT_STORAGE_DIR` depuis le lanceur et ses fichiers d’environnement. Arrêter le serveur avec Ctrl+C et vérifier la fin des processus associés. Copier la base fermée et les pièces jointes privées dans un emplacement sauvegardé, ignoré par Git. Vérifier les empreintes, restaurer dans un autre dossier, appliquer et vérifier les migrations sur la restauration. En cas d’échec, conserver la sauvegarde et la base source. Une restauration de production doit remettre ensemble le répertoire de base et le stockage privé pris au même point.

Pour cette tranche, la base source était `.data/pglite-plateforme-test`. Le serveur du port 3001 a été arrêté par Ctrl+C. Les 1 539 fichiers de la copie dans `.data/backups/chantier-02-b-20261213-233007` ont été comparés par SHA-256. Aucun répertoire de pièces jointes privées n’existait au chemin configuré et la table des pièces jointes était vide. Sur la restauration isolée `.data/chantier-02-b-restauration-finale`, la migration et sa relance ont conservé les empreintes des lignes historiques contrôlées, dont 5 organisations, 11 utilisateurs, 3 sites, 2 projets et 137 événements d’audit. La base locale contenait zéro article, révision produit et document Core Tools. Les preuves industrielles ont donc été vérifiées sur une seconde restauration, issue du jeu historique automatisé. La base source est restée au schéma antérieur et les empreintes de ses fichiers concordent toujours avec la sauvegarde.

## Recette et couverture

- [Test sur schéma neuf](../apps/web/src/server/industrial-reference.test.ts) : MEGA INDUSTRIES, deux sites, trois projets, article CAB-001, révisions A et B approuvées, C en brouillon, CAR-001 de 1,80 ± 0,05 mm puis 1,80 ± 0,02 mm. Une seconde organisation utilise les mêmes codes avec ses propres UUID. Le test couvre l’attribution de rôles, l’isolation, les fenêtres concurrentes, les dates de bascule, l’historique et l’archivage.
- [Tests de migration](../packages/db/src/industrial-reference-migration.test.ts) : sauvegarde et restauration PGlite sur le schéma `879c244`, comparaison des instantanés et des références APQP, AMDEC, PDS, MSA, SPC, PPAP, FAI et mobile, relance sans doublons, rollback sur incohérence. La base restaurée reprend des données de recette reproductibles, sans utiliser le seed pour la migration.
- **TRA-01** avance sur l’identité article, la révision et la spécification. Les moyens, les postes et le catalogue complet restent à implémenter.
- **CA-02** est vérifié pour la conservation des IDs et spécifications entre modules. La présentation du graphe d’impact reste à livrer.
- **CA-04** est vérifié pour la révision produit, la création d’un successeur et la protection des preuves contrôlées.
- **CA-09** est vérifié pour les rattachements, les décisions datées et les archives de cette tranche. L’audit et les approbations historiques demeurent liés aux versions d’origine.
- **CA-03** reste partiel. La cohérence et les blocages PDS existants sont couverts par la non-régression. La publication et la vérification transversale restent hors périmètre de 02-B.

| Vérification | Résultat |
| --- | --- |
| Vitest en PGlite isolé | 164 tests sur 36 suites, dont les tests du référentiel, de migration et de non-régression des Core Tools et de la gouvernance |
| TypeScript | Vérification récursive des workspaces |
| Biome | 280 fichiers contrôlés sur une copie avec fins de ligne LF. Le contrôle direct de la copie de travail Windows signalait les fins CRLF existantes. |
| Build de production | Next.js 16.5.1, compilation, TypeScript et génération terminés |

Les contrôles ont porté sur les migrations, les services et le build. La recette des écrans dans un navigateur et la compatibilité PostgreSQL managé restent à vérifier.

Les fichiers modifiés couvrent le [service de contexte et d’application](../apps/web/src/server/industrial-reference.ts), les [créations du référentiel](../apps/web/src/server/reference-services.ts), la [migration](../packages/db/migrations/0026_industrial_reference.sql), le [runner](../packages/db/src/migrate.ts), le [schéma Drizzle](../packages/db/src/schema.ts), les [permissions](../packages/domain/src/permissions.ts) et leur [catalogue](../packages/domain/src/permission-catalog.ts), les [validations](../packages/validation/src/reference.ts) et leurs [exports](../packages/validation/src/index.ts), les deux tests ci-dessus ainsi que [AGENTS](../AGENTS.md), le [README](../README.md), le [modèle de données](MODELE-DONNEES.md) et le [plan](PLAN-IMPLEMENTATION.md).

Commandes de recette depuis la racine, sous PowerShell.

```powershell
pnpm exec vitest run apps/web/src/server/industrial-reference.test.ts packages/db/src/industrial-reference-migration.test.ts --pool=threads --maxWorkers=2
$env:ATTACHMENT_STORAGE_DIR = '.data/chantier-02-b-fichiers'
.\scripts\dev-local.ps1 -DataDir '.data/chantier-02-b-restauration-finale' -Port 3001 -PublicUrl 'http://localhost:3001' -MailProvider local -LocalMailDir '.data/chantier-02-b-mail'
```

Avec un compte autorisé sur une base isolée, ouvrir `/reference` pour consulter les articles et les révisions, créer une caractéristique dans un brouillon et ouvrir `/reference/revisions/[id]` pour soumettre puis vérifier la révision avec un ingénieur qualité distinct. Ouvrir `/apqp` pour retrouver les projets existants et la gestion d’équipe. Le catalogue d’administration permet de configurer les nouvelles permissions sur les rôles personnalisés. Les opérations de rattachement, les dates d’application et l’historique des spécifications nouvelles se recettent par les tests des services. Les écrans existants n’exposent pas encore ces opérations.

## Modèle cible et passage à 02-C

| Extension prévue | Relation à introduire ultérieurement |
| --- | --- |
| Clients, exigences, fournisseurs qualité | Tiers canoniques par tenant et versions d’exigences ou de qualification. Associations explicites à l’article, au site et à la révision. Rattacher les profils PPAP et symboles existants après rapprochement. |
| Familles et nomenclatures | Hiérarchie de familles et appartenance d’article. Nomenclature versionnée avec parent, enfant, quantité, unité et prévention des cycles. Conserver les imports plats comme sources versionnées. |
| Documents techniques | Identité documentaire et révisions référencées par UUID. Réutiliser les pièces jointes privées et leurs versions. Porter les identifiants externes dans des relations dédiées. |
| Gammes, opérations, ateliers, lignes et postes | Identités et révisions de gamme, opérations versionnées et affectations datées au site/atelier/ligne/poste. Les anciens processus, étapes et liens 4M restent les premières sources à reprendre. |
| Moyens, instruments et métrologie | Machine, équipement et outillage en catalogue séparé. Réutiliser le registre MSA et ses étalonnages append-only. Affecter les moyens par opération et période. |
| Caractéristiques, relations et unités | Dictionnaire d’unités et relations typées entre caractéristiques. Sources structurées et spécifications qualitatives détaillées à traiter au chantier 02-H, avec mapping explicite des versions. |
| Modifications et dépendances | Liens vers les UUID de versions exactes et événements de proposition. Construire l’analyse d’impact à partir de ces relations et soumettre chaque propagation à une décision humaine. |

Pour 02-C, utiliser les contrats de consultation par contexte pour construire la liste d’articles et les détails de révision. Montrer séparément l’approbation, les rattachements, la période applicable et la spécification utilisée. Prévoir une sélection des révisions mises à disposition, une vue d’historique selon les droits et des messages qui distinguent un accès absent d’un contexte sans données lorsque la visibilité le permet. Les écrans depuis le référentiel ou les modules devront appeler les mêmes services.

Le projet APQP actuel exige un site et un modèle actifs et crée un projet actif. Pour la future alimentation progressive, introduire un projet brouillon avec une validation dédiée au moment de l’activation, puis y rattacher les références. Conserver les contrôles métier du parcours actif et définir la gestion des rattachements avant affectation à un site. Le support d’ERP, les interfaces communes, la saisie de masse et le moteur d’impact transversal restent à planifier dans leurs chantiers respectifs.
