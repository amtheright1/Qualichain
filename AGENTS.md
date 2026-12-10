# Instructions de l'agent de développement

## État du dépôt (vérifié le 2026-12-10)

- L'**incrément 1** est livré : monorepo pnpm, application web Next.js 16, coquille Expo, authentification e-mail/mot de passe, sessions, multi-tenant, rôles et permissions serveur, journal d'audit, i18n FR/EN, migrations et jeu de démonstration.
- L'**incrément 2** est livré : référentiel produit/révisions, processus, étapes et éléments 4M, caractéristiques CC/SC/KC à identité stable, liens caractéristique ↔ étape, catalogues configurables par tenant, écrans web de consultation/gestion, audit et permissions `reference:*`. Il couvre TRA-01 et APQP-04 pour la partie référentiel, et prépare TRA-08.
- L'**incrément 3** est livré pour le vertical slice `ProductRevision` : workflow brouillon → revue → approbation applicative, demande de corrections/retrait, journal append-only, verrouillage des révisions approuvées et aperçu d'impact des références du référentiel. Il couvre TRA-03/04/05 et CA-04/09 pour ce vertical slice ; D-10 réserve l'approbation à un ingénieur qualité distinct du dernier soumetteur. Ce n'est pas une signature à valeur juridique.
- L'**incrément 4** est livré pour le cœur APQP (APQP-01 à APQP-03, plus la lecture APQP-04) : création d'un projet depuis un modèle versionné du tenant (`DEMO-GENERIC-5`, cinq phases et livrables explicitement non normatifs), équipe projet issue des adhésions autorisées, planning de phases et vue Gantt, affectation des livrables, revue de jalon append-only avec instantané des livrables et blocage de la phase suivante après `stop`. Les décisions de jalon sont des événements applicatifs, sans valeur juridique affirmée ; AMDEC, plan de surveillance, MSA, SPC et PPAP restent hors périmètre.
- L'**incrément 5** est livré pour APQP-05 et APQP-06 : registre des risques avec cotation configurable par tenant (score déterministe probabilité × gravité, bandes optionnelles), responsables et échéances, métriques programme calculées à une date de référence, import de plans PDF/DXF et de nomenclatures CSV liés à une révision produit, stockage privé, URL signée courte durée, versions immuables et articles de nomenclature append-only. Aucun seuil qualité, antivirus réel, moteur OCR ou contenu normatif n'est fourni.
- L'**incrément 6** ajoute le backend AMDEC cœur et les écrans web FR/EN pour AMD-01 à AMD-05 : documents DFMEA/PFMEA, navigation de travail en sept étapes, structure/fonctions/chaînes de défaillance, S/O/D et AP configurables par tenant, RPN déterministe, actions avec responsable, échéance, statut et pièce jointe en preuve, recotation historisée, bibliothèque de modes/causes et référence à l'ID canonique de caractéristique. Le profil `DEMO-FMEA-10` est **DÉMO — non normatif**, sans critère ni règle AP prédéfinis ; AP reste vide sans règle correspondante. À la clôture de l'incrément 6, les sept étapes n'étaient pas une approbation et aucun export n'était livré.
- L'**incrément 7** ajoute la revue applicative de l'AMDEC par un ingénieur qualité distinct du soumetteur (D-11), l'export XLSX/PDF d'une version approuvée via deux modèles génériques versionnés **DÉMO — non normatifs** (D-12), et le lien NC/réclamation → chaîne → proposition avec différence avant/après. Un relecteur humain distinct de l'auteur de la proposition accepte ou refuse ; l'acceptation crée une nouvelle AMDEC brouillon, sans approbation automatique. AMD-06, AMD-07 et TRA-06 partiel ; CA-04/09 vérifiés uniquement sur ce vertical slice.
- L'**incrément 8** est un backend PDS : génération de brouillons depuis les contrôles explicites d'une PFMEA approuvée, liens à la caractéristique canonique, critères et ordre des quatre phases configurés par le tenant, lignes obligatoires, moteur de cohérence calculé à la demande et aperçu/proposition de nouvelle révision après changement PFMEA. La publication reste fermée jusqu'aux modules MSA, étalonnage et poste/mobile (D-13/D-14). PDS-01/02/03 et TRA-02/03 partiels ; PDS-04/05 ne livrent que des contrats non publiables.
- L'**incrément 9** est livré pour MSA-01/02/03/05 (backend partiel) et D-07 : migration `0014_msa_core.sql`, calculateurs R&R ANOVA/moyenne-étendue et Kappa dans `packages/quality`, parc d'instruments, étalonnages append-only, échéances, études et validité SPC à une date de référence ; écrans FR/EN `/msa`, `/msa/rules` et `/msa/instruments/[id]`. Les seuils restent fournis par le tenant ; sans règle validée la validité est refusée par défaut. Aucun SPC.
- L'**incrément 10** ajoute MSA-04 (biais, linéarité, stabilité) : calculateurs déterministes dans `packages/quality`, études figées côté serveur, types d'étude et métriques dans les écrans FR/EN, migration `0015_msa_bias_linearity_stability.sql` unique. Tous les résultats restent exploratoires et **DÉMO — non normatifs**, sans seuil ni jeu de référence incorporé ; aucun SPC.
- L'**incrément 11** livre SPC-01 à SPC-05 avec backend et écrans FR/EN : mesures brutes immuables et ingestion idempotente, cartes X-bar/R et individus avec constantes fournies par le tenant, moteur de règles d'alarme configurable, alertes/réactions/outbox, capabilité et test de normalité Jarque-Bera dans `packages/quality`, migration unique `0016_spc_core.sql`, écrans `/spc`, `/spc/characteristics/[id]` et `/spc/alerts`. Le blocage serveur réutilise `assessInstrumentForSpc` (dérogation active acceptée) et reste visible avant saisie ; aucun SPC-06, dispatcher de notification, constante normative ou référentiel validé n'est fourni.
- L'**incrément 12** ajoute SPC-06 : annotations de carte append-only (lot, outil, réglage, autre) liées à une mesure et/ou une date, avec utilisateur et horodatage, migration unique `0017_spc_annotations.sql`, service `spc-annotation-services.ts`, écran `/spc/characteristics/[id]/annotations` et rappel sur la fiche caractéristique. L'annotation ne modifie jamais la valeur brute, ne crée aucune approbation et reste **DÉMO — non normative** ; elle est bornée par le tenant, le site et l'accès projet.
- L'**incrément 13** livre le contrat mobile, la couche hors ligne et les écrans Expo FR/EN : migration unique `0018_mobile_sync.sql` (`mobile_work_packages`, `mobile_sync_mutations` append-only), service `mobile-sync-services.ts` (paquet de travail borné projet/site avec `etag`/version, ingestion idempotente par `clientMutationId` et empreinte de contenu), dans `apps/mobile/src/offline` le schéma SQLite, le dépôt outbox et la reprise/déduplication, et dans `apps/mobile` les écrans paquet de travail, saisie mesure atelier avec pavé numérique à gros boutons et file outbox (`pending`/`synced`/`conflict`/`rejected`), avec bannière **DÉMO — non publiable** et bascule FR/EN. Aucune caméra/micro, scan QR, push réel ni publication PDS-05 : les paquets restent **DÉMO — non publiables**. L'ingestion réutilise `ingestMeasurement` (porte MSA et mesures brutes inchangées) et exige `quality:write` ; l'accès au paquet accepte `mobile:use`, `control_plan:read` ou `quality:read`.
- L'**incrément 14** ajoute les compléments mobile MOB-04 et MOB-07 sans SDK natif lourd ni migration serveur : adaptateur d'instrument connecté simulé (Bluetooth/USB factices, device ID local, valeur brute conservée sans correction, attribution de la lecture et repli manuel par pavé), lecteur d'instructions et galerie d'étalons visuels limités aux versions approuvées du poste, cache SQLite des seules métadonnées de version (`offline_documents`) et journal d'accès de session. Les pièces jointes sont des contrats de métadonnées sans média binaire ; tous les contenus restent **DÉMO — non normatifs**, non publiables, sans transport HTTP réel.
- L'**incrément 15** a d'abord livré le backend PPAP : migration unique `0019_ppap_core.sql`, service `apps/web/src/server/ppap-services.ts`, permissions `ppap:read/manage/sign` et catalogue démo `DEMO-PPAP-18`. Il couvre PPAP-01 à PPAP-03 côté service (profil client versionné, 18 éléments configurables, règles de niveau 1–5 saisies par le tenant, dossier lié à une révision produit approuvée, statut et provenance par référence, PSW applicatif append-only) et vérifie CA-08 côté service. Aucune matrice normative, aucun export FAI, aucun partage client et aucune valeur juridique de signature ne sont fournis.
- Les **écrans web PPAP** prolongent l'incrément 15 : `/ppap`, `/ppap/profiles`, `/ppap/projects/[id]` et `/ppap/projects/[id]/submissions/[submissionId]`, avec création de profils depuis les 18 éléments démo, configuration des niveaux, dossiers, statuts/provenance/manquants et PSW applicatif gelé ; FR/EN et avertissements non normatifs. Le backend 15 et les incréments 1–14 restent inchangés.
- L'**incrément 16** ajoute des compléments PPAP-04/05 **partiels** : FAI générique `DEMO-FAI-3` en trois vues de démonstration (jamais les formulaires EN9102 officiels), mapping par ID canonique et déclarations sans verdict ; accès temporaire nominatif réservé aux consultants/auditeurs déjà membres du tenant/site, révocation et retour attribué append-only. Le dossier PPAP signé reste gelé. Aucun partage anonyme/public, portail client externe, export PDF lourd ni approbation qualité implicite.
- L'**incrément 17** livre une vue opérationnelle en lecture seule pour TRA-07 **partiel** : cartes APQP/AMDEC/SPC/PPAP et tableau alertes/Cpk sur `/dashboard`, issus de projets accessibles tenant/site/équipe avec permissions serveur par module. Sans migration ni seuil RAG/objectif, les Cpk restent exploratoires et **DÉMO — non normatifs**. Les bibliothèques, NC complémentaires et la finition globale TRA-06/08/09 du plan ne sont pas déclarées livrées par cette vue.
- L'**incrément 18 V2** isole TRA-10 et PPAP-06 **partiels** : suggestions AMDEC `DEMO-LOCAL-1` déterministes sans LLM externe et événements de changement PPAP déclarés manuellement, évalués par règles du tenant versionnées. Les propositions restent en brouillon jusqu'à une décision explicite d'un autre humain, auditée ; une acceptation ne modifie ni l'AMDEC ni le dossier PPAP signé et ne crée pas de resoumission.
- L'**incrément 19 V2** ajoute TRA-11 **partiel** avec un quiz fil rouge `DEMO-RAMAQS-THREAD` v1, score brut et tentatives append-only attribuées/isolées tenant/site/utilisateur ; une démonstration arabe RTL est limitée à `/v2/training?lang=ar` (`lang`/`dir` du contenu, traductions propres). Les écrans existants et le sélecteur FR/EN restent inchangés ; aucune certification ni effet qualité.
- Les décisions D-01 à D-09 ont été validées le 2026-12-07 et D-10 à D-14 le 2026-12-09 dans `docs/DECISIONS-ET-QUESTIONS.md` ; le plan directeur et la couverture des 56 exigences sont dans `docs/PLAN-IMPLEMENTATION.md`. Suivre ces documents avant tout nouvel incrément.
- Le besoin est transcrit dans `cahier_des_charges_core_tools.md` (racine) ; l'original est `sources/CDC- Application web et mobile de digitalisation des Core Tools.pdf`. `sources/EXIGENCES-ORIGINE.md` est un index d'IDs/priorités, pas le texte complet.
- `PROMPT-AGENT.md` est un prompt de démarrage, pas une source d'exigences.
- L'incrément 1 ne couvre aucune exigence métier APQP/AMDEC/PDS/MSA/SPC/PPAP. L'incrément 2 n'implémente pas encore les instruments ni les postes de travail de TRA-01. L'incrément 4 ne fournit que le cœur APQP ; aucun contenu AMDEC, plan de surveillance, MSA, SPC ou PPAP n'est implémenté. L'incrément 5 ne couvre que le registre des risques et les fichiers produit (plans/nomenclatures) ; il n'implémente ni AMDEC, ni plan de surveillance, ni MSA, ni SPC, ni PPAP.

