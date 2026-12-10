# Diagrammes UML et architecture

Les diagrammes Mermaid ci-dessous sont une représentation de départ. Toute évolution majeure du modèle ou des flux doit mettre à jour les diagrammes.

### Flux AMDEC / NC / export (incrément 7)

```mermaid
flowchart LR
  D[Brouillon AMDEC] -->|soumission par auteur| R[En revue]
  R -->|ingénieur qualité distinct| A[AMDEC approuvée et immuable]
  R -->|corrections demandées| D
  A -->|modèle générique versionné| E[Artefact XLSX/PDF immuable]
  N[NC ou réclamation saisie] -->|chaîne liée| P[Proposition avec diff]
  A --> P
  P -->|acceptation humaine distincte| V[Nouvelle AMDEC brouillon]
  P -->|refus motivé| X[Proposition refusée]
  V -->|nouvelle soumission obligatoire| R
```

### Plan de surveillance brouillon / phases (incrément 8)

```mermaid
flowchart LR
  F[PFMEA approuvée et contrôles explicites] -->|liens source + caractéristique canonique| B[Plan brouillon]
  C[Profil tenant : 4 phases et critères versionnés] --> B
  B -->|vérification champs + critères| N[Nouvelle révision, phase suivante configurée]
  B -->|écarts PFMEA ou source changée| I[Aperçu impact / proposition brouillon]
  B -.->|refus sans preuve MSA et poste| P[Publication et paquet mobile différés]
```

## 1. Contexte système

```mermaid
flowchart LR
  Chef[Chef de projet]
  Qualite[Ingénieur qualité]
  Methodes[Méthodes]
  Operateur[Opérateur / contrôleur]
  Atelier[Responsable atelier]
  Auditeur[Auditeur / client]
  SaaS((QualiChain SaaS))
  Push[Service e-mail / push]
  ERP[Système ERP / MES externe]
  Chef -->|projets APQP, jalons| SaaS
  Qualite -->|AMDEC, plan, MSA, PPAP| SaaS
  Methodes -->|processus, étapes, instructions| SaaS
  Operateur -->|contrôles, mesures, écarts mobile| SaaS
  Atelier -->|alertes, réactions| SaaS
  Auditeur -->|consultation partagée| SaaS
  SaaS -->|notifications| Push
  ERP -.->|interface éventuelle, hors périmètre V1| SaaS
```

## 2. Cas d'utilisation

```mermaid
flowchart LR
  Chef[Chef de projet] --> U1((Créer projet APQP))
  Chef --> U2((Préparer revue de jalon))
  Methodes[Méthodes] --> U3((Définir process et étapes))
  Qualite[Ingénieur qualité] --> U4((Construire PFMEA))
  Qualite --> U5((Générer / valider plan de surveillance))
  Qualite --> U6((Gérer instrument et étude MSA))
  Qualite --> U7((Assembler dossier PPAP))
  Operateur[Opérateur] --> U8((Scanner poste / OF))
  Operateur --> U9((Saisir mesures SPC hors ligne ou en ligne))
  Operateur --> U10((Déclarer non-conformité))
  Responsable[Responsable atelier] --> U11((Traiter alerte et confirmer réaction))
  Auditeur[Auditeur / client] --> U12((Consulter dossier autorisé))
  U4 -.->|alimente| U5
  U5 -.->|publie contrôles| U9
  U9 -.->|si signal| U11
  U4 -.->|actions / preuves| U7
  U6 -.->|aptitude moyen| U9
```

## 3. Diagramme de composants

```mermaid
flowchart TB
  subgraph Clients
    WEB[Web Next.js]
    APP[Mobile Expo / React Native]
    SQLITE[(SQLite + file d'attente)]
    APP <--> SQLITE
  end
  subgraph Backend[Monolithe modulaire / API métier]
    IAM[Identity & tenancy]
    CORE[Référentiel produit/process]
    APQP[APQP]
    FMEA[AMDEC]
    PLAN[Plan de surveillance]
    MSA[MSA / instruments]
    SPC[SPC / alertes]
    PPAP[PPAP / FAI]
    WF[Workflow / versions / audit]
    SYNC[API de synchronisation]
    NOTIF[Outbox / notifications]
  end
  DB[(PostgreSQL)]
  FILES[(Stockage objet privé)]
  EXT[Push et e-mail]
  WEB --> IAM
  WEB --> APQP
  WEB --> FMEA
  WEB --> PLAN
  WEB --> MSA
  WEB --> SPC
  WEB --> PPAP
  APP <--> SYNC
  SYNC --> CORE
  SYNC --> PLAN
  SYNC --> SPC
  CORE --> DB
  APQP --> DB
  FMEA --> DB
  PLAN --> DB
  MSA --> DB
  SPC --> DB
  PPAP --> DB
  WF --> DB
  IAM --> DB
  SPC --> NOTIF
  NOTIF --> EXT
  PPAP --> FILES
  SYNC --> FILES
```

