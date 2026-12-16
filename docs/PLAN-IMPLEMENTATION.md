# Plan d'implémentation QualiChain

**Version :** 1.0  
**Date :** 2026-12-09  
**Statut :** plan directeur validé le 2026-12-07 ; incréments 1–3 implémentés et vérifiés  
**Périmètre :** 56 exigences du cahier des charges, priorités M, S et V2, aucune exclusion  
**Décisions :** D-01 à D-10 validées, voir [`DECISIONS-ET-QUESTIONS.md`](DECISIONS-ET-QUESTIONS.md)  
**Sources :** `cahier_des_charges_core_tools.md`, PDF original, `docs/PRD.md`, `docs/TRD.md`, `docs/MODELE-DONNEES.md`, `docs/DIAGRAMMES-UML.md`, `docs/CRITERES-ACCEPTATION.md`

> **Règle de conduite :** aucune fonctionnalité du périmètre final n'est retirée sans signalement et décision explicite. Si une dépendance externe bloque une exigence, l'incrément concerné est arrêté et la décision est demandée ; les autres incréments peuvent continuer. Les données non validées par le métier sont marquées **DÉMO — non normatives**.

## 1. Principes directeurs

- **Monolithe modulaire** : un seul backend, une seule base, des modules à frontières explicites. Pas de microservices en V1.
- **Serveur autoritaire** : permissions, cohérence, versions et calculs officiels sont décidés côté serveur. Les clients ne font que des aperçus provisoires.
- **Référentiel unique** : une caractéristique est créée une fois et référencée dans APQP, AMDEC, plan de surveillance, MSA, SPC et PPAP.
- **Immuabilité** : une révision approuvée et une mesure brute ne sont jamais écrasées. Toute correction crée une version ou un événement audité.
- **Traçabilité** : chaque changement sensible conserve acteur, date UTC, objet, révision, motif et résultat.
- **Calculs versionnés** : chaque résultat SPC/MSA référence la version des règles et paramètres appliqués.
- **Aucune norme inventée** : grilles S/O/D, Action Priority, constantes SPC, seuils MSA, formulaires PPAP/FAI et symboles client proviennent de références fournies ou validées.
- **Démonstration soignée** : interface lisible, parcours complets, données d'exemple cohérentes, rôles réellement appliqués, offline démontrable.
- **Livraison par incréments** : chaque incrément est démontrable, testé et documenté ; aucun incrément ne prétend couvrir une exigence sans preuve reproductible.

## 2. Architecture cible

```text
qualichain/
  apps/
    web/                 # Next.js, interface métier et API/BFF
    mobile/              # Expo / React Native, atelier et offline
  packages/
    domain/              # entités, règles métier pures, types
    quality/             # calculateurs SPC/MSA déterministes et fixtures
    validation/          # schémas Zod partagés
    ui/                  # composants partagés si le bénéfice est réel
  db/
    migrations/          # SQL versionné, contraintes, triggers
    seeds/               # données de démonstration identifiées DÉMO
  docs/                  # exigences, architecture, décisions, plan
  e2e/                   # parcours Playwright et tests mobile
```

- **Backend** : modules `identity-tenancy`, `projects-apqp`, `product-process`, `fmea`, `control-plan`, `msa-assets`, `spc-measurements`, `ppap-fai`, `documents-workflow-audit`, `notifications`, `coherence-impact`, `reporting`.
- **Frontières** : un module ne lit ou n'écrit pas directement les tables privées d'un autre module ; il appelle un service métier ou consomme un événement transactionnel.
- **Workers** : outbox notifications, exports, imports et calculs lourds dans des processus séparés, même codebase.
- **PostgreSQL** : source de vérité. Supabase accepté pour le prototype (Auth, Storage, RLS, hébergement) derrière des interfaces de repository.
- **Mobile** : Expo SQLite + outbox, UUID client, clé d'idempotence, états `pending`, `synced`, `conflict`, `rejected`.
- **Fichiers** : stockage privé compatible S3, URL signée courte durée, validation type/taille, nom neutralisé, analyse antivirus si disponible.
- **i18n** : clés de traduction, français par défaut, anglais complet, arabe V2 avec RTL.
- **Observabilité** : logs sans secrets, corrélation requête, métriques API/sync/notifications, audit append-only.

## 3. Rôles et portées

| Rôle | Portée principale | Droits clés |
|---|---|---|
| Administrateur client | Tenant | Paramétrage entreprise, sites, utilisateurs, rôles, grilles autorisées |
| Chef de projet | Site et projets affectés | Création projet, phases, jalons, livrables, affectations |
| Ingénieur qualité | Site et projets affectés | AMDEC, plan, MSA, SPC, PPAP, vérification et approbation |
| Méthodes | Site et projets affectés | Process, étapes, éléments 4M, instructions |
| Opérateur / contrôleur | Poste et projets affectés | Contrôles, mesures, écarts, mobile |
| Responsable atelier | Site et postes | Alertes, réactions, validation atelier |
| Auditeur / client | Projet ou dossier partagé | Lecture seule selon partage |
| Consultant | Plusieurs tenants selon mandat | Accès multi-clients, modèles et bibliothèques |

- Contrôle hiérarchique : **tenant → site → projet → action/ressource**. Refus par défaut.
- Le tenant est déduit de la session et de l'adhésion vérifiée ; jamais d'un `tenant_id` fourni librement par le client.
- La RLS PostgreSQL/Supabase est une défense en profondeur, jamais le seul contrôle.
- Chaque incrément inclut des tests de séparation entre deux tenants et de dépassement de portée.

## 4. Données de démonstration

Un jeu de données fictif et cohérent est maintenu dans `db/seeds/demo` et marqué **DÉMO — non normatif** dans l'interface et les exports.