## Commandes réelles

Prérequis : Node.js ≥ 22, pnpm 12.26.0. Aucun PostgreSQL ni Docker n'est nécessaire : le développement local utilise PGlite (WASM).

```bash
pnpm install          # dépendances de tous les workspaces
pnpm db:migrate       # applique packages/db/migrations
pnpm db:seed          # crée les 2 tenants et 9 comptes de démonstration
pnpm dev              # web Next.js sur http://localhost:3000
pnpm dev:mobile       # Expo (démarrage du shell mobile)
pnpm lint             # Biome check (format + lint)
pnpm format           # Biome format --write
pnpm typecheck        # tsc --noEmit dans chaque workspace
pnpm test             # Vitest, suite complète
pnpm test:watch       # Vitest en surveillance
pnpm build            # build de production Next.js
pnpm exec vitest run apps/web/src/server/services.test.ts   # test ciblé
pnpm exec vitest run apps/web/src/server/product-revision-workflow.test.ts apps/web/src/server/reference-services.test.ts packages/domain/src/permissions.test.ts packages/validation/src/workflow.test.ts
pnpm exec vitest run apps/web/src/server/apqp-services.test.ts             # test APQP ciblé
pnpm exec vitest run apps/web/src/server/apqp-risk-services.test.ts apps/web/src/server/attachment-services.test.ts  # tests risques/fichiers ciblés
pnpm exec vitest run apps/web/src/server/fmea-services.test.ts  # test AMDEC ciblé
pnpm exec vitest run apps/web/src/server/fmea-increment7.test.ts  # test incrément 7 ciblé
pnpm exec vitest run apps/web/src/server/control-plan-services.test.ts  # test incrément 8 ciblé
pnpm exec vitest run apps/web/src/server/msa-services.test.ts  # test incréments 9-10 ciblé
pnpm exec vitest run apps/web/src/server/spc-services.test.ts  # test incrément 11 ciblé
pnpm exec vitest run apps/web/src/server/ppap-services.test.ts  # test incrément 15 ciblé
pnpm exec vitest run apps/web/src/server/ppap-increment16.test.ts  # test incrément 16 ciblé
pnpm exec vitest run apps/web/src/server/dashboard-services.test.ts  # test incrément 17 ciblé
pnpm exec vitest run apps/web/src/server/v2-proposal-services.test.ts  # test incrément 18 ciblé
pnpm exec vitest run apps/web/src/server/v2-training-services.test.ts  # test incrément 19 ciblé
pnpm exec vitest run apps/web/src/server/mobile-sync-services.test.ts apps/mobile/src/offline/offline.test.ts apps/mobile/src/offline/document-cache.test.ts apps/mobile/src/domain/measurement.test.ts apps/mobile/src/domain/instrument.test.ts apps/mobile/src/domain/work-package.test.ts apps/mobile/src/domain/outbox.test.ts apps/mobile/src/domain/documents.test.ts apps/mobile/src/i18n/messages.test.ts  # tests mobiles/sync ciblés
pnpm exec vitest run apps/web/src/server/mobile-sync-services.test.ts apps/web/src/server/mobile-sync-http.test.ts apps/mobile/src/sync/http-transport.test.ts apps/mobile/src/offline/offline.test.ts apps/mobile/src/offline/document-cache.test.ts apps/mobile/src/domain/measurement.test.ts apps/mobile/src/domain/instrument.test.ts apps/mobile/src/domain/work-package.test.ts apps/mobile/src/domain/outbox.test.ts apps/mobile/src/domain/documents.test.ts apps/mobile/src/i18n/messages.test.ts  # transport HTTP + tests mobiles/sync ciblés
pnpm exec vitest run apps/web/src/server/apqp-services.test.ts packages/domain/src/permissions.test.ts
pnpm --filter @qualichain/mobile exec expo install expo-sqlite   # dépendance SQLite native (une fois)
pnpm --filter @qualichain/mobile exec expo export --platform android --output-dir dist   # bundle mobile
```

La base locale est unique et ancrée à la racine du monorepo : `.data/pglite`. Le web, les scripts CLI et les tests utilisent le même chemin quel que soit le répertoire d'exécution. `AUTH_SECRET` est lu depuis `.env` à la racine (voir `.env.example`) ; en CI il est fourni par l'environnement.

## Arborescence retenue

```text
apps/
  web/                  Next.js 16 App Router, UI FR/EN, actions serveur
  mobile/               Expo SDK 54, écrans terrain FR/EN + couche hors ligne SQLite/outbox
packages/
  auth/                 bcrypt, jetons et hachage de session
  db/                   schéma Drizzle, migrations SQL, client PGlite, seed
  domain/               rôles, permissions, libellés
  quality/              calculateurs MSA déterministes sans seuil normatif incorporé
  validation/           schémas Zod partagés
docs/                   exigences, architecture, décisions, plan
sources/                PDF original et index des exigences
images/                 logo source `qualichain-logo.png` (copie de `logo1.png`)
apps/web/public/brand/  logo servi par l'interface web
.github/workflows/ci.yml
```

## Comptes de démonstration