## 4. Diagramme de classes métier (UML)

```mermaid
classDiagram
  class Tenant {
    +UUID id
    +string name
  }
  class Site {
    +UUID id
    +string code
    +string name
  }
  class Membership {
    +UUID userId
    +UUID tenantId
    +UUID siteId
    +Role role
  }
  class Project {
    +UUID id
    +string code
    +ProjectStatus status
  }
  class Characteristic {
    +UUID id
    +string code
    +string name
    +string unit
    +CharacteristicClass class
  }
  class FmeaItem {
    +UUID id
    +string function
    +string failureMode
    +int severity
    +int occurrence
    +int detection
  }
  class ControlPlanRevision {
    +UUID id
    +int revisionNumber
    +DocumentState state
  }
  class ControlPlanLine {
    +UUID id
    +string method
    +string frequency
    +string sampleSize
  }
  class Instrument {
    +UUID id
    +string assetCode
    +decimal resolution
    +Date calibrationDue
  }
  class MsaStudy {
    +UUID id
    +MsaType type
    +MsaStatus status
  }
  class Measurement {
    +UUID id
    +UUID clientMutationId
    +decimal rawValue
    +DateTime capturedAt
  }
  class Alert {
    +UUID id
    +AlertStatus status
    +DateTime openedAt
  }
  class DocumentRevision {
    +UUID id
    +int revisionNumber
    +DocumentState state
    +DateTime approvedAt
  }
  Tenant "1" o-- "0..*" Site : contains
  Tenant "1" o-- "0..*" Membership : grants access
  Site "1" o-- "0..*" Project : hosts
  Project "1" o-- "0..*" Characteristic : references
  Characteristic "1" <-- "0..*" FmeaItem : analyzed by
  Project "1" o-- "0..*" ControlPlanRevision : owns
  ControlPlanRevision "1" o-- "1..*" ControlPlanLine : contains
  Characteristic "1" <-- "0..*" ControlPlanLine : controls
  FmeaItem "0..1" <-- "0..*" ControlPlanLine : derived from
  Instrument "0..1" <-- "0..*" ControlPlanLine : uses
  Instrument "1" o-- "0..*" MsaStudy : evaluated by
  ControlPlanLine "1" <-- "0..*" Measurement : measured for
  Instrument "0..1" <-- "0..*" Measurement : used by
  Measurement "1" <-- "0..*" Alert : may trigger
  Project "1" o-- "0..*" DocumentRevision : versions
```

## 5. Déploiement logique (vue UML simplifiée)

```mermaid
flowchart TB
  subgraph Device[Appareils utilisateurs]
    Browser[Navigateur web]
    Phone[Android / iOS]
    LocalDB[(SQLite chiffrable selon plateforme)]
    Phone <--> LocalDB
  end
  subgraph Cloud[Environnement cloud à choisir]
    Edge[HTTPS / WAF / point d'entrée]
    App[Application web et API]
    Postgres[(PostgreSQL managé)]
    ObjectStore[(Stockage privé de fichiers)]
    Worker[Worker notifications / jobs]
    Secrets[Gestionnaire de secrets]
    Edge --> App
    App --> Postgres
    App --> ObjectStore
    App --> Worker
    App --> Secrets
  end
  Provider[Prestataire push / e-mail]
  Browser -->|TLS| Edge
  Phone -->|TLS + synchro authentifiée| Edge
  Worker --> Provider
```

## 6. Séquence — publication d'un plan et contrôle mobile