- **Tenant** : `RAMAQS Démo` ; **site** : `Usine Atlas` ; **client** : `Client Démo`.
- **Utilisateurs** : un compte par rôle, avec des permissions réellement différentes.
- **Produit** : `Support usiné DEMO-001`, révision A ; processus avec 3 à 4 étapes et éléments 4M.
- **Caractéristiques** : une CC, une SC et une KC avec unités, tolérances et symboles client fictifs.
- **Projet** : `Projet fil rouge 2027`, modèle automobile générique et variante aéronautique de démonstration.
- **AMDEC** : PFMEA avec structure, fonctions, chaînes de défaillance, contrôles et actions.
- **Plan de surveillance** : phases prototype, pré-lancement, production et Safe Launch ; lignes complètes et une ligne volontairement incomplète pour démontrer la cohérence.
- **Instruments** : pied à coulisse, micromètre et couple-mètre fictifs ; un instrument étalonné, un instrument expiré.
- **MSA** : étude R&R et étude attributs avec jeux de démonstration explicitement non normatifs.
- **SPC** : séries avec signal, alerte, réaction et capabilité ; annotations de changement de lot.
- **PPAP** : dossier niveau 3 avec éléments présents et manquants ; PSW signé ; FAI de démonstration.
- **Mobile** : poste `Poste 10`, OF `OF-DEMO-001`, QR codes de démonstration, scénario de coupure réseau.
- **V2** : suggestions IA fictives, quiz de formation, interface arabe de démonstration.

## 5. Incréments démontrables

| # | Objectif | Exigences couvertes | Démo de sortie | Critères de sortie |
|---|---|---|---|---|
| 0 | Aligner la documentation et les décisions | — | Décisions, README, plan | Documents cohérents, aucune contradiction |
| 1 | Socle technique, auth, tenancy, audit, i18n | TRA-01 base, TRA-05 base, TRA-09 framework, D-08 | Login, création tenant/site/utilisateurs, rôles, audit | CI lint/typecheck/test, migrations, tests cross-tenant |
| 2 | Référentiel produit/process/caractéristiques | TRA-01, APQP-04, TRA-08 partiel | Produit, process, caractéristique CC/SC/KC réutilisée | Isolation tenant, identité stable, CA-02 partiel |
| 3 | Workflow, versions, audit, analyse d'impact | TRA-03, TRA-04, TRA-05, D-06, D-10 | Workflow des révisions produit : édition brouillon auditée, soumission, revue qualité distincte, approbation applicative, références verrouillées, impact du référentiel et audit | CA-04, CA-09 |
| 4 | APQP cœur | APQP-01 à APQP-04 | Projet depuis modèle de démo générique (5 phases), équipe/livrables, planning Gantt, revues de jalon, caractéristiques par ID stable | CA-02, CA-10, parcours projet complet |
| 5 | APQP souhaité | APQP-05, APQP-06 | Registre risques avec cotation configurable et métriques calculées ; import plans PDF/DXF et nomenclature CSV liés à la révision produit, stockage privé, URL signée, versions immuables | Fichiers privés, traçabilité, CA-01 |
| 6 | AMDEC cœur | AMD-01 à AMD-05 | PFMEA 7 étapes, structure, chaîne, S/O/D, AP, actions, bibliothèque | Jeux de référence validés, CA-02/03 |
| 7 | AMDEC exports et lien NC | AMD-06, AMD-07, TRA-06 partiel | Export Excel/PDF, proposition après NC | CA-04/09, export fidèle |

| 8 | Plan de surveillance et cohérence | PDS-01 à PDS-05, TRA-02, TRA-03 | Génération depuis PFMEA, phases, publication, écart signalé | CA-03, instrument lié |

| 9 | MSA cœur | MSA-01 à MSA-03, MSA-05 | Parc instruments, R&R, Kappa, blocage SPC | CA-05, fixtures validées |
| 10 | MSA souhaité | MSA-04 | Biais, linéarité, stabilité | Fixtures, traçabilité |
| 11 | SPC cœur | SPC-01 à SPC-05 | Saisie, cartes, règles, alertes, réaction, capabilité | CA-05/07, fixtures |
| 12 | SPC souhaité | SPC-06 | Annotations de carte | Valeur brute inchangée |
| 13 | Mobile cœur et offline | MOB-01, MOB-02, MOB-03, MOB-05, MOB-06, MOB-08, MOB-09, MOB-10 | Scan, contrôles, saisie hors ligne, sync, conflit, NC photo/voix, push | CA-06, CA-07 |
| 14 | Mobile souhaité | MOB-04, MOB-07 | Instrument connecté simulé, instructions et étalons visuels | Adaptateur démo marqué |
| 15 | PPAP cœur et dashboard initial | PPAP-01 à PPAP-03, TRA-07 partiel | Dossier 18 éléments, niveau 3, PSW signé | CA-08, provenance par élément |
| 16 | PPAP/FAI souhaité | PPAP-04, PPAP-05 | FAI formulaires 1 à 3, partage client, décision | CA-01/09, lien révoqué refusé |
| 17 | Transverse, dashboards, bibliothèques et finition FR/EN | TRA-06, TRA-07, TRA-08, TRA-09 FR/EN | Dashboard complet, bibliothèques, NC liées, interface FR/EN | Tous KPI cohérents, traductions complètes |
| 18 | V2 IA et déclencheurs PPAP | TRA-10, PPAP-06 | Suggestion IA acceptée/rejetée, proposition de resoumission | Validation humaine obligatoire |
| 19 | V2 formation et arabe | TRA-11, TRA-09 arabe | Quiz fil rouge, interface arabe RTL | Progression tracée, RTL lisible |
| 20 | Durcissement et recette finale | Toutes | Parcours complet de démonstration | CA-01 à CA-10, sécurité, performance, documentation |

**Incrément 7 (2026-12-09)** — D-11/D-12 : revue AMDEC applicative avec séparation soumetteur/ingénieur qualité, export XLSX/PDF générique et non normatif d'une version approuvée (artefact immuable et audit du téléchargement), NC/réclamation reliée à une chaîne et proposition avec différence avant/après. Une acceptation humaine crée une nouvelle AMDEC brouillon et conserve l'original approuvé ; aucune approbation automatique. Les modèles officiels/client, l'import NC externe et les autres usages TRA-06 restent aux incréments ultérieurs. CA-04/09 sont vérifiés sur ce seul vertical slice par le test ciblé, pas déclarés couverts globalement.