Mot de passe commun : `Demo1234!`. Les comptes sont fictifs et les données ne sont pas normatives.

| Compte | Rôle | Organisation |
| --- | --- | --- |
| `admin@demo.qualichain.local` | Administrateur client | RAMAQS Démo |
| `chef@demo.qualichain.local` | Chef de projet | RAMAQS Démo |
| `qualite@demo.qualichain.local` | Ingénieur qualité | RAMAQS Démo |
| `methodes@demo.qualichain.local` | Méthodes | RAMAQS Démo |
| `operateur@demo.qualichain.local` | Opérateur | RAMAQS Démo |
| `atelier@demo.qualichain.local` | Responsable atelier | RAMAQS Démo |
| `auditeur@demo.qualichain.local` | Auditeur | RAMAQS Démo |
| `consultant@demo.qualichain.local` | Consultant | RAMAQS Démo + Nova Aéro Démo |
| `auditeur.nova@demo.qualichain.local` | Auditeur | Nova Aéro Démo |

## Vérifications exécutées (incrément 1)

- `pnpm install` : OK.
- `pnpm db:migrate` : OK ; migration `0000_init.sql` appliquée.
- `pnpm db:seed` : OK ; 2 tenants, 2 sites, 9 utilisateurs, 10 appartenances. Deuxième exécution : 0 enregistrement créé (idempotent).
- `pnpm typecheck` : OK sur `apps/web`, `apps/mobile` et les quatre packages.
- `pnpm lint` : OK, 74 fichiers contrôlés.
- `pnpm test` : OK, 2 fichiers / 23 tests (isolation multi-tenant, permissions, sessions, audit, rotation de mot de passe, politiques de rôles).
- `pnpm build` : OK ; routes `/`, `/login`, `/register`, `/dashboard`, `/sites`, `/users`, `/audit`, `/settings`.
- `expo export --platform android` : OK ; bundle Hermes de 1,73 Mo généré.
- Vérification navigateur sur `next start` : connexion admin, rendu des cinq écrans applicatifs, refus serveur de `/users` pour un opérateur, bascule Nova Aéro → RAMAQS pour le consultant, bascule FR/EN, navigation filtrée par permissions, aucune erreur console.

## Vérifications exécutées (incrément 2)

- `pnpm db:migrate` : OK ; migration `0001_reference.sql` appliquée (projets, produits, révisions, processus, étapes, catégories 4M, éléments de travail, classes, symboles client, caractéristiques, liens).
- `pnpm db:seed` : OK ; 52 créations (catalogues, projet, produit/révision, processus, étapes 4M, caractéristiques, liens). Deuxième exécution : 0 création (idempotent).
- `pnpm lint` : OK, 87 fichiers contrôlés.
- `pnpm typecheck` : OK sur `apps/web`, `apps/mobile` et les quatre packages.
- `pnpm test` : OK, 4 fichiers / 38 tests (isolation multi-tenant, permissions `reference:*`, identité stable, validations croisées, politiques de rôles).
- `pnpm build` : OK ; 13 routes dont `/reference`, `/reference/processes`, `/reference/characteristics/[id]`, `/reference/settings`.
- Recette navigateur sur `next start` puis `pnpm dev` : connexion admin, rendu des quatre écrans référentiel, refus serveur de `/reference` pour un opérateur, onglets visibles selon les permissions (auditeur : consultation seule, aucun formulaire), bascule FR/EN, message de validation serveur sur code invalide, logo 40×40 avec `alt` traduit et ratio conservé, aucune erreur console sur les écrans vérifiés.

## Vérifications exécutées (incrément 3)

- `pnpm db:migrate` : OK ; migrations `0002_product_revision_workflow.sql` et `0003_product_revision_draft_edits.sql` appliquées.
- `pnpm lint` : OK, 94 fichiers contrôlés ; `pnpm typecheck` : OK sur tous les workspaces.
- Tests ciblés workflow/référentiel/permissions/validation : OK, 31 tests ; `pnpm test` seul : OK, 6 fichiers / 51 tests.
- Édition brouillon : ajoutée avec motif obligatoire, audit transactionnel, contrôle de concurrence sur le libellé et verrouillage hors état brouillon.

## Limites connues de l'incrément 3

- Le vertical slice porte sur les révisions produit seulement : les autres documents utilisent encore leurs propres statuts ou sont implémentés dans les incréments suivants.
- L'approbation est un événement applicatif tracé avec séparation soumetteur/relecteur ; elle ne constitue pas une signature électronique à valeur juridique.
- L'analyse d'impact couvre les processus, étapes, éléments 4M, caractéristiques et liens du référentiel ; APQP, AMDEC, plan de surveillance, SPC et PPAP ne sont pas encore implémentés.
- `pnpm build` : OK ; nouvelle route `/reference/revisions/[id]` incluse.
- Recette navigateur sur serveur de production local : vue référentiel et processus conservés ; fiche workflow et aperçu d'impact ouverts ; FR/EN basculés puis retour FR ; aucune mutation soumise, aucune erreur console sur les pages vérifiées.

## Vérifications exécutées (incrément 4)

- `pnpm db:migrate` : OK ; migrations `0004_apqp_core.sql` et `0005_apqp_demo_template_backfill.sql` appliquées.
- `pnpm db:seed` : OK ; 24 créations (modèle `DEMO-GENERIC-5`, phases/livrables du projet fil rouge, équipe) puis 0 à la seconde exécution (idempotent).
- `pnpm lint` : OK, 104 fichiers contrôlés ; `pnpm typecheck` : OK sur tous les workspaces.
- Test APQP ciblé `apps/web/src/server/apqp-services.test.ts` : OK, 4 tests ; avec `packages/domain/src/permissions.test.ts` : OK, 15 tests ; `pnpm test` seul : OK, 7 fichiers / 56 tests.
- `pnpm build` : OK ; routes `/apqp` et `/apqp/projects/[id]` ajoutées.
- Recette navigateur sur serveur de production local : liste `/apqp` et fiche projet ouvertes, cinq phases et cinq livrables démo affichés, Gantt rendu, mentions « DÉMO — non normative » et « décision applicative sans valeur juridique » visibles, FR/EN basculés, aucune mutation soumise, aucune erreur console.

## Limites connues de l'incrément 4

- Seul le cœur APQP est livré (APQP-01 à APQP-03 et lecture APQP-04) : aucun contenu AMDEC, plan de surveillance, MSA, SPC ni PPAP.
- Le seul modèle disponible est `DEMO-GENERIC-5` : cinq phases et livrables placeholders non normatifs ; les modèles AIAG, AS9145 ou client exigent des contenus fournis et autorisés, et aucun écran de gestion de modèles n'est livré.
- La revue de jalon est un événement applicatif consigné par le chef de projet ; quorum, délégation et valeur juridique de signature restent à valider (`docs/DECISIONS-ET-QUESTIONS.md`).
- Le Gantt est une vue en lecture des dates de phases saisies ; il n'y a ni dépendances entre tâches, ni réordonnancement par glisser-déposer, ni calendrier ouvré.
- Pas de suppression de projet/phase/livrable ; les revues de jalon sont append-only et les composants de la phase ne se modifient que par les actions prévues.
- Aucun test E2E Playwright ni test de composant React : la recette navigateur reste manuelle.

## Vérifications exécutées (incrément 5)

- `pnpm db:migrate` : OK ; migration `0006_apqp_risks_attachments.sql` appliquée (profils de cotation, bandes, risques projet, pièces jointes, articles de nomenclature, triggers append-only).
- `pnpm db:seed` : OK ; 2 créations (profils de cotation `DEMO-RISK-5` pour RAMAQS et Nova Aéro) puis 0 à la seconde exécution (idempotent).
- `pnpm lint` : OK, 117 fichiers contrôlés ; `pnpm typecheck` : OK sur tous les workspaces.
- Tests ciblés `apqp-risk-services.test.ts` et `attachment-services.test.ts` : OK, 6 tests ; suite ciblée risques/fichiers/APQP/permissions/validation : OK, 5 fichiers / 23 tests.
- `pnpm build` : OK ; routes `/apqp`, `/apqp/projects/[id]`, `/apqp/projects/[id]/risks`, `/apqp/projects/[id]/files`, `/apqp/projects/[id]/files/[attachmentId]` et `/api/attachments/[id]/download` incluses.
- Aucune recette navigateur pour cet incrément : les vérifications sont serveur, tests automatisés et build.

## Limites connues de l'incrément 5