```mermaid
sequenceDiagram
  actor IQ as Ingénieur qualité
  participant WEB as Web
  participant API as API métier
  participant DB as PostgreSQL
  actor OP as Opérateur
  participant APP as Mobile
  participant LOCAL as SQLite
  IQ->>WEB: Soumettre révision du plan
  WEB->>API: Vérifier cohérence et permissions
  API->>DB: Vérifier PFMEA, MSA, étalonnage et version
  DB-->>API: Résultats de cohérence
  API->>DB: Créer révision publiée et événement audit
  API-->>WEB: Révision publiée ou erreurs explicites
  OP->>APP: Scanner poste et ordre de fabrication
  APP->>API: Télécharger contrôles publiés et règles
  API-->>APP: Paquet signé/versionné pour le projet
  OP->>APP: Saisir une mesure
  APP->>LOCAL: Persister mesure + clé idempotence
  alt réseau disponible
    APP->>API: Synchroniser mutation
    API->>DB: Vérifier accès, plan, instrument, doublon
    API->>DB: Enregistrer mesure et évaluation SPC
    API-->>APP: Acceptation, alerte ou conflit à traiter
  else hors ligne
    APP-->>OP: Mesure enregistrée localement; sync en attente
  end
```

## 7. Activité — traitement d'un signal SPC

```mermaid
flowchart TD
  A([Début: mesure saisie]) --> B{Session et droits valides?}
  B -- Non --> X[Conserver en attente locale / demander reconnexion]
  B -- Oui --> C{Plan publié toujours applicable?}
  C -- Non --> Y[Marquer conflit: plan à actualiser]
  C -- Oui --> D{Instrument étalonné et MSA acceptable?}
  D -- Non --> Z[Refuser nouvelle mesure ou appliquer dérogation autorisée et auditée]
  D -- Oui --> E[Enregistrer mesure brute immuable]
  E --> F[Évaluer règles SPC versionnées]
  F --> G{Signal hors contrôle?}
  G -- Non --> H[Afficher résultat et continuer]
  G -- Oui --> I[Créer alerte et plan de réaction]
  I --> J[Notifier responsable via outbox]
  J --> K[Guider opérateur et enregistrer les actions]
  K --> L{Réaction documentée?}
  L -- Non --> M[Maintenir alerte ouverte et relancer selon politique]
  L -- Oui --> N[Clore ou escalader selon autorisation]
  H --> O([Fin])
  M --> O
  N --> O
```

## 8. Machine à états — révision de document

Vertical slice de l'incrément 3 : `ProductRevision`. Seul un ingénieur qualité différent du soumetteur courant peut approuver ; l'approbation est un événement applicatif, sans valeur juridique affirmée. Les états et signatures des autres classes de document restent à traiter dans leurs incréments.

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> IN_REVIEW: soumettre
  IN_REVIEW --> DRAFT: corrections demandées + commentaire
  IN_REVIEW --> APPROVED: approbation autorisée
  APPROVED --> SUPERSEDED: nouvelle révision approuvée
  DRAFT --> WITHDRAWN: retrait avec motif
  IN_REVIEW --> WITHDRAWN: retrait avec motif
  APPROVED --> [*]
  SUPERSEDED --> [*]
  WITHDRAWN --> [*]
  note right of APPROVED
    Révision immuable.
    Toute modification crée une nouvelle révision.
  end note
```

> Dans l'incrément 3, le vertical slice `ProductRevision` implémente brouillon, en revue, approuvé et retiré. La transition vers `SUPERSEDED` sera activée avec la création contrôlée de versions successeures ; les autres classes de documents restent à brancher dans leurs incréments.

```mermaid
sequenceDiagram
  actor Auteur as Auteur (Méthodes / Chef de projet)
  actor Qualite as Ingénieur qualité
  participant WEB as Web
  participant SVC as Service workflow
  participant DB as Base + audit
  Auteur->>WEB: Soumettre la révision avec motif
  WEB->>SVC: Vérifier session, portée, rôle et état DRAFT
  SVC->>DB: Écrire événement + IN_REVIEW + audit en transaction
  DB-->>WEB: État « en revue » et historique
  Qualite->>WEB: Approuver avec commentaire et confirmation
  WEB->>SVC: Vérifier rôle qualité, soumission distincte et état
  SVC->>DB: Écrire événement d'approbation + verrouiller + audit
  DB-->>WEB: État APPROVED immuable