**Incrément 8 (backend, 2026-12-09)** — D-13/D-14 : plan brouillon issu des contrôles explicites d'une PFMEA approuvée, référence stable de caractéristique et provenance de chaque ligne ; champs obligatoires à l'édition et au contrôle de cohérence ; quatre phases ordonnées/critérisées par le tenant, transitions auditées par nouvelle révision ; aperçu d'impact d'une nouvelle PFMEA et proposition de nouvelle révision brouillon. La publication PDS-04/05 reste bloquée tant que MSA/étalonnage et postes/mobile n'existent pas ; les écarts « Ppk non disponible » ne produisent aucun seuil ou calcul implicite. TRA-02 et TRA-03 sont partiels (calcul à la demande, périmètre PFMEA ↔ plan), sans UI ni veille événementielle globale. CA-02/03/04/09/10 : vérification ciblée sur ce vertical slice uniquement.

**Incrément 14 (2026-12-10)** — MOB-04 et MOB-07 : adaptateur d'instrument connecté simulé (Bluetooth/USB factices, device ID local, valeur brute jamais corrigée, attribution et repli manuel) et lecteur d'instructions/étalons visuels limité aux versions approuvées du poste, avec cache SQLite de métadonnées (`offline_documents`) et journal d'accès de session. Aucun SDK natif, binaire de pièce jointe, transport HTTP, audit serveur ni publication PDS-05 ; les contenus restent **DÉMO — non normatifs**. CA-06 n'est vérifié que par les tests mobiles hors appareil, pas par une recette E2E.

**Incrément 15 (backend, 2026-12-10)** — PPAP-01 à PPAP-03 et CA-08 (backend uniquement, TRA-07 partiel) : migration unique `0019_ppap_core.sql` (profils client versionnés, 18 éléments configurables avec type de source, règles de niveau 1–5 explicites, dossiers liés à une révision produit approuvée, éléments avec provenance par référence, PSW append-only) et service `apps/web/src/server/ppap-services.ts`. Le catalogue `DEMO-PPAP-18` est fourni comme base **DÉMO — non normative** ; aucune matrice de niveaux n'est préconfigurée et le tenant doit créer ses règles. Chaque élément porte un statut (`missing`, `draft`, `available`, `rejected`) et une provenance (`source_kind`, identifiant, version) sans copie du contenu des modules ; un plan de surveillance non publiable et une capabilité non validée restent bloquants. Le PSW applicatif exige une révision approuvée, tous les éléments requis disponibles et une confirmation explicite ; il est append-only, sans valeur juridique, et une resoumission exige un nouveau dossier. Aucun écran, export FAI, partage client, seuil ou référentiel validé n'est livré ; CA-08 est vérifié par le test ciblé, pas par une recette navigateur.

**Incrément 16 (2026-12-10)** — PPAP-04/05 partiels : `0020_ppap_fai_sharing.sql` ajoute un FAI générique à trois vues référencées et des déclarations de caractéristique canonique, distinct du dossier PPAP signé et figé. Le modèle `DEMO-FAI-3` n'est pas EN9102 ; les valeurs sont déclaratives sans verdict de conformité, et le gel du FAI n'est pas une approbation. Le partage porte sur un dossier signé et un utilisateur actif déjà membre du même tenant/site avec rôle consultant ou auditeur : accès nominatif expirant (30 jours maximum), révocation, retour unique append-only, contrôle serveur à chaque lecture et décision. Aucun lien public, inscription client externe, formulaire EN9102 autorisé, export PDF ni décision qualité d'approbation ; CA-01/09/10 sont vérifiés seulement sur ce contrat ciblé, pas globalement.

**Incrément 17 (2026-12-10, vue ciblée)** — TRA-07 partiel : tableau opérationnel APQP/AMDEC/SPC/PPAP sur `/dashboard`, lecture seule FR/EN, projets filtrés par tenant/site/équipe et droits de chaque module contrôlés côté serveur. Compteurs de livrables/phases, actions ouvertes/en retard, alertes ouvertes, dernière étude Cpk persistée par caractéristique et dossiers PPAP signés/non signés ; aucun seuil RAG, objectif ou verdict de conformité. Cpk exploratoire **DÉMO — non normatif**. Aucune migration ni graphique lourd. Les volets bibliothèques, NC transverses et finition globale TRA-06/08/09 du jalon 17 restent à traiter ; ni TRA-07 complet ni CA globaux ne sont déclarés couverts.

**Incrément 18 (2026-12-10, V2 isolée)** — TRA-10/PPAP-06 partiels : adaptateur local `DEMO-LOCAL-1` produisant uniquement une invitation générique à vérifier une AMDEC (aucun contenu de modes/causes généré), cartes de suggestion en brouillon, revue humaine distincte acceptée/refusée avec audit ; règles PPAP tenant versionnées pour les types processus/site/fournisseur, déclenchement sur événements **déclarés manuellement** seulement et proposition de resoumission revue par un autre humain. L'acceptation n'applique aucune modification et ne soumet aucun dossier ; la création ultérieure utilise explicitement le flux PPAP existant. `0021_v2_proposals.sql` est la seule migration ; écran `/v2/proposals` FR/EN. Ni LLM externe, détection automatique des modifications, approbation normative, ni couverture globale des exigences V2/CA ne sont annoncés.

**Incrément 19 (2026-12-10, V2 isolée)** — TRA-11 partiel : quiz fil rouge fictif et versionné `DEMO-RAMAQS-THREAD` v1, trois questions FR/EN/ar, score brut sans seuil de réussite ni certification, tentatives append-only/auditées et idempotentes bornées tenant/site/utilisateur (`0022_v2_training.sql`). Le catalogue est un contenu DÉMO figé en code, sans éditeur administrateur. TRA-09 arabe partiel : `lang="ar"`/`dir="rtl"` sur le contenu `/v2/training?lang=ar`, clés propres au lot, shell et autres écrans FR/EN inchangés ; pas de RTL global ni de CSS refactorisé. La migration a été vérifiée sur PGlite temporaire et tests isolés, mais pas appliquée à `.data/pglite` occupée par des serveurs Next préexistants. Aucun effet qualité, contenu normatif, critère CA global ni couverture arabe complète revendiqués.

