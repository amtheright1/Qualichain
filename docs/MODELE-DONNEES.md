# Modèle de données métier

Ce modèle est logique et ne fige pas encore le schéma SQL final. Les clés primaires sont des identifiants UUID; les objets client portent un `tenant_id`. Les champs normatifs et seuils restent configurables selon les références métier autorisées.

## Entités principales

| Domaine | Entités | Rôle |
|---|---|---|
| Accès | Tenant, Site, User, Membership, RoleGrant | Entreprise et droits portés par site/projet |
| APQP | ProjectTemplate, Project, ProjectTeamMember, ProjectPhase, Deliverable, GateReview, ProjectRisk, RiskRatingProfile | Cycle projet, affectations, phases, décisions de jalon, risques et cotation configurable |
| Référentiel | Product, ProductRevision, Process, ProcessStep, WorkElement, Characteristic | Source canonique des objets industriels |
| Fondations 02-B | CharacteristicIdentity, ProductRevisionContext, ProductRevisionApplicability | Identité durable, rattachement révision/site/projet, décision d’application datée |
| Fichiers | Attachment, BomItem | Plans/nomenclatures privés, versionnés et liés à la révision produit |
| AMDEC | Fmea, FmeaItem, FailureChain, Control, Action, RatingProfile | Modes, causes, effets, contrôles, cotations, actions |

| Surveillance | ControlPlan, ControlPlanRevision, ControlPlanLine, ReactionPlan | Contrôle en production et méthode de réaction |
| Mesure | Instrument, Calibration, MsaStudy, MsaResult | Moyens de mesure, validité et études |
| SPC | Measurement, ChartRuleSet, ChartEvaluation, Alert, Reaction | Données brutes, évaluation et actions correctives |
| Soumission | Submission, SubmissionItem, Psw, FaiRecord, ShareGrant | PPAP/FAI, preuves, décision client |
| Gouvernance | ProductRevisionWorkflowEvent, DocumentRevision, Approval, AuditEvent, Attachment, SyncMutation | Transitions de revue append-only, version immuable, audit et mode offline |

**Complément incrément 7 :** `Fmea.parentFmeaId` lie les versions immuables ; `FmeaWorkflowEvent` journalise soumission/revue/approbation avec séparation des personnes. `FmeaNonconformity` relie une NC ou réclamation saisie à un projet, une AMDEC approuvée et sa chaîne ; `FmeaChangeProposal` conserve l'effet avant/après, la décision humaine et le nouvel ID brouillon éventuel. `FmeaExportTemplate` versionne les deux formats génériques non normatifs ; `FmeaExportJob` conserve les octets immuables, leur empreinte SHA-256, l'auteur et la provenance de l'AMDEC approuvée. Les caractéristiques des révisions brouillon conservent leur ID canonique.

**Complément incrément 8 :** `ControlPlanPhaseProfile` → `ControlPlanPhaseRule` → `ControlPlanExitCriterion` définit par tenant une séquence versionnée et immuable ; `ControlPlanCriterionCheck` trace les vérifications de sortie append-only. `ControlPlan` → `ControlPlanRevision` → `ControlPlanLine` contient des brouillons liés à une PFMEA approuvée, à un contrôle explicite (mode/cause + prévention/détection) et à la caractéristique canonique. `ControlPlanTransition` relie les révisions successives sans écraser les précédentes. Les identifiants instrument/MSA/étalonnage/poste sont réservés, non vérifiés et non publiables à cette étape. Les écarts de cohérence sont déterministes et calculés à la lecture, sans auto-correction.

**Complément incrément 9 :** `MsaInstrument` (tenant/site, résolution, unité, retrait) → `MsaCalibration` (historique append-only, échéance) ; `MsaRuleSet` (version/provenance, seuils client facultatifs, autorisation explicite de dérogation) → `MsaStudy` (entrées/résultat instantanés, caractéristique canonique si applicable) ; `MsaDerogation` (administrateur, motif, expiration et audit). Les règles, étalonnages, études et dérogations sont immuables. La validité est recalculée à une date donnée, sans publication de PDS ni enregistrement SPC dans cet incrément.