```

### Cycle APQP — incrément 4

```mermaid
sequenceDiagram
  actor CP as Chef de projet
  participant WEB as Web APQP
  participant SVC as Service APQP
  participant DB as Base + audit
  CP->>WEB: Créer projet depuis modèle démo versionné
  WEB->>SVC: Vérifier site, rôle, équipe et modèle du tenant
  SVC->>DB: Copier 5 phases et livrables + équipe + audit
  DB-->>WEB: Projet créé, phase 1 active
  CP->>WEB: Affecter responsable/échéance et mettre à jour le planning
  WEB->>SVC: Vérifier appartenance projet et droits APQP
  SVC->>DB: Mise à jour phase/livrable + audit transactionnel
  CP->>WEB: Enregistrer décision de jalon
  WEB->>SVC: Vérifier checklist instantanée, phase terminée et intention
  SVC->>DB: Revue append-only + snapshot checklist + audit
  DB-->>WEB: STOP bloque la phase suivante; GO/condition permet son démarrage
  WEB-->>CP: Caractéristiques projet affichées par leur ID canonique
```

### Risques et fichiers produit — incrément 5

```mermaid
sequenceDiagram
  actor CP as Chef de projet
  actor IQ as Ingénieur qualité
  participant WEB as Web APQP
  participant RISK as Service risques
  participant FILE as Service fichiers
  participant STORE as Stockage privé
  participant DB as Base + audit
  CP->>RISK: Créer un risque (probabilité, gravité, responsable, échéance)
  RISK->>DB: Vérifier profil du tenant, échelle, membre d'équipe
  RISK->>DB: Score = probabilité × gravité + audit transactionnel
  IQ->>WEB: Consulter matrice et métriques programme
  WEB->>RISK: Calcul déterministe à une date de référence
  CP->>FILE: Importer un plan ou une nomenclature pour une révision
  FILE->>FILE: Valider extension, type MIME, taille et signature binaire
  FILE->>STORE: Écrire une clé opaque (aucun écrasement)
  FILE->>DB: Créer une version immuable + audit
  IQ->>FILE: Télécharger via URL signée courte durée
  FILE->>DB: Revalider session, permission et appartenance projet
  FILE-->>IQ: Flux privé (no-store)
  CP->>FILE: Importer une nomenclature CSV
  FILE->>DB: Insérer les articles en une transaction ; doublon = conflit
```

```mermaid
stateDiagram-v2
  [*] --> OPEN
  OPEN --> MITIGATING: plan de traitement
  MITIGATING --> ACCEPTED: acceptation documentée
  MITIGATING --> CLOSED: clôture documentée
  OPEN --> CLOSED: clôture documentée
  ACCEPTED --> CLOSED: clôture documentée
  CLOSED --> [*]
  note right of OPEN
    Le score est probabilité × gravité.
    Le libellé de bande vient du profil du tenant ;
    aucun seuil n'est inventé sans configuration.
  end note
```

```mermaid
stateDiagram-v2
  [*] --> STORED
  STORED --> STORED: nouvel import = nouvelle version
  STORED --> [*]
  note right of STORED
    Ligne et objet de stockage immuables :
    aucun UPDATE ni DELETE métier.
  end note
```

## 9. Séquence — synchronisation mobile idempotente

```mermaid
sequenceDiagram
  actor OP as Opérateur
  participant APP as Mobile
  participant DBL as SQLite / outbox
  participant API as API sync
  participant DB as PostgreSQL
  OP->>APP: Saisir mesure hors ligne
  APP->>DBL: Écrire mesure avec UUID client
  DBL-->>APP: Persistance locale confirmée
  Note over APP,DBL: Réseau indisponible: conserver pending
  APP->>API: Rejouer batch avec client_mutation_id
  API->>DB: Vérifier appartenance et droits actuels
  API->>DB: Chercher clé d'idempotence
  alt déjà reçu
    DB-->>API: Retourner résultat existant sans dupliquer
  else mutation nouvelle
    API->>DB: Valider plan/instrument et enregistrer
    DB-->>API: ID serveur + résultat
  end
  API-->>APP: Accusé ou conflit/rejet explicite
  APP->>DBL: Marquer synced ou conflict sans perdre la charge utile
```