Le [chantier 02-B](CHANTIER-02-B-ARCHITECTURE.md) étend la fondation TRA-01 avec les identités d’article et de caractéristique, les spécifications versionnées et l’application datée par site et projet. Les contrôles CA-02, CA-04 et CA-09 sont bornés à cette tranche. Les écrans communs de 02-C et la couverture de publication de CA-03 restent à traiter.

## 6. Couverture détaillée par exigence

Chaque ligne indique les écrans, les règles métier, les données, les critères d'acceptation, les dépendances et l'incrément. Les IDs `CA-xx` renvoient à `docs/CRITERES-ACCEPTATION.md`. Les exigences S et V2 restent dans le périmètre final ; leur incrément indique seulement l'ordre de livraison.

| Module | Nombre d'exigences | IDs couverts |
|---|---:|---|
| APQP | 6 | APQP-01 à APQP-06 |
| AMDEC | 7 | AMD-01 à AMD-07 |
| Plan de surveillance | 5 | PDS-01 à PDS-05 |
| MSA | 5 | MSA-01 à MSA-05 |
| SPC | 6 | SPC-01 à SPC-06 |
| PPAP et FAI | 6 | PPAP-01 à PPAP-06 |
| Transverse | 11 | TRA-01 à TRA-11 |
| Mobile | 10 | MOB-01 à MOB-10 |
| **Total** | **56** | **Toutes les exigences M, S et V2** |

### 6.1 APQP

| ID | Écrans | Règles métier | Données | Critères d'acceptation | Dépendances | Inc. |
|---|---|---|---|---|---|---|
| **APQP-01** (M) | Liste des projets, assistant de création, choix du modèle, fiche projet | Modèle versionné ; projet rattaché au tenant et au site ; équipe affectée selon rôle ; aucun contenu propriétaire non licencié | Project, ProjectTemplate, ProjectPhase, DeliverableTemplate | Projet créé avec phases et livrables du modèle ; isolation tenant ; audit | Référentiel, workflow, TRA-08 | 4 |
| **APQP-02** (M) | Vue Gantt, tableau des livrables, affectation, détail livrable | 5 phases ordonnées ; responsable et échéance ; dépendances ; statut ; retard visible ; seuls les membres autorisés modifient | ProjectPhase, Deliverable, Assignment, Milestone | Gantt cohérent ; contrôle des droits ; CA-10 | APQP-01, workflow | 4 |
| **APQP-03** (M) | Liste des jalons, checklist, décision, signature, historique | Checklist versionnée ; décision go, go sous réserve ou stop ; signature avec identité, intention et date ; revue approuvée immuable ; stop bloque la phase suivante | GateReview, ChecklistItem, Approval, SignatureEvent | Décision et signature persistées ; CA-04 ; CA-09 | TRA-04, rôles | 4 |
| **APQP-04** (M) | Registre des caractéristiques, fiche, admin des symboles client, badges dans les modules | Identité stable ; classe CC/SC/KC configurable ; symboles client par tenant ; référence unique, pas de duplication ; propagation | Characteristic, CharacteristicClass, CustomerSymbol, ProductRevision | Même ID dans APQP, AMDEC, plan, SPC et PPAP ; CA-02 | TRA-01, analyse d'impact | 2 puis 4/6/8 |
| **APQP-05** (S) | Registre des risques, matrice, métriques programme | Cotation configurable ; responsable et échéance ; métriques calculées ; aucun seuil inventé | ProjectRisk, RiskRatingProfile, ProgramMetric | Risque tracé ; métrique cohérente avec la source | APQP-01/02, dashboards | 5 |
| **APQP-06** (S) | Assistant d'import, liste des fichiers, aperçu, lien révision produit | Stockage privé ; URL signée ; type et taille ; nom neutralisé ; analyse antivirus si disponible ; versionné ; pas d'écrasement | Attachment, ProductRevision, BomItem | Fichier lié à la bonne révision ; accès non autorisé refusé ; CA-01 | Stockage, référentiel | 5 |

### 6.2 AMDEC

| ID | Écrans | Règles métier | Données | Critères d'acceptation | Dépendances | Inc. |
|---|---|---|---|---|---|---|
| **AMD-01** (M) | Liste FMEA, assistant 7 étapes, arbre structure, fonctions, chaîne de défaillance | 7 étapes ; DFMEA ou PFMEA ; structure liée produit/process ; effets, modes et causes ; provenance ; versionné | Fmea, FmeaItem, StructureNode, Function, FailureChain, Effect, FailureMode, Cause | Chaîne complète ; navigation 7 étapes ; CA-02/03 | Référentiel, workflow | 6 |
| **AMD-02** (M) | Éditeur de gamme, étapes, éléments 4M, vue logigramme | Étapes et éléments synchronisés ; catégories 4M configurables ; modification impacte la FMEA ; audit | Process, ProcessStep, WorkElement, WorkElementCategory | Changement répercuté ; CA-03 ; isolation | TRA-01 | 6 |
| **AMD-03** (M) | Admin des grilles, tableau S/O/D, badge AP, option RPN | Grilles versionnées par tenant ou client ; AP calculée depuis une table validée ; RPN optionnel ; recotation historisée | RatingProfile, RatingScale, ApmRule, FmeaRating, RatingHistory | AP conforme aux jeux de référence ; version tracée ; CA-02 | AMD-01, TRA-08, tables validées | 6 |
| **AMD-04** (M) | Suivi des actions, détail, preuves, recotation | Responsable, échéance et statut ; preuve privée ; recotation conserve l'historique ; alerte retard ; audit | Action, ActionEvidence, RatingHistory | Action traçable ; CA-09 ; recotation visible | Workflow, stockage | 6 |
| **AMD-05** (M) | Bibliothèque, recherche, import, admin | Portées tenant ou global ; provenance ; import par référence ; pas de contenu propriétaire ; versionné | FmeaLibrary, LibraryItem, ProcessFamily | Réutilisation sans duplication ; provenance visible | AMD-01, TRA-08 | 6 |
| **AMD-06** (S) | Détail NC, panneau d'impact, proposition, diff | Proposition seulement ; validation humaine ; lien vers la chaîne de défaillance ; pas d'auto-approbation ; audit | NonConformity, Claim, FmeaChangeProposal | Proposition liée ; acceptation crée une révision ; CA-04/09 | TRA-06, workflow | 7 puis 17 |
| **AMD-07** (M) | Dialogue export, choix template, suivi, téléchargement | Export d'une révision approuvée ; template versionné ; provenance ; droits ; audit | ExportJob, ExportTemplate, DocumentRevision | Export fidèle ; accès refusé si non autorisé ; CA-09 | AMD-01 à AMD-05, génération documentaire | 7 |