**Complément incrément 10 :** `MsaStudy.kind` accepte en plus `bias`, `linearity` et `stability` pour MSA-04. Ces études conservent les entrées et le résultat calculé (biais, écart-type, statistique t, pente, R², résidu) et exigent une caractéristique canonique de même unité. Aucun seuil MSA-04 n'est stocké : `acceptable` reste indéterminé et les études MSA-04 ne participent pas encore à la validité SPC.

**Complément incrément 11 :** `SpcMeasurement` (tenant/site/projet, caractéristique et instrument canoniques, lot, valeur brute, unité, précision, source, appareil, horodatage, clé d'idempotence, liens PDS optionnels) est append-only ; une clé de mutation n'est acceptée qu'une fois par tenant. `SpcRuleSet` fige par version le type de carte (`xbar_r` ou `individuals`), les constantes fournies et les règles d'alarme. `SpcEvaluation` conserve les entrées, la version de règle et les signaux ; `SpcAlert` est dédupliquée par clé de mesure, suivie par des `SpcReactionStep` append-only et une `SpcNotificationOutbox` en attente. `SpcCapabilityStudy` fige capabilité et test de normalité. Les écrans `/spc`, `/spc/characteristics/[id]` et `/spc/alerts` lisent ces tables via les services existants. Aucun seuil d'acceptation, constante normative ou rendu graphique n'est ajouté.

**Complément incrément 12 :** `SpcChartAnnotation` (tenant, caractéristique canonique, mesure et/ou date, instrument optionnel, type `lot`/`tool`/`adjustment`/`other`, libellé, notes, auteur, horodatage) est append-only et auditée. Elle ajoute un marqueur lisible sur la carte sans modifier `SpcMeasurement` ; elle ne crée aucune approbation et n'entre pas dans les calculs. L'écran `/spc/characteristics/[id]/annotations` liste et crée ces annotations, avec filtres type/période et rappel sur la fiche caractéristique ; aucune valeur normative, aucun rendu graphique de marqueur ni annotation SPC-07 n'est ajouté.

**Complément incrément 13 :** `MobileWorkPackage` fige un paquet de travail borné projet/site (caractéristiques canoniques, instruments du site, jeux de règles, lignes de plan optionnelles) avec un `etag` SHA-256 déterministe, une version et une provenance DÉMO — non publiable (PDS-05 fermé). `MobileSyncMutation` journalise en append-only le résultat d'une mutation hors ligne par `client_mutation_id` et empreinte de contenu (`synced`, `duplicate`, `conflict`, `rejected`) ; une clé réutilisée avec un contenu différent est un conflit, jamais un écrasement. Côté appareil, SQLite conserve le paquet et une outbox locale (`pending`, `synced`, `conflict`, `rejected`) dont la reprise et la déduplication sont testées hors appareil ; aucun écran, média, push ni publication n'est livré.

## Fondations du référentiel industriel

Le modèle livré au [chantier 02-B](CHANTIER-02-B-ARCHITECTURE.md) conserve `products` comme catalogue d’articles. Une organisation possède un article, qui peut avoir plusieurs révisions. Une révision est rattachable à plusieurs sites ou projets et ses périodes d’application sont enregistrées séparément de l’approbation.

Une identité `characteristic_identities` est liée à un article. Chaque ligne `characteristics` représente une spécification exacte dans une révision produit et conserve l’UUID référencé par les Core Tools. Les futures gammes versionnées, nomenclatures multiniveaux, exigences client, identifiants externes et postes sont décrits dans le modèle cible 02-B.

## Cardinalités

- Un tenant contient des sites, projets, modèles APQP et membres; une adhésion associe un utilisateur à un tenant/site avec un rôle.
- Un projet APQP sélectionne une version de modèle, copie cinq phases et leurs livrables; les membres sont des adhésions autorisées du tenant/site, et les responsables de livrables restent des références utilisateur.
- Une revue de jalon capture une décision `go`, `go_with_conditions` ou `stop`, un commentaire, l'identité/intention du chef de projet et un instantané des livrables. Un `stop` bloque le démarrage de la phase suivante jusqu'à une revue ultérieure non-stop.
- Un projet utilise une révision produit/process; une étape contient des éléments de travail; une caractéristique peut être référencée par plusieurs contrôles et documents.
- Une PFMEA regroupe des items et chaînes de défaillance liés aux étapes; un item référence des causes, effets, contrôles et actions.
- Une ligne de plan référence une caractéristique, une étape, un contrôle PFMEA source, une méthode, une fréquence, un échantillon, un instrument et un plan de réaction.
- Une MSA porte sur un instrument et une caractéristique/méthode; une mesure référence l'instrument, la ligne de plan, le contexte de lot/poste et l'utilisateur.
- Une évaluation SPC porte sur une série de mesures et une version de règles; un signal crée une alerte, puis une ou plusieurs réactions auditées.
- Un document possède plusieurs révisions; une révision approuvée est immuable et ses approbations pointent sur son identifiant exact.
- Une révision produit possède des événements de workflow append-only : soumission, demande de corrections, approbation applicative ou retrait. Chaque événement conserve l'acteur, son rôle, le commentaire, les états source/cible et l'horodatage UTC.
- Un risque projet référence un profil de cotation du tenant, une probabilité, une gravité, un responsable membre de l'équipe et une échéance. Le score est le produit probabilité × gravité ; un libellé de bande n'apparaît que si le tenant a configuré une bande couvrant ce score.
- Un fichier est immuable : chaque import crée une nouvelle version pour un même nom logique, un type et une révision produit, avec une clé de stockage opaque, une empreinte SHA-256 et un acteur. Une nomenclature importée crée des `BomItem` liés à la révision et au fichier source ; un article existant provoque un conflit sans écrasement.

## Diagramme ER (Mermaid)

```mermaid
erDiagram
  TENANT ||--o{ SITE : contient
  TENANT ||--o{ MEMBERSHIP : autorise
  USER ||--o{ MEMBERSHIP : rejoint
  SITE ||--o{ PROJECT : accueille
  TENANT ||--o{ APQP_PROJECT_TEMPLATE : configure
  APQP_PROJECT_TEMPLATE ||--o{ PROJECT : instancie
  PROJECT ||--o{ PROJECT_TEAM_MEMBER : affecte
  MEMBERSHIP ||--o{ PROJECT_TEAM_MEMBER : rejoint
  PROJECT ||--o{ PROJECT_PHASE : planifie
  PROJECT_PHASE ||--o{ PROJECT_DELIVERABLE : contient
  PROJECT_PHASE ||--o{ PROJECT_GATE_REVIEW : jalon
  USER ||--o{ PROJECT_DELIVERABLE : responsable
  USER ||--o{ PROJECT_GATE_REVIEW : decide
  TENANT ||--o{ RISK_RATING_PROFILE : configure
  RISK_RATING_PROFILE ||--o{ RISK_RATING_BAND : decoupe
  PROJECT ||--o{ PROJECT_RISK : analyse
  RISK_RATING_PROFILE ||--o{ PROJECT_RISK : cote
  USER ||--o{ PROJECT_RISK : possede
  PROJECT ||--o{ ATTACHMENT : stocke
  PRODUCT_REVISION ||--o{ ATTACHMENT : versionne
  USER ||--o{ ATTACHMENT : importe
  ATTACHMENT ||--o{ BOM_ITEM : fournit
  PRODUCT_REVISION ||--o{ BOM_ITEM : compose
  PROJECT ||--o{ PRODUCT_REVISION : utilise
  PRODUCT ||--o{ PRODUCT_REVISION : versionne
  PRODUCT_REVISION ||--o{ PRODUCT_REVISION_WORKFLOW_EVENT : trace
  USER ||--o{ PRODUCT_REVISION_WORKFLOW_EVENT : decide
  PRODUCT_REVISION ||--o{ CHARACTERISTIC : definit
  PROCESS ||--o{ PROCESS_STEP : decompose
  PROCESS_STEP ||--o{ WORK_ELEMENT : detaille
  PROJECT ||--o{ FMEA : contient
  FMEA ||--o{ FMEA_ITEM : regroupe
  PROCESS_STEP ||--o{ FMEA_ITEM : cible
  CHARACTERISTIC ||--o{ FMEA_ITEM : concerne
  FMEA_ITEM ||--o{ FAILURE_CHAIN : decrit
  FMEA_ITEM ||--o{ ACTION : genere
  PROJECT ||--o{ CONTROL_PLAN : contient
  CONTROL_PLAN ||--|{ CONTROL_PLAN_REVISION : versionne
  CONTROL_PLAN_REVISION ||--|{ CONTROL_PLAN_LINE : contient
  CONTROL_PLAN_LINE }o--|| CHARACTERISTIC : controle
  CONTROL_PLAN_LINE }o--o| FMEA_ITEM : provient_de
  CONTROL_PLAN_LINE }o--o| INSTRUMENT : mesure_avec
  INSTRUMENT ||--o{ CALIBRATION : etalonne
  INSTRUMENT ||--o{ MSA_STUDY : evalue
  CHARACTERISTIC ||--o{ MSA_STUDY : etudie
  CONTROL_PLAN_LINE ||--o{ MEASUREMENT : produit
  INSTRUMENT ||--o{ MEASUREMENT : utilise
  MEASUREMENT ||--o{ CHART_EVALUATION : evalue
  CHART_EVALUATION ||--o{ ALERT : declenche
  ALERT ||--o{ REACTION : exige
  PROJECT ||--o{ SUBMISSION : soumet
  SUBMISSION ||--o{ SUBMISSION_ITEM : rassemble
  PROJECT ||--o{ DOCUMENT_REVISION : documente
  DOCUMENT_REVISION ||--o{ APPROVAL : approuve
  USER ||--o{ AUDIT_EVENT : agit
```

## Champs transverses recommandés

Pour objets client : `id`, `tenant_id`, `site_id` si pertinent, `created_at`, `created_by`, `updated_at`, `updated_by`, `version`, `status`. Pour documents : `document_id` stable et `revision_id` immuable; `approved_at`, `approved_by`, `approval_state`, `supersedes_revision_id`. Pour mesures : `client_mutation_id` unique, `captured_at_local`, `captured_at_utc`, `received_at`, `device_id`, `source`, `unit`, `raw_value`, `plan_revision_id`.

Pour le vertical slice de l'incrément 3, `product_revisions.id` cible les événements `product_revision_workflow_events` ; `product_id` conserve l'identité durable du document produit. L'événement d'approbation est une validation applicative horodatée, sans signature juridique affirmée.

## Contraintes d'intégrité

- Toutes les relations entre objets doivent partager le même tenant; appliquer contraintes et politiques d'accès, pas seulement validations UI.
- `client_mutation_id` unique par tenant/appareil ou selon stratégie de clé d'idempotence retenue.
- Une révision approuvée n'autorise ni UPDATE ni DELETE métier ; les transitions sont limitées et associées à un événement append-only dans la même transaction.
- Les mutations APQP vérifient tenant, site, affectation projet et permission côté serveur ; les revues de jalon sont append-only et auditées transactionnellement.
- Le modèle intégré `DEMO-GENERIC-5` contient cinq phases placeholders et des livrables explicitement non normatifs ; il ne remplace aucun modèle AIAG, AS9145 ou client fourni et autorisé.
- Les processus, étapes, éléments 4M, caractéristiques et liens d'une révision produit ne sont modifiables que tant qu'elle est en brouillon.
- Un fichier importé est rattaché à une révision produit du projet courant ; une tentative sur une révision d'un autre projet est refusée. Les tables `attachments` et `bom_items` sont append-only par trigger : aucun UPDATE ni DELETE métier.
- Un contrôle publié référence une révision publiée du plan; chaque mesure garde cette révision de provenance.
- Une caractéristique a une unité et une définition de tolérance cohérentes pour une révision donnée; modification crée une nouvelle révision/impact.
- Une contrainte métier bloque l'instrument invalide à la saisie serveur, et une alerte explicite est renvoyée au mobile.

## Champs à préciser avec l'équipe métier

Définition des références produit/process (ERP/PLM?), gestion des variantes, code et symbole CC/SC/KC, format d'OF/lot, tolérances géométriques, niveaux PPAP client, pièces FAI, règles d'archivage, rattachement d'une mesure au poste, granularité des rôles et politique de conservation des photos/voix.