- Le profil `DEMO-RISK-5` (échelle 1–5, sans bande) est non normatif ; aucun seuil faible/moyen/élevé n'est fourni. Un tenant doit configurer ses bandes avant qu'un libellé n'apparaisse.
- Le score de risque est uniquement probabilité × gravité ; aucune pondération, occurrence/détection AMDEC ou Action Priority n'est implémentée.
- Les métriques programme sont des agrégats de lignes accessibles (projets, phases, livrables, jalons STOP, risques) ; elles ne constituent pas un tableau de bord temps réel ni un calcul qualité validé.
- L'interface ne permet pas encore de créer ou modifier un profil de cotation ni ses bandes : le service existe et est testé, mais aucun écran de configuration n'est livré.
- Le stockage des fichiers est local et privé sous `.data/attachments` (ou `ATTACHMENT_STORAGE_DIR`) ; aucun stockage objet, chiffrement au repos, antivirus, OCR ou conversion DXF n'est intégré. Le contrôle antivirus reste obligatoire avant un usage réel.
- Les types autorisés sont PDF, DXF, CSV, TXT, PNG, JPG/JPEG, avec contrôle des octets d'en-tête pour les formats binaires ; aucun autre format (DWG, XLSX, STEP) n'est accepté.
- L'aperçu est textuel et limité aux 8192 premiers octets ; les PDF et images ne sont pas rendus dans l'interface, seul le téléchargement protégé est proposé.
- L'import de nomenclature accepte un CSV simple (RFC 4180 partiel) jusqu'à 1000 lignes ; ni XLSX, ni XML, ni mise à jour d'articles existants ne sont pris en charge.
- Aucun test E2E Playwright ni test de composant React : la recette navigateur de l'incrément 5 n'a pas été exécutée.

## Vérifications et limites de l'incrément 6