### 6.3 Plan de surveillance

| ID | Écrans | Règles métier | Données | Critères d'acceptation | Dépendances | Inc. |
|---|---|---|---|---|---|---|
| **PDS-01** (M) | Assistant de génération, sélection des contrôles PFMEA, aperçu diff, mapping des lignes | Contrôles PFMEA approuvés ; lien source par ligne ; contrôle manquant signalé ; brouillon généré | ControlPlan, ControlPlanRevision, ControlPlanLine, FmeaControlLink | CA-03 ; provenance par ligne | AMDEC, workflow | 8 |
| **PDS-02** (M) | Onglets phases, critères de sortie, transition | Prototype, pré-lancement, production et Safe Launch ; critères obligatoires ; transition auditée ; pas de saut sans décision | ControlPlanPhase, PhaseExitCriterion, PhaseTransition | Transition bloquée si critères manquants ; audit | PDS-01, workflow | 8 |
| **PDS-03** (M) | Éditeur de ligne, validation, plan de réaction | Moyen, échantillon, fréquence et réaction obligatoires ; validation serveur ; pas de publication incomplète | ControlPlanLine, ReactionPlan, ReactionStep | Ligne incomplète non publiable ; CA-03 | PDS-01 | 8 |
| **PDS-04** (M) | Sélecteur instrument, statut MSA, étalonnage, validité | Instrument étalonné et MSA acceptable ; blocage si invalide ; dérogation autorisée et auditée | Instrument, Calibration, MsaStudy, ControlPlanLine | CA-05 ; instrument invalide bloqué | MSA | 8 puis 9 |
| **PDS-05** (M) | Assistant publication, mapping poste, aperçu mobile, historique | Révision approuvée et publiée ; périmètre poste ; version et ETag ; ancienne version révoquée ; audit | ControlPlanRevision, Workstation, MobileWorkPackage, PublishEvent | Mobile ne voit que son poste ; version correcte ; CA-06 | PDS-01 à PDS-04, mobile | 8 puis 13 |

### 6.4 MSA et instruments

| ID | Écrans | Règles métier | Données | Critères d'acceptation | Dépendances | Inc. |
|---|---|---|---|---|---|---|
| **MSA-01** (M) | Liste instruments, fiche, étalonnages, alertes | Code unique par tenant ; résolution ; validité ; statut ; alerte échéance ; audit | Instrument, Calibration, InstrumentAlert | Échéance visible ; instrument expiré bloqué ; CA-05 | Tenancy | 9 |
| **MSA-02** (M) | Assistant R&R, grille de mesures, résultats, graphiques, conclusion | Formules validées ; plan d'étude ; %R&R et ndc côté serveur ; version de règles ; seuils validés | MsaStudy, MsaMeasurement, MsaResult, RuleSetVersion | Conforme aux jeux de référence ; version tracée ; CA-05 | MSA-01, jeux validés | 9 |
| **MSA-03** (M) | Assistant attributs, matrice de confusion, Kappa, accord | Référence ; appréciateurs ; essais ; calcul serveur ; seuils validés | AttributeStudy, AttributeTrial, AttributeResult | Conforme aux fixtures ; conclusion traçable | MSA-01 | 9 |
| **MSA-04** (S) | Assistant biais, linéarité, stabilité, graphiques | Formules validées ; valeurs de référence ; série temporelle ; conclusion ; version | BiasStudy, LinearityStudy, StabilityStudy, MsaResult | Fixtures ; traçabilité | MSA-01/02 | 10 |
| **MSA-05** (M) | Panneau validité, message de blocage, demande de dérogation | Blocage serveur ; dérogation avec permission, motif et audit ; réévaluation après étalonnage ou étude | InstrumentValidity, Derogation, AuditEvent | CA-05 ; blocage explicite | MSA-01 à MSA-03, SPC | 9 puis 11 |

### 6.5 SPC

| ID | Écrans | Règles métier | Données | Critères d'acceptation | Dépendances | Inc. |
|---|---|---|---|---|---|---|
| **SPC-01** (M) | Saisie mesure, lot, instrument, indicateur offline | Valeur brute, unité et précision ; source ; horodatage ; utilisateur et appareil ; révision du plan ; idempotence ; instrument valide ; pas d'écrasement | Measurement, MeasurementSource, Device, PlanRevision | CA-05/06 ; doublon synchronisé une fois | PDS, MSA, sync | 11 puis 13/14 |
| **SPC-02** (M) | Tableau de bord cartes, détail série, configuration, limites | Type de carte selon les données ; constantes validées ; versionnées ; calcul serveur ; limites de contrôle distinctes des spécifications | ChartSeries, ChartRuleSet, ChartEvaluation, ControlLimit | Fixtures ; CA-07 ; version tracée | SPC-01 | 11 |
| **SPC-03** (M) | Admin règles, testeur, explication du signal | Western Electric et Nelson configurables ; versionnées ; déterministes ; explication lisible ; pas de règle inventée | ChartRuleSet, ChartRule, RuleVersion | Signaux de référence détectés ; CA-07 | SPC-02 | 11 |
| **SPC-04** (M) | Boîte d'alertes, détail, assistant réaction, notifications | Signal crée une alerte ; réaction obligatoire ; étapes datées et attribuées ; alerte ouverte si incomplète ; outbox ; offline en attente | Alert, Reaction, ReactionStep, NotificationOutbox | CA-07 ; CA-06 hors ligne | SPC-03, notifications | 11 puis 13 |
| **SPC-05** (M) | Rapport capabilité, histogramme, test de normalité, interprétation | Formules validées ; taille d'échantillon ; méthode de normalité ; pas de Cpk comme verdict de conformité ; version | CapabilityStudy, CapabilityResult, NormalityTest | Fixtures ; rapport traçable | SPC-01/02 | 11 |
| **SPC-06** (S) | Annotation de carte, marqueurs, filtres | Annotation liée à la mesure ou à la date ; utilisateur et date ; ne modifie pas la valeur brute ; audit | ChartAnnotation, EventType | Annotation visible ; valeur brute inchangée | SPC-02 | 12 |

### 6.6 PPAP et FAI

| ID | Écrans | Règles métier | Données | Critères d'acceptation | Dépendances | Inc. |
|---|---|---|---|---|---|---|
| **PPAP-01** (M) | Tableau de bord soumission, checklist des 18 éléments, détail, provenance, manquants | Exigences par niveau et client ; liens automatiques ; statut ; preuve ; pas de complétion fictive ; versionné | Submission, SubmissionItem, ElementRequirement, SourceLink | CA-08 ; provenance par élément | Modules cœur | 15 |
| **PPAP-02** (M) | Sélecteur de niveau, matrice client, configuration | Niveaux 1 à 5 ; exigences client ; changement audité ; pas de matrice inventée | SubmissionLevel, ClientRequirementProfile | Éléments corrects pour le niveau et le client ; CA-08 | TRA-08, PPAP-01 | 15 |
| **PPAP-03** (M) | Éditeur PSW, aperçu, signature, téléchargement | PSW pointe les révisions exactes ; signature ; PSW approuvé immuable ; nouvelle version pour resoumission ; audit | Psw, PswRevision, Approval, DocumentRevision | CA-08/04/09 ; bonne révision | Workflow, PPAP-01/02 | 15 |
| **PPAP-04** (S) | Dossier FAI, formulaires 1 à 3, mapping caractéristiques, export | Formulaires configurables ; contenu EN9102 depuis templates licenciés ou validés ; traçabilité ; signature | FaiRecord, FaiForm, FaiCharacteristic, Attachment | Formulaires 1 à 3 générés avec provenance ; template validé | PPAP-01, référentiel, export | 16 |
| **PPAP-05** (S) | Partage, expiration et révocation, portail client, décision | Lien signé courte durée ou compte nominatif ; moindre privilège ; expiration et révocation ; audit ; pas de bucket public | ShareGrant, ClientAccess, Decision | CA-01/09 ; lien révoqué refusé | PPAP-01 à PPAP-03, auth et stockage | 16 |
| **PPAP-06** (V2) | Admin déclencheurs, événements de changement, proposition de soumission | Déclencheurs configurables ; proposition, pas auto-soumission ; validation humaine ; audit | ChangeEvent, SubmissionTriggerRule, Proposal | Déclencheur détecté ; proposition nécessitant approbation | Audit, référentiel, PPAP | 18 |

### 6.7 Fonctions transverses

| ID | Écrans | Règles métier | Données | Critères d'acceptation | Dépendances | Inc. |
|---|---|---|---|---|---|---|
| **TRA-01** (M) | Admin référentiel, recherche, liens | Source unique ; IDs stables ; tenant ; révisions ; pas de duplication | Product, ProductRevision, Process, ProcessStep, Characteristic, Instrument, Workstation | CA-02 ; références inter-modules | Tenancy | 2 |
| **TRA-02** (M) | Tableau de cohérence, liste des écarts, filtres, résolution avec motif | Contrôles versionnés ; exécution serveur ; sévérité ; pas d'auto-fix ; audit ; exécution à la publication ou modification | CoherenceRule, CoherenceIssue, SourceLink | CA-03 ; écarts reproductibles | Modules, workflow | 8 et continu |
| **TRA-03** (M) | Panneau d'impact, graphe de dépendances, proposition de mise à jour | Parcours des références ; pas de modification silencieuse ; proposition crée un brouillon ou une révision ; audit | ImpactAnalysis, DependencyEdge, ChangeProposal | CA-02 ; documents impactés listés | Référentiel, workflow | 3 puis 8 |
| **TRA-04** (M) | Barre d'état document, soumission, revue, approbation, commentaires, signature | Transitions contrôlées ; rôles ; signature ; approbations liées à la révision ; immuabilité | DocumentRevision, Approval, SignatureEvent, WorkflowTransition | CA-04/09 | Auth et tenancy | 3 |
| **TRA-05** (M) | Historique des versions, journal d'audit, diff, export | Append-only ; UTC ; acteur ; objet et révision ; motif ; non-altérable ; rétention | DocumentRevision, AuditEvent, ChangeReason | CA-09 | Inc. 1 et 2 | 1 puis 3 et continu |
| **TRA-06** (S) | Liste NC, détail, import, lien chaîne de défaillance, actions | Source NC ; lien ; statut ; pas de modification automatique de la FMEA ; audit | NonConformity, Claim, FailureChainLink | NC traçable ; proposition FMEA | AMDEC | 17 |
| **TRA-07** (M) | Dashboard, widgets, filtres, drill-down | Agrégats serveur ; permissions ; fraîcheur ; définitions documentées ; pas de KPI trompeur | DashboardMetric et agrégats | KPI cohérents avec la source ; CA-10 | Modules cœur | 15 puis 17 |
| **TRA-08** (M) | Admin modèles, grilles, profils client, versioning | Versionné ; portée tenant ou client ; pas de contenu propriétaire ; nouveaux projets seulement ; révisions existantes inchangées | ProjectTemplate, RatingProfile, CustomerProfile, TemplateVersion | Modèle et grille sélectionnés ; version tracée | Tenancy, modules | 4/6 puis 17 |
| **TRA-09** (M, V2 arabe) | Sélecteur de langue, interface traduite, RTL arabe | Clés i18n ; pas de chaînes en dur ; français par défaut ; anglais complet ; arabe V2 RTL ; dates et nombres localisés | TranslationCatalog, Locale | FR et EN complets ; arabe RTL en V2 | Fondations | 1 puis 17 et 19 |
| **TRA-10** (V2) | Panneau assistant, cartes de suggestion, accepter ou rejeter, provenance | Sortie IA traitée comme proposition ; validation humaine ; pas d'écriture automatique ; confidentialité ; audit ; pas d'invention normative | AiSuggestion, AiFeedback, Approval | Aucune suggestion approuvée sans humain ; audit | Modules, workflow | 18 |
| **TRA-11** (V2) | Catalogue formation, quiz, progression, admin | Contenu versionné ; score ; aucun impact sur la production ; rôles | Course, Quiz, Question, Attempt | Quiz fonctionnel ; progression tracée | Données de démo | 19 |