- Migrations `0007_fmea_core.sql` à `0011_fmea_process_link.sql` appliquées ; profils démo idempotents, sans critères S/O/D ni règle AP inventés.
- Écrans `/fmea`, `/fmea/projects/[id]`, `/fmea/projects/[id]/[fmeaId]` et `/fmea/catalog` ; actions serveur bornées par les permissions et l'accès au projet. Libellés FR/EN ; profils et bibliothèques configurés par l'administrateur client.
- `pnpm lint` : OK (125 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/web/src/server/fmea-services.test.ts` : OK (3 tests). Aucun navigateur ouvert pour la recette de l'interface.
- La navigation en sept étapes n'est pas un workflow d'approbation ; pas d'export, de contenu normatif propriétaire ni de suggestion IA. Les critères/règles sont saisis par le tenant (JSON explicite) ; pas de seuil AP par défaut. Pas de test E2E ou de composant React ; la couverture d'AMD-01 à AMD-05 côté interface reste à confirmer par recette.

## Vérifications et limites de l'incrément 7

- Migration unique `0012_fmea_exports_nc.sql` : statut de revue, événements append-only, NC et propositions, modèles génériques, artefacts d'export immuables. Le schéma et les écrans sont étendus ; les incréments 1–6 gardent leurs données et routes.
- La validation humaine des propositions et l'approbation applicative AMDEC sont distinctes et auditées, sans valeur juridique ; seule une AMDEC approuvée par le workflow est exportable. Les nouveaux brouillons ne sont jamais auto-approuvés.
- Exports XLSX/PDF génériques non normatifs, sans template du manuel ou client autorisé. PDF WinAnsi remplace visiblement les caractères non pris en charge ; le stockage local en base (base64) est limité à 10 Mo d'artefact. Modèles client et import NC externe reportés ; un conflit de versions concurrentes requiert une résolution humaine.
- `pnpm db:migrate` : OK ; `pnpm lint` : OK (130 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/web/src/server/fmea-increment7.test.ts` seul : OK (3 tests). Aucun navigateur ni recette E2E/composant pour cet incrément.

## Vérifications et limites de l'incrément 8

- Migration unique `0013_control_plan_core.sql` : profils et critères de phases immuables, plans/révisions/lignes liées à la PFMEA, décisions et transitions append-only. `setPfmeaControl` complète le service AMDEC pour saisir les contrôles explicites en brouillon ; aucun contenu normatif créé.
- Publication refusée par défaut, même avec les champs remplis : aucun registre instrument, conclusion MSA, étalonnage ou poste mobile vérifiable. Contrats réservés, sans identifiants fictifs ; pas de paquet mobile ni d'ETag publié.
- Cohérence et impact calculés à la demande dans le périmètre PFMEA ↔ plan ; aucune veille globale, moteur SPC/Ppk ou auto-correction. Les révisions remplacées sont conservées en lecture seule ; les transitions exigent les critères client vérifiés.
- Écrans web FR/EN `/control-plans`, `/control-plans/phases`, `/control-plans/projects/[id]` et `/control-plans/projects/[id]/revisions/[revisionId]` : génération depuis une PFMEA approuvée, configuration des quatre phases et critères du tenant, saisie des lignes avec provenance et caractéristique canonique, vérification des critères, écarts et aperçu d'impact avec proposition de nouveau brouillon. Les droits restent contrôlés par les services ; aucune action de publication n'est exposée.
- Limites de l'interface : aucun paquet mobile, instrument vérifié, MSA, étalonnage, Ppk ou approbation de plan ; aucune recette navigateur ni test E2E/composant exécuté pour les écrans. PDS-01/02/03 et TRA-02/03 restent partiels ; PDS-04/05 ne livrent que des contrats non publiables. CA-03 est seulement vérifié côté service, CA-04/09/10 côté écran restent à recetter.
- `pnpm db:migrate` : OK ; `pnpm lint` : OK (132 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/web/src/server/control-plan-services.test.ts` seul : OK (3 tests).
- Vérifications des écrans : `pnpm lint` OK (138 fichiers), `pnpm typecheck` OK, test ciblé `control-plan-services.test.ts` seul OK (3 tests). Aucun navigateur ouvert.

## Vérifications et limites de l'incrément 9

- MSA-01/02/03/05 (backend partiel), D-07 et CA-05 (contrat de blocage uniquement) : migration `0014_msa_core.sql` unique, `packages/quality` avec calculateurs R&R croisée ANOVA et moyenne-étendue (constantes de plage obligatoires), Kappa de Cohen contre référence et matrice de confusion ; services serveur du parc, étalonnages append-only, échéances, études et validité à une date de référence. Permissions `msa:read/manage/derogate`, portée tenant/site et audit transactionnel ; dérogation réservée à l'administrateur sur politique explicitement validée, avec motif et échéance.
- Aucun profil, seuil, constante de plage ni jeu de référence métier validé fourni. Les données de test sont **DÉMO — non normatives** ; sans règle client validée et étude liée à une caractéristique, la validité SPC reste refusée. Une règle déclarée validée requiert une provenance client explicite et des seuils, sans vérification externe de cette attestation ; cette décision métier reste à confirmer. Les résultats avec dénominateur nul sont indéterminés, jamais acceptables.
- Aucun SPC, graphique d'étude, suivi automatique d'alerte, MSA-04, liaison réelle des identifiants instrument aux lignes PDS, levée du blocage de publication ni navigateur. Les calculs et dérogations doivent être validés sur des jeux de référence indépendants avant tout usage qualité réel ; CA-05 complet attend l'ingestion SPC de l'incrément 11. Le périmètre global M/S/V2 reste inchangé.
- `pnpm install` : OK (workspace `@qualichain/quality`, avertissements de dépendances préexistants) ; `pnpm lint` : OK (143 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/web/src/server/msa-services.test.ts` seul : OK (3 tests). La migration est vérifiée par la base PGlite du test ciblé ; `pnpm db:migrate` sur la base locale persistante n'a pas été lancé.
- Écrans web FR/EN `/msa`, `/msa/rules` et `/msa/instruments/[id]` : parc filtré par tenant/site, création et retrait d'instrument, historique d'étalonnage et échéances, configuration versionnée des règles/seuils réservée à l'administrateur, études R&R ANOVA, moyenne-étendue et Kappa avec résultats figés, panneau de validité SPC recalculé par caractéristique et refus par défaut, dérogation motivée/expirante réservée à l'administrateur. Les calculs et études sont affichés comme exploratoires et **DÉMO — non normatifs** ; les formulaires appellent les services du backend sans le modifier.
- Limites des écrans : saisie des observations en JSON (pas de grille graphique ni de graphiques), aucune UI MSA-04, SPC, alerte automatique, import de certificat ou de fichier, ni recette navigateur/E2E/composant. Le backend 1–8 et les contrats non publiables du PDS restent inchangés.
- Vérifications des écrans MSA : `pnpm lint` OK (148 fichiers), `pnpm typecheck` OK, test ciblé `msa-services.test.ts` seul OK (3 tests). Aucun navigateur ouvert.

## Vérifications et limites de l'incrément 10

- MSA-04 : `calculateBias`, `calculateLinearity` et `calculateStability` ajoutés à `packages/quality`, avec régression déterministe (pente, ordonnée, R², écart-type résiduel) et `conclusion: "unvalidated"`. Les études `bias`, `linearity` et `stability` sont persistées avec entrées/resultats figés et audit ; migration unique `0015_msa_bias_linearity_stability.sql` élargissant le type d'étude.
- Une étude MSA-04 exige une caractéristique canonique de même unité, même exploratoire ; `acceptable` reste `null` car aucun seuil MSA-04 n'est configuré. Les études R&R/Kappa existantes et la validité SPC (qui ignore les études MSA-04) restent inchangées ; aucun SPC n'est ajouté.
- Écrans FR/EN : sélection des types biais/linéarité/stabilité, affichage des métriques (biais, écart-type, t, pente, R², résidu) et mention « aucun seuil configuré ». Les observations restent saisies en JSON ; aucun graphique, recette navigateur, test E2E ou composant.
- `pnpm lint` OK (148 fichiers), `pnpm typecheck` OK, test ciblé `apps/web/src/server/msa-services.test.ts` seul OK (4 tests). La migration est vérifiée via PGlite par le test ; `pnpm db:migrate` sur la base locale persistante n'a pas été relancé. Aucun navigateur ouvert.

## Vérifications et limites de l'incrément 11

- SPC-01/02/03/04/05 (backend, calculateurs et écrans) : migration `0016_spc_core.sql`, mesures brutes append-only avec unité/précision/source/lot/horodatage/utilisateur/appareil et clé d'idempotence par tenant, liens optionnels à une révision/ligne de PDS, audit d'ingestion et de rejet par la porte MSA. Une ingestion avec un instrument retiré, non étalonné ou sans étude MSA acceptable est refusée sauf dérogation administrateur active, comme pour l'incrément 9/10.
- `packages/quality` : cartes X-bar/R et individus (constantes A2/E2/d2/D3/D4 fournies, jamais déduites), moteur de règles `beyond_limits`, `same_side`, `trend`, `alternating`, `beyond_sigma` avec paramètres explicites, capabilité Cp/Cpk/Pp/Ppk et test de normalité Jarque-Bera. Tous les résultats sont `conclusion: "unvalidated"` ; aucune valeur Western Electric/Nelson, aucun seuil d'acceptation ni verdict de conformité n'est incorporé.
- Règles d'alarme versionnées et immuables par type de carte ; chaque évaluation fige la version appliquée, ses entrées et ses signaux. Un signal crée une alerte idempotente par clé de mesure, une ligne d'outbox `in_app` en attente, et exige des étapes de réaction datées/attribuées ; l'alerte reste ouverte jusqu'à une étape `closure`.
- Écrans FR/EN `/spc`, `/spc/characteristics/[id]` et `/spc/alerts` : configuration de règles/constantes par le tenant, saisie des mesures avec clé d'idempotence et retour explicite en cas de doublon, tableau de la porte MSA (instrument, décision, motifs, dérogation) avant saisie, évaluation X-bar/R ou individus, affichage des dernières mesures, signaux, capabilité et normalité. Les formes sont des tableaux, pas des graphiques ; tous les résultats restent **DÉMO — non normatifs** et `unvalidated`, sans seuil d'acceptation. Les alertes affichent les étapes de réaction et acceptent une clôture ; aucune notification n'est envoyée.
- Limites : aucun SPC-06, rendu graphique ou histogramme, worker/dispatcher de notification, seuil de normalité ou de capabilité validé, ni recette navigateur/E2E/composant. Les calculs et la capabilité doivent être validés sur des jeux de référence indépendants avant usage qualité réel ; le périmètre global M/S/V2 reste inchangé.
- `pnpm db:migrate` (backend) : OK ; `pnpm lint` : OK (156 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/web/src/server/spc-services.test.ts` seul : OK (4 tests). Aucun navigateur ouvert.

## Vérifications et limites de l'incrément 12

- SPC-06 : migration unique `0017_spc_annotations.sql` (table `spc_chart_annotations`, index série/mesure, trigger `spc_append_only`), schéma Drizzle `spcChartAnnotations`, service `apps/web/src/server/spc-annotation-services.ts` (`createAnnotation`, `listAnnotations`, kinds `lot`/`tool`/`adjustment`/`other`). Une annotation référence une caractéristique, une mesure et/ou une date ; elle est append-only, attribuée à un utilisateur et auditée (`spc.annotation.created`). La mesure brute n'est jamais modifiée ; l'auteur doit voir le projet et disposer de `quality:read` (`quality:write` pour créer).
- Contrôles serveur : caractéristique bornée tenant/site/projet, mesure appartenant à la caractéristique, instrument du même site que la caractéristique, refus si `kind` inconnu ou libellé vide. L'annotation ne crée aucune approbation, ne porte pas de valeur juridique et ne déclenche aucune notification.
- Écrans FR/EN : `/spc/characteristics/[id]/annotations` (filtres type/période, liste des marqueurs mesure/date, formulaire de création) et rappel sur `/spc/characteristics/[id]` (dix dernières annotations + lien). Formulaires masqués sans `quality:write` ; toutes les données restent **DÉMO — non normatives**, sans libellé lot/outil validé fourni.
- Limites : pas de rendu graphique de marqueurs sur une courbe, pas de mise à jour/suppression (append-only), pas de dispatcher de notification, pas de test E2E/composant ni recette navigateur. La migration est appliquée sur la base PGlite locale ; aucun serveur PostgreSQL externe n'est testé.
- `pnpm db:migrate` : OK (migration `0017_spc_annotations.sql` appliquée) ; `pnpm lint` : OK (158 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/web/src/server/spc-services.test.ts` seul : OK (5 tests, dont un cas SPC-06). Aucun navigateur ouvert.

## Vérifications et limites de l'incrément 13

- Contrat serveur : migration unique `0018_mobile_sync.sql` (`mobile_work_packages` avec `etag`/version/payload et `mobile_sync_mutations` append-only), schéma Drizzle `mobileWorkPackages`/`mobileSyncMutations`, service `apps/web/src/server/mobile-sync-services.ts`. `generateMobileWorkPackage` produit un paquet borné au projet/site (caractéristiques canoniques, instruments du site, jeux de règles, lignes de plan optionnelles) avec `etag` SHA-256 déterministe et régénération idempotente. `syncMobileMutations` rejoue un lot borné à 100 mutations, réutilise `ingestMeasurement` (porte MSA et immuabilité des mesures inchangées) et conserve le résultat par `clientMutationId`.
- Idempotence : une clé réutilisée avec la même empreinte de mesure renvoie le résultat mémorisé ; une empreinte différente est un `conflict` (`mobile_payload_mismatch`) sans écrasement ; une clé dupliquée dans le lot est rejetée (`mobile_duplicate_key_in_batch`). Les paquets et mutations restent **DÉMO — non normatifs** et non publiables (PDS-05 fermé).
- Couche mobile `apps/mobile/src/offline` : schéma SQLite (`offline_work_package`, `offline_outbox`), dépôt `SqliteOfflineRepository` (écriture locale avant confirmation, `INSERT OR IGNORE` par clé, statuts `pending`/`synced`/`conflict`/`rejected`, reprise des `pending` après redémarrage) et `flushOutbox` (lot borné, backoff plafonné à 60 s, résultat serveur appliqué sans suppression). L'adaptateur accepte une base structurellement compatible avec `expo-sqlite` ; le test utilise `node:sqlite`.
- Écrans Expo `apps/mobile` : `App.tsx` (navigation à trois onglets d'origine — Paquet, Mesure, File — étendue à quatre avec Docs en incrément 14, bascule FR/EN, bannière DÉMO persistante), `src/screens/PackageScreen.tsx` (paquet local, métadonnées, caractéristiques, instruments, jeux de règles, lignes, note explicite sur les identifiants DÉMO), `src/screens/MeasurementScreen.tsx` (sélection de caractéristique et d'instrument, pavé numérique à touches de 64 dp, virgule/décimale locale, signe, lot, validation, écriture locale avant confirmation) et `src/screens/OutboxScreen.tsx` (compteurs et filtres `pending`/`synced`/`conflict`/`rejected`, détail par mesure, erreurs traduites). `expo-sqlite` est installé avec son plugin ; `src/device/expo-database.ts` adapte l'API native au dépôt testé ; `src/state/offline-store.tsx` initialise SQLite et rafraîchit le paquet et la file ; `src/i18n/messages.ts` fournit les libellés FR/EN ; les helpers `src/domain/*` restent purs et testés.
- Limites des écrans : aucune route HTTP de synchronisation ni transport réel n'est livré ; le bouton « Synchroniser » est désactivé avec explication. La seule démonstration d'états `synced`/`conflict`/`rejected` est une simulation locale explicite qui ne contacte aucun serveur et marque les succès `DEMO-SIMULATED` ; elle ne crée aucune acceptation qualité. Les identifiants du paquet DÉMO ne correspondent à aucune donnée serveur et seraient rejetés par une synchronisation réelle. Aucune caméra/micro, scan QR, push réel, file média, formulaire NC ni publication PDS-05. Aucun test E2E/appareil/composant React, aucun navigateur/émulateur/Metro : les écrans sont seulement lintés et typecheckés, la couche SQLite reste testée hors appareil via `node:sqlite`. L'ingestion mobile exige encore `quality:write` ; l'ouverture de l'écriture au rôle `operator` (`mobile:use` seul) reste une décision de permission à confirmer.
- Vérifications des écrans (2026-12-10) : aucune migration ajoutée ; `pnpm lint` : OK (183 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/web/src/server/mobile-sync-services.test.ts apps/mobile/src/offline/offline.test.ts apps/mobile/src/domain/measurement.test.ts apps/mobile/src/domain/work-package.test.ts apps/mobile/src/domain/outbox.test.ts apps/mobile/src/i18n/messages.test.ts` seuls : OK (6 fichiers / 21 tests). Aucun navigateur, émulateur ni Metro ouvert.

## Vérifications et limites de l'incrément 14

- MOB-04 : `apps/mobile/src/domain/instrument.ts` définit le contrat d'adaptateur et `demoInstrumentAdapter` (protocoles `simulated_bluetooth`/`simulated_usb`, device ID stable `DEMO-BT-…`/`DEMO-USB-…`, lecture déterministe à la résolution de l'instrument, valeur brute exacte, horodatage UTC, `demo: true`). Aucune correction d'unité ou d'arrondi : une trame non conforme, un instrument inactif ou une unité différente sont refusés. `src/state/instrument-store.tsx` gère l'appairage de session et `src/ui/ConnectedInstrumentPanel.tsx` affiche valeur brute/parsée, appareil, protocole et reprise dans le pavé ; `buildMeasurementPayload` conserve `metadata.inputMethod` et le device ID de la lecture. Le pavé reste le repli manuel.
- MOB-07 : `src/domain/documents.ts` parse un jeu de documents borné au poste, ne garde que la version approuvée la plus récente (un brouillon ou une version remplacée n'est jamais consultable), modélise les pièces jointes en métadonnées sans URI et construit un événement d'accès attribué (acteur, UTC, version, poste, offline). `src/screens/DocumentsScreen.tsx` fournit lecteur, galerie d'étalons, cache et journal de session. `src/offline/document-cache.ts` et la table `offline_documents` (schéma mobile v2, aucune migration serveur) conservent document/version/etag/date et remplacent une version obsolète.
- Limites : adaptateur et documents **DÉMO — non normatifs** ; aucun SDK Bluetooth/USB, aucun scan, aucune caméra/micro ni push. Aucun binaire de pièce jointe n'est stocké ou rendu (aperçu textuel/placeholder), aucun audit serveur, aucune route HTTP de lecture ou de synchronisation, aucun test E2E/appareil/composant, aucun navigateur/émulateur/Metro. Les journaux d'accès restent en mémoire pour la session ; les identifiants DÉMO ne correspondent à aucune donnée serveur.
- Vérifications (2026-12-10) : aucune migration ajoutée ; `pnpm lint` : OK (193 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/mobile/src/offline/offline.test.ts apps/mobile/src/offline/document-cache.test.ts apps/mobile/src/domain/measurement.test.ts apps/mobile/src/domain/instrument.test.ts apps/mobile/src/domain/work-package.test.ts apps/mobile/src/domain/outbox.test.ts apps/mobile/src/domain/documents.test.ts apps/mobile/src/i18n/messages.test.ts` seuls : OK (8 fichiers / 30 tests). Aucun navigateur, émulateur ni Metro ouvert.

## Vérifications et limites de l'incrément 15

- Migration unique `0019_ppap_core.sql` : `ppap_client_profiles`, `ppap_element_requirements`, `ppap_level_rules`, `ppap_level_requirements`, `ppap_submissions`, `ppap_submission_items`, `ppap_psw`, avec triggers d'immutabilité de la configuration, gel de l'identité du dossier et append-only du PSW. Schéma Drizzle et export `@qualichain/db/ppap-demo` (`ensurePpapDemoCatalog`) ajoutés ; catalogue `DEMO-PPAP-18` de 18 éléments **DÉMO — non normatifs**, sans aucune règle de niveau préconfigurée.
- Service `apps/web/src/server/ppap-services.ts` : `createPpapProfile`, `listPpapProfiles`, `createPpapSubmission`, `assemblePpapSubmission`, `getPpapSubmission`, `listPpapSubmissions`, `signPpapPsw`. La provenance est résolue par référence (`source_kind`, identifiant, version) vers révision produit approuvée, livrable/jalon APQP, DFMEA/PFMEA, révision de plan, étude MSA, étude de capabilité SPC, pièce jointe, PSW ou élément manuel, sans copier le contenu d'un module. Un plan non publiable et une capabilité non validée restent `draft` ; une étude MSA non acceptable est `rejected` ; un élément manuel/Sans source est `missing`.
- Le PSW applicatif exige une révision produit approuvée, une confirmation explicite (`confirmed`), la permission `ppap:sign` et tous les éléments requis du niveau `available` ; la signature est append-only, horodatée et attribuée, sans valeur juridique. Une resoumission exige un nouveau dossier (le dossier signé est gelé). Permissions `ppap:read` (auditeur, consultant, responsable atelier, opérateur, méthodes, chef de projet, ingénieur qualité, admin), `ppap:manage` (chef de projet, ingénieur qualité, méthodes, admin) et `ppap:sign` (ingénieur qualité, admin).
- Limites : backend uniquement, aucun écran web, aucun export XLSX/PDF, aucun formulaire FAI, aucun partage client ni portail anonyme, aucune resoumission guidée, aucune notification. Aucune matrice normative, aucun seuil, aucun modèle client validé : le tenant doit créer ses profils et règles de niveau. La provenance est une référence, pas une preuve de conformité ; les pièces jointes restent soumises à leurs propres limites. Aucun test E2E, composant React, navigateur ou recette manuelle dans cet incrément.
- Vérifications (2026-12-10) : `pnpm db:migrate` : OK ; `pnpm lint` : OK (196 fichiers) ; `pnpm typecheck` : OK ; `pnpm exec vitest run apps/web/src/server/ppap-services.test.ts` seul : OK (5 tests). Aucun navigateur ouvert.

## Écrans web de l'incrément 15

- Routes `/ppap`, `/ppap/profiles`, `/ppap/projects/[id]`, `/ppap/projects/[id]/submissions/[submissionId]` : navigation filtrée par permission, liste des projets/dossiers, création du profil de démonstration versionné à 18 éléments et règles de niveau 1–5 explicites, création d'une soumission sur une révision approuvée, réassemblage des références, liste de tous les éléments avec état, caractère requis, type/ID/version de provenance et manquants visibles.
- Signature PSW applicative par confirmation explicite uniquement lorsque le dossier est prêt ; l'état signé et les données de signature restent visibles en lecture et les actions de modification sont masquées. Le service reste la source de vérité pour les permissions et le gel ; aucune règle métier PPAP n'est dupliquée côté navigateur. Interface FR/EN avec mention **DÉMO — non normatif** ; les libellés libres, les notes et les références issus du backend peuvent rester dans leur langue d'origine.
- Limites : l'écran de création utilise uniquement les 18 éléments de démonstration (pas d'éditeur de structure arbitraire) ; les niveaux sont configurés par codes d'éléments, sans matrice client validée. Aucun FAI, export PDF lourd, partage externe, navigation anonyme, test E2E/composant ou recette navigateur.
- Vérifications des écrans (2026-12-10) : `pnpm lint` OK (202 fichiers), `pnpm typecheck` OK, `pnpm exec vitest run apps/web/src/server/ppap-services.test.ts` seul OK (1 fichier / 5 tests). Aucun navigateur ouvert ; CA-08 n'est pas recetté sur interface.

## Incrément 16 — compléments FAI et partage nominatif

- PPAP-04/05 **partiels**, CA-01/09/10 sur ce contrat seulement : migration unique `0020_ppap_fai_sharing.sql` (`fai_records`, `fai_forms`, `fai_characteristics`, `ppap_share_grants`, `ppap_client_decisions`). Le service `apps/web/src/server/ppap-increment16.ts` assemble trois vues génériques `DEMO-FAI-3`, liées à la révision exacte du dossier signé, à la soumission et aux IDs canoniques de caractéristiques ; les observations sont saisies, attribuées et contrôlées comme texte libre, jamais inventées. Le gel FAI est immuable côté base, sans signature juridique ni approbation qualité, et ne modifie pas les tables du dossier PPAP 15.
- Un administrateur ou gestionnaire du projet accorde et révoque un accès à un compte **actif** consultant/auditeur déjà membre du même tenant/site (30 jours maximum). Le lecteur doit être authentifié ; tenant, destinataire, adhésion, site, expiration et révocation sont vérifiés côté serveur à chaque accès. Un seul retour (`acknowledged`, `changes_requested`, `rejected`) est conservé par autorisation avec commentaire, acteur et date ; aucun retour n'approuve ou ne déverrouille le dossier signé.
- Écrans FR/EN : `/ppap/projects/[id]/submissions/[submissionId]/fai`, `/share` et `/ppap/shared/[grantId]` ; les trois vues sont des **placeholders DÉMO — non normatifs**, et le chemin partagé n'est pas un jeton public. Pas de modèle EN9102 autorisé, de portail client externe ni d'invitation, de média/rapport PDF, de verdict métrologique, de tableaux de bord globaux, de V2 ou de recette navigateur.

## Incrément 17 — tableau opérationnel

- TRA-07 **partiel** : `apps/web/src/server/dashboard-services.ts` lit les projets autorisés via APQP, réutilise `getProgramMetrics` et agrège les actions AMDEC ouvertes (hors terminées/annulées), alertes SPC ouvertes, dernière étude Cpk enregistrée par caractéristique et statuts PPAP. Tenant, site, équipe/projet et permission de chaque module sont contrôlés côté serveur ; aucune mutation, aucun seuil ou objectif inventé, aucun verdict SPC.
- `/dashboard` affiche des cartes et un tableau FR/EN, avec date de référence et avertissement **DÉMO — non normatif**. Pas de graphique lourd, migration, recette navigateur/E2E, ni couverture complète de TRA-06/08/09 ou des critères globaux. Les incréments 1–16 et M/S/V2 restent inchangés.
- Vérifications (2026-12-10) : `pnpm lint` OK (211 fichiers), `pnpm typecheck` OK, `pnpm exec vitest run apps/web/src/server/dashboard-services.test.ts` seul OK (1 test, isolation tenant/site/projet et permissions). Aucun navigateur ouvert ; aucun test E2E/composant ni build de production pour cette vue.

## Incrément 18 — propositions V2 isolées

- TRA-10 **partiel** : `apps/web/src/server/v2-proposal-services.ts` propose une vérification générique et déterministe d'une AMDEC accessible (`DEMO-LOCAL-1`), sans suggestion de mode/cause concret ni appel LLM. La proposition est un brouillon séparé, avec auteur, version source, provenance et revue acceptée/refusée par un humain distinct ; aucune écriture dans l'AMDEC, aucun statut d'approbation qualité.
- PPAP-06 **partiel** : règles tenant versionnées par type processus/site/fournisseur, administrées par l'admin global ; événement **déclaré manuellement** sur dossier signé, match déterministe avec la dernière version activée, proposition de resoumission en brouillon, revue humaine distincte et audit. Une acceptation **n'ouvre pas** un nouveau dossier ni ne modifie le PSW : un gestionnaire doit créer un nouveau dossier explicitement dans le flux PPAP existant. Pas de veille automatique des changements de référentiel, pas de notification ni de contenu normatif.
- Migration unique `0021_v2_proposals.sql` (propositions AMDEC, règles et événements PPAP, transitions protégées) ; schéma Drizzle ; écran V2 FR/EN `/v2/proposals` accessible depuis `/dashboard`, permissions tenant/site/projet côté service, aucune dépendance LLM. Les modules 1–17, M/S et le reste V2 demeurent inchangés. Aucun navigateur, E2E ou validation métier réelle.
- Vérifications (2026-12-10) : `pnpm db:migrate` OK (`0021` appliquée ; définition du trigger local corrigée après la première application), `pnpm lint` OK (216 fichiers), `pnpm typecheck` OK, `pnpm exec vitest run apps/web/src/server/v2-proposal-services.test.ts` seul OK (2 tests). Aucun navigateur ni build de production ; recettes E2E et validation métier à venir.

## Incrément 19 — formation V2 et arabe ciblé

- TRA-11 **partiel** : catalogue figé en code `DEMO-RAMAQS-THREAD` v1 (trois questions fictives sur la traçabilité, la porte MSA/SPC et le PPAP signé, réponses sans seuil ni contenu normatif), quiz FR/EN/ar et score nombre de bonnes réponses/total sans réussite ou certification. Migration unique `0022_v2_training.sql` pour les tentatives append-only, utilisateur/site/tenant, identifiant client idempotent avec empreinte de contenu et audit ; la progression est l'historique propre de l'utilisateur. Aucun effet sur les modules qualité et aucun éditeur admin de cours.
- TRA-09 arabe **partiel** : seulement le contenu V2 `/v2/training?lang=ar` porte `lang="ar"` et `dir="rtl"` avec ses clés de traduction dédiées ; le shell existant reste FR/EN, aucun RTL global ni refonte CSS des écrans 1–18. L'interface arabe complète et sa recette d'accessibilité restent ouvertes.
- La base `.data/pglite` était utilisée par des serveurs Next déjà en cours ; `pnpm db:migrate` a échoué à son initialisation locale sans appliquer `0022` sur cette base. La migration a été vérifiée par `pnpm db:migrate` avec `PGLITE_DATA_DIR` dirigé vers un répertoire temporaire approuvé et par la base PGlite isolée du test. Ne pas déclarer la base locale persistante migrée ; aucun serveur ni navigateur n'a été arrêté ou ouvert.
- Vérifications (2026-12-10) : `pnpm lint` OK (222 fichiers), `pnpm typecheck` OK, `pnpm exec vitest run apps/web/src/server/v2-training-services.test.ts` seul OK (2 tests, idempotence, isolation, score et traductions ciblées). Aucun build de production, E2E, recette navigateur ni validation métier.

## Incrément 20 — audit de vérification uniquement (2026-12-10)

- **Exécution séquentielle, sans modification du code ni navigateur :** `pnpm lint` OK (222 fichiers) ; `pnpm typecheck` OK (tous les workspaces) ; `pnpm test` **seul** OK (28 fichiers, 125 tests) ; `pnpm build` OK (Next.js 16.5.1, compilation/typage et 24 pages statiques générées ; routes dynamiques dont `/v2/proposals` et `/v2/training`). Aucune recette navigateur/mobile, aucun test E2E, essai PostgreSQL externe, contrôle de sécurité dynamique ou validation de calcul par un expert métier durant cet audit. La reconstruction `.data/pglite` jusqu'à `0022` et le seed sont rapportés par l'utilisateur ; cet audit ne les a pas relancés.
- **Règle de classement conservatrice :** « couvert » signifie exigence entière avec critère de recette reproductible et, si pertinent, jeux de référence métier validés. Les tests et le build prouvent la cohérence technique des tranches implémentées, **pas** la conformité globale aux normes ni l'acceptation M/S/V2. Sur les 56 IDs de `sources/EXIGENCES-ORIGINE.md` (43 M, 10 S, 3 V2), **0 entièrement couvert au sens strict** ; ne pas confondre avec les comportements démonstratifs vérifiés par tests ciblés.
- **M — 40 partiels, 3 reportés :** partiels `APQP-01..04`, `AMD-01..05/07`, `PDS-01..05`, `MSA-01..03/05`, `SPC-01..05`, `PPAP-01..03`, `TRA-01..05/07..09`, `MOB-02/03/05/08/10`. Reportés sans parcours opérationnel : `MOB-01` (scan QR/code-barres et OF), `MOB-06` (NC avec photo/voix), `MOB-09` (push réel). Exemples de tranches partielles : APQP n'a qu'un modèle générique, pas AIAG/AS9145 autorisé ; PDS-04/05 n'ont ni liaison instrument vérifiée ni publication mobile ; SPC-02 ne couvre pas tous les types de cartes ; SPC-04 n'envoie aucune notification ; `MOB-08` dispose d'une outbox testée mais aucun transport HTTP réel ; `TRA-09` n'offre que FR/EN sur le shell et l'arabe localisé au quiz V2. `CA-01..10` restent à recetter globalement ; seules des vérifications ciblées existent.
- **S — 10 partiels, 0 reporté sans tranche :** `APQP-05/06`, `AMD-06`, `MSA-04`, `SPC-06`, `PPAP-04/05`, `TRA-06`, `MOB-04/07`. Risques et import sans matrice/antivirus, FAI générique non EN9102, partage intra-tenant sans portail externe, instrument connecté simulé et documents mobiles sans média binaire ; annotation SPC sans marqueur graphique. Aucune couverture normative ou d'appareil réel revendiquée.
- **V2 — 3 partiels, 0 reporté sans tranche :** `PPAP-06` (événements déclarés manuellement, pas de détection automatique), `TRA-10` (adaptateur déterministe de démonstration, pas de modes/causes générés ni LLM), `TRA-11` (quiz figé, pas d'éditeur admin/certification). La composante arabe V2 de `TRA-09` est aussi partielle : seul le contenu de formation porte `lang="ar"`/`dir="rtl"`.
- **Dettes P0 de mise en service — trois correctifs maximum, non exécutés ici :** (1) ouvrir **seulement après contrôle des droits, MSA et poste** une publication PDS réellement liée au mobile, le transport de synchronisation et la permission de saisie opérateur (`PDS-04/05`, `MOB-02/03/08`, `CA-05/06`) ; (2) obtenir jeux de référence indépendants, constantes/seuils et modèles autorisés, puis faire valider par un humain métier les calculs AP/équipes MSA/SPC et les formulaires avant toute décision qualité réelle (`AMD-03/07`, `MSA-02..04`, `SPC-02..05`, `PPAP-02/04`) ; (3) imposer une analyse antivirus effective des imports avant d'accepter des fichiers clients (`APQP-06`, pièces jointes AMDEC/PPAP). Ce sont des **bloqueurs avant production**, pas des vulnérabilités exploitées démontrées par les quatre commandes.
- **Dettes P1 :** recette E2E chef de projet → qualité → opérateur → PPAP et tests appareil/offline ; cartes SPC restantes, rendu graphique et dispatcher notifications ; vrais QR/NC média/push ; bibliothèques et NC transverses, administration des modèles autorisés, partage client externe et arabe global RTL ; tests PostgreSQL externe, sauvegardes/reprise, volumétrie et politiques d'authentification renforcées (limitation des tentatives, MFA/SSO selon décision). Aucun objectif pilote à 12 mois (ressaisie, 0 écart, −70 % PPAP, délai < 15 min) n'a été mesuré.

## Complément ciblé — transport HTTP outbox mobile (2026-12-10)

- Clarification de portée : l'incrément 13 fournissait **le service** `syncMobileMutations`, mais aucune route HTTP `/api/mobile/sync` n'existait. Avec autorisation explicite de l'utilisateur, une route POST authentifiée par session existante (`Bearer` et tenant explicite, adhésion résolue côté serveur) appelle **sans le modifier** ce service ; corps JSON borné et réponses sans cache. `quality:write`, MSA/SPC, idempotence et refus serveur restent inchangés.
- Côté Expo, `createHttpSyncTransport` envoie le lot vers l'URL HTTPS fournie à l'exécution (HTTP seulement sur localhost), avec tenant et jeton de session **en mémoire uniquement**. L'outbox SQLite conserve les lignes en attente sur échec réseau/session ou réponse invalide et applique uniquement les résultats serveur explicites. La simulation locale conserve son libellé distinct ; le paquet local `DEMO_WORK_PACKAGE` à identifiants factices ne peut pas être envoyé au serveur. Aucun mécanisme de connexion ou téléchargement de paquet réel n'est fourni : un jeton de session valide doit être fourni hors bande, et aucun parcours complet mobile sur appareil n'est recetté. Publication PDS-05 fermée, aucune modification des calculs ni de la permission opérateur ; ce transport seul ne lève pas les P0 de mise en service.
- Fichiers nouveaux : `apps/web/src/app/api/mobile/sync/route.ts`, `apps/web/src/server/mobile-sync-http.ts` et son test, `apps/mobile/src/sync/http-transport.ts` et son test ; écran de file, store et textes FR/EN adaptés. Vérifications : `pnpm lint` OK (227 fichiers), `pnpm typecheck` OK, test ciblé mobile/sync **seul** OK (11 fichiers, 37 tests). Aucun navigateur, émulateur, serveur HTTP réel ni migration lancés pour ce complément.

## Limites connues de l'incrément 1

- PGlite local uniquement ; aucun serveur PostgreSQL externe ni déploiement n'a été testé.
- La coquille mobile Expo est installée, typée et son bundle Android est généré, mais aucun build natif ni émulateur n'a été lancé ; le mode hors ligne réel arrive aux étapes 13-14.
- Pas encore de tests E2E Playwright ni de tests de composants React.
- Pas de limitation des tentatives de connexion, de MFA ni de SSO : ces éléments sont hors incrément 1 (D-08).
- L'arabe/RTL est prévu en V2 et n'est pas implémenté ; l'interface est FR par défaut, EN complet.
- Les calculs et référentiels qualité (S/O/D, Action Priority, constantes SPC, seuils MSA, matrice PPAP, formulaires EN9102) restent à fournir/valider avant tout usage réel.

## Limites connues de l'incrément 2

- Le référentiel ne couvre pas encore les instruments de mesure ni les postes de travail de TRA-01 ; ils arrivent avec MSA/plan de surveillance.
- Les projets sont un ancrage minimal (`code`, `nom`, site) destiné aux liens produit/processus ; le cycle APQP complet (équipe, phases, jalons, livrables) arrive à l'incrément 4.
- Les catalogues (catégories 4M, classes CC/SC/KC, symboles client) sont des données de démonstration modifiables par le tenant ; ils ne constituent ni une règle normative ni une grille client validée.
- À la clôture de l'incrément 2, le workflow approuvé/immuable manquait ; l'incrément 3 le fournit pour les révisions produit uniquement.
- Pas de suppression de produit, processus ou caractéristique : seules les liaisons caractéristique ↔ étape sont déliaisonnées, afin de préserver l'identité stable et l'audit.
- Aucun test E2E Playwright ni test de composants React : la recette navigateur a été faite manuellement et n'est pas automatisée.
- L'arabe/RTL et la synchronisation mobile restent hors incrément 2.

## Avant de coder

1. Lire `cahier_des_charges_core_tools.md`, `README.md`, `docs/PLAN-IMPLEMENTATION.md`, `docs/PRD.md`, `docs/TRD.md`, `docs/MODELE-DONNEES.md`, `docs/DIAGRAMMES-UML.md`, `docs/CRITERES-ACCEPTATION.md`, `docs/DECISIONS-ET-QUESTIONS.md`, puis `sources/EXIGENCES-ORIGINE.md` ; consulter le PDF pour toute formulation faisant foi.
2. En cas de divergence entre le PDF, la transcription racine et l'index source (ID, priorité, formulation), citer les passages, signaler l'écart et demander une décision ; ne pas masquer l'écart.
3. Repérer les technologies et conventions déjà présentes. Si elles contredisent le TRD, décrire l'écart et proposer un plan d'adaptation avant toute migration structurante.
4. Répondre en français, sauf si le code, les noms techniques ou les conventions du dépôt imposent l'anglais.
5. Relier chaque incrément aux IDs d'exigence et aux critères `CA-xx` concernés ; ne pas déclarer une exigence couverte sans vérification reproductible.

## Règles de conception

- Conserver une identité stable pour chaque caractéristique et propager cette référence entre APQP, AMDEC, plan de surveillance, SPC et PPAP.
- Ne pas dupliquer une caractéristique d'un module à l'autre. Utiliser des références et des vues/instantanés versionnés lorsque nécessaire.
- Chaque accès aux données doit être borné par l'entreprise, puis par les autorisations site/projet. Vérifier les permissions côté serveur, jamais uniquement dans l'interface.
- Les documents approuvés sont immuables : toute évolution produit une nouvelle version et recommence le workflow de validation.
- Toute mesure ou déclaration hors ligne doit être idempotente, datée et attribuée à un utilisateur/appareil. Ne jamais écraser silencieusement une donnée en conflit.
- Les calculs qualité doivent être déterministes, documentés, validés par un humain métier et couverts par des cas de référence avant d'être utilisés en production.
- Ne jamais présenter une suggestion générée par IA comme une décision qualité approuvée.
- Ne pas intégrer de contenu normatif propriétaire ni inventer de seuil, cotation, formule ou interprétation standard.
- Garder le périmètre de V1 limité aux priorités M du cahier des charges ; isoler S et V2.

## Mode de travail

- Commencer chaque incrément par les exigences concernées, les cas limites et une courte proposition de conception.
- Effectuer des modifications cohérentes et petites ; mettre à jour la documentation et les diagrammes si le comportement ou le modèle évolue.
- Ne déclarer une tâche terminée qu'après avoir présenté les fichiers modifiés, les vérifications effectivement exécutées et les limites connues. Ne prétendre à aucun test ou contrôle non réalisé.
- Demander une décision lorsque les informations dans les documents sont insuffisantes pour fixer une règle métier ou un comportement de sécurité.
- Consigner ici toute nouvelle commande réelle ou changement d'arborescence ; ne pas inventer de commandes.