### 6.8 Application mobile

| ID | Écrans | Règles métier | Données | Critères d'acceptation | Dépendances | Inc. |
|---|---|---|---|---|---|---|
| **MOB-01** (M) | Scanner, saisie manuelle, confirmation du contexte | QR ou code-barres vers poste et OF ; tenant et site ; scan invalide ; mapping offline ; audit | Workstation, WorkOrder, ScanEvent | Contexte correct ; CA-06 | PDS-05, mobile | 13 |
| **MOB-02** (M) | Liste des contrôles, détail, rappels | Plan publié seulement ; périmètre poste ; fréquence ; offline ; pas de plan obsolète | MobileWorkPackage, ControlPlanLine, Reminder | Contrôles conformes au plan ; CA-03/06 | PDS-05 | 13 |
| **MOB-03** (M) | Saisie SPC, attributs, carte en direct, validation | Validation ; résultat local provisoire ; synchronisation ; instrument valide ; pas d'écrasement | Measurement, AttributeResult, outbox locale | CA-05/06/07 | SPC, sync | 13 |
| **MOB-04** (S) | Appairage, lecture, repli manuel | Protocoles supportés ; device ID ; valeur brute ; pas de correction silencieuse ; adaptateur démo si matériel absent | Device, Reading, Instrument | Lecture attribuée ; adaptateur démo marqué | MOB-03 | 14 |
| **MOB-05** (M) | Alerte, assistant réaction, confirmation, escalade | Alerte serveur ; étapes guidées ; complétion obligatoire ; offline en attente ; audit | Alert, ReactionStep | CA-07 | SPC-04 | 13 |
| **MOB-06** (M) | Formulaire NC, photo, annotation, note vocale, file d'upload | Média privé ; métadonnées ; file offline ; données personnelles ; pas de perte | NonConformity, Attachment, MediaQueue | Média synchronisé une fois ; CA-06 | Stockage, sync | 13 |
| **MOB-07** (S) | Lecteur document, galerie d'étalons, cache offline | Versions publiées ; périmètre poste ; offline ; audit d'accès | WorkInstruction, VisualStandard, Attachment | Bonne version ; offline | PDS, stockage | 14 |
| **MOB-08** (M) | Statut de synchronisation, file, résolution de conflit | SQLite d'abord ; UUID ; outbox ; idempotence ; statuts ; conflits explicites ; retry ; pas de suppression | SyncMutation, OutboxItem, Conflict | CA-06 | SPC, PDS | 13 |
| **MOB-09** (M) | Permission notifications, push, deep link | Outbox ; retries ; consentement ; journal de livraison ; offline en attente | Notification, DeviceToken, DeliveryLog | Responsable notifié ; audit | SPC-04 | 13 |
| **MOB-10** (M) | Design system mobile, accessibilité | Cibles tactiles larges ; contraste ; taille ; test appareil ; usage avec gants | Tokens UI | Vérification manuelle ; actions critiques accessibles | Mobile | 13 |

## 7. Navigation et écrans

- **Web** : tableau de bord, projets APQP, référentiel produit/process, AMDEC, plans de surveillance, MSA et instruments, SPC et alertes, PPAP/FAI, administration (tenant, sites, utilisateurs, rôles, modèles, grilles), audit, cohérence, bibliothèques, assistant IA, formation, paramètres de langue.
- **Mobile** : connexion, scan poste/OF, contrôles du poste, saisie de mesure, carte en direct, alerte et réaction guidée, déclaration de NC avec photo et voix, file de synchronisation et conflits, instructions et étalons visuels, notifications, paramètres.
- **Cohérence visuelle** : mêmes libellés métier et mêmes badges de statut entre web et mobile ; états `brouillon`, `en revue`, `approuvé`, `remplacé`, `retiré` explicites.
- **Accessibilité** : navigation clavier web, contrastes, libellés, erreurs compréhensibles ; mobile en grands boutons utilisables avec des gants.

## 8. Règles transverses obligatoires

- **Tenant et permissions** : chaque requête serveur vérifie l'identité, l'adhésion, le site, le projet et l'action. Refus par défaut ; aucune confiance dans un identifiant fourni par le client.
- **Versionnement** : une révision approuvée est immuable. Toute évolution crée une nouvelle révision qui repasse par le workflow. Les approbations pointent sur la révision exacte.
- **Mesures brutes** : jamais d'écrasement. Une correction crée un événement audité ou une nouvelle mesure référencée.
- **Cohérence** : les contrôles PFMEA absents du plan, les moyens sans MSA et les caractéristiques spéciales sans capabilité sont signalés avec leur source.
- **Impact** : toute modification affiche les documents touchés et propose une mise à jour ; elle ne modifie jamais silencieusement un document approuvé.
- **Calculs** : les calculateurs SPC/MSA sont déterministes, versionnés, testés sur des jeux de référence validés et exécutés côté serveur.
- **Offline** : écriture SQLite avant confirmation ; UUID client ; clé d'idempotence ; conflits explicites ; aucune perte de charge utile.
- **Notifications** : outbox transactionnelle, retries, journal de livraison ; une panne d'envoi n'annule jamais l'enregistrement métier.
- **Fichiers** : stockage privé, URL signée courte durée, type et taille validés, nom neutralisé, droits vérifiés à chaque accès.
- **IA** : toute sortie est une proposition marquée comme telle ; validation humaine obligatoire ; aucune suggestion ne devient une décision qualité approuvée.
- **i18n** : aucune chaîne visible en dur ; français par défaut, anglais complet, arabe V2 avec RTL.
- **Audit** : acteur, action, date UTC, objet et révision, motif, résultat ; historique non altérable par un utilisateur standard.

## 9. Vérification et recette

### 9.1 Couverture des critères d'acceptation

| Critère | Incréments de vérification | Preuve attendue |
|---|---|---|
| CA-01 Cloisonnement multi-entreprise | 1, 2, 3, 16 | Tests avec deux tenants, accès direct par ID refusé |
| CA-02 Chaîne de caractéristique | 2, 4, 6, 8, 11, 15 | Même ID dans tous les modules, analyse d'impact |
| CA-03 Cohérence PFMEA et plan | 6, 8 | Contrôle PFMEA absent signalé à la publication |
| CA-04 Workflow et immutabilité | 3, 4, 15 | Édition et suppression d'une révision approuvée refusées |
| CA-05 Instrument non acceptable | 9, 11, 13 | Mesure refusée ou dérogation auditée |
| CA-06 Mesure mobile hors ligne | 13, 14 | Coupure, redémarrage, retry, doublon, conflit sans perte |
| CA-07 Signal et réaction | 11, 13 | Alerte créée, réaction guidée, alerte ouverte si incomplète |
| CA-08 Dossier PPAP | 15, 16 | Éléments requis, provenance, manquants, PSW sur la bonne révision |
| CA-09 Audit | 1, 3, 15, 16 | Acteur, date UTC, objet, motif, résultat non altérables |
| CA-10 Permissions par portée | 1, 2 | Mutation hors site ou projet refusée |

### 9.2 Types de tests

- **Unitaires** : règles métier, calculateurs SPC/MSA, transitions de workflow, validation des schémas.
- **Intégration** : tenant et RLS, génération de plan, publication, approbation, mesure et outbox en transaction.
- **Sécurité** : deux tenants, ID deviné, rôle insuffisant, lien de partage révoqué, export non autorisé.
- **E2E web** : parcours chef de projet, méthodes, ingénieur qualité, responsable atelier, PPAP.
- **Mobile** : mode avion, fermeture forcée, retry, doublon, session expirée, plan mis à jour, permission révoquée, upload média différé.
- **Recette métier** : jeux de référence numériques approuvés par une personne compétente.

### 9.3 Scénario de démonstration finale

1. L'administrateur crée le tenant, le site, les utilisateurs et les rôles.
2. Le chef de projet crée un projet depuis un modèle et affecte les livrables.
3. Les méthodes définissent le process, les étapes et les éléments 4M.
4. L'ingénieur qualité construit la PFMEA, cote S/O/D, calcule l'Action Priority et planifie une action.
5. Il génère le plan de surveillance, lie les instruments et publie les contrôles du poste.
6. L'opérateur scanne le poste et l'OF, télécharge le paquet de travail et saisit une mesure hors ligne.
7. Après reconnexion, la mesure est synchronisée une seule fois ; un conflit est présenté explicitement.
8. Un signal SPC crée une alerte, guide la réaction et notifie le responsable atelier.
9. Un instrument expiré est bloqué ; après étalonnage, il redevient utilisable.
10. Le dossier PPAP niveau 3 est assemblé, les éléments manquants sont visibles et le PSW est signé.
11. Les formulaires FAI sont générés, le dossier est partagé avec le client puis le partage est révoqué.
12. Le dashboard, l'audit, la cohérence et les fonctions V2 (IA, quiz, arabe) sont présentés.

### 9.4 Definition of Done par incrément

- Exigences et critères `CA-xx` explicitement reliés.
- Écrans web et mobile cohérents, responsive et lisibles.
- Permissions vérifiées côté serveur et testées.
- Audit des actions sensibles.
- Tests unitaires, intégration et E2E pertinents exécutés.
- Données de démonstration marquées **DÉMO — non normatives**.
- Documentation et diagrammes mis à jour si le modèle change.
- Rapport honnête des fichiers modifiés, vérifications exécutées et limites connues.

## 10. Dépendances, risques et décisions ouvertes

- **Référentiels à fournir ou valider** : grilles S/O/D et table Action Priority, constantes et règles SPC, seuils MSA, 18 éléments PPAP, niveaux 1 à 5, formulaires FAI EN9102, symboles CC/SC/KC. Sans ces éléments, le moteur reste configurable et les données de démonstration sont explicitement non normatives.
- **Modèle client PPAP** : nécessaire pour PPAP-02, PPAP-03 et PPAP-04.
- **Politique de signature** : nombre de signatures, quorum et valeur juridique à confirmer.
- **Hébergement et auth** : démonstration locale ou publique, région, fournisseur ; auth e-mail et mot de passe validée pour le prototype.
- **Instruments connectés** : modèles, protocoles Bluetooth/USB et jeux de test ; sinon adaptateur de démonstration.
- **Assistant IA** : fournisseur, coût, confidentialité et politique de conservation des prompts.
- **Arabe** : traduction et validation RTL par un locuteur compétent.
- **Données personnelles et médias** : durée de conservation des photos et notes vocales.
- **Périmètre** : toute fonctionnalité bloquée est signalée ; aucune suppression silencieuse n'est autorisée.

## 11. Prochaine étape

1. Démarrer l'incrément 4 : APQP cœur (projets depuis modèles, phases, livrables, jalons et caractéristiques), en s'appuyant sur le workflow de révision sans prétendre couvrir ses autres classes de document.
2. Conserver les exigences M, S et V2 dans le périmètre global et demander les décisions métier ouvertes avant d'implémenter leurs règles.






