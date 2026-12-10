# TRD — proposition de conception technique QualiChain

**Statut :** décisions techniques D-01 à D-09 validées le 2026-12-07 ; le plan d'implémentation et le séquencement sont dans [`PLAN-IMPLEMENTATION.md`](PLAN-IMPLEMENTATION.md). Les questions métier et d'exploitation restent à confirmer dans [`DECISIONS-ET-QUESTIONS.md`](DECISIONS-ET-QUESTIONS.md). Le cahier des charges ne prescrit ni langage, ni fournisseur d'hébergement, ni intégration précise.

## 1. Objectifs techniques

- Construire un SaaS multi-tenant sûr et un client web/mobile cohérent.
- Garder une source canonique par donnée métier et propager des identifiants entre modules.
- Supporter les écritures mobiles hors ligne, la resynchronisation idempotente et l'audit.
- Rendre les règles qualité configurables et versionnées, sans coder des cotations client en dur.
- Livrer par incréments démontrables adaptés à un prototype universitaire.

## 2. Stack de départ proposée

| Couche | Choix proposé | Motif / réserve |
|---|---|---|
| Langage | TypeScript strict | Mutualisation de types et schémas de validation |
| Web | Next.js (React) | Application métier et API/BFF |
| Mobile | Expo + React Native | Android/iOS depuis un code partagé, QR, notifications et stockage local |
| Base de données | PostgreSQL managé (Supabase comme option) | Relations métier, transactions, audit et filtres tenant |
| Accès/auth | Auth managée + contrôle serveur; RLS si Supabase | L'authentification ne remplace pas les autorisations par entreprise/site/projet |
| Stockage | Stockage objet privé compatible S3 (Supabase Storage si retenu) | Pièces jointes, photos, preuves et documents exportés |
| Données locales mobile | SQLite (Expo SQLite) + outbox de synchronisation | Écriture durable hors réseau |
| Validation | Schémas partagés (ex. Zod) | Validation cohérente API/web/mobile |
| Graphiques | Bibliothèque React Native/web choisie après prototype | Contrôler lisibilité cartes SPC/limites et performance mobile |
| Notifications | Push mobile + e-mail via fournisseur à choisir | Définir retries, consentement et journal d'envoi |

Architecture recommandée : **monolithe modulaire**, pas microservices en V1. Une API métier centralise les autorisations, calculs, cohérence, versions et audit. Les clients ne doivent pas recalculer seuls les résultats de référence.

## 3. Organisation du dépôt proposée

```text
qualichain/
  apps/
    web/                 # Next.js
    mobile/              # Expo / React Native
  packages/
    domain/              # types et concepts métier sans accès I/O
    validation/          # schémas communs et erreurs normalisées
    ui/                  # composants partageables si réaliste
  supabase/              # migrations SQL, politiques RLS, fonctions si retenu
  docs/                  # exigences, architecture et décisions
  .claude/               # skills/règles de l'agent si utilisées
```

Ne pas forcer le monorepo ou la mutualisation UI si la complexité dépasse le bénéfice du prototype. Les règles métier et contrats API sont les meilleurs candidats au partage.

## 4. Architecture logique

```mermaid
flowchart LR
  U[Utilisateurs bureau] --> WEB[Application Web]
  O[Opérateur / responsable] --> MOB[Application mobile Expo]
  MOB --> LOCAL[(SQLite local + outbox)]
  WEB --> API[API métier / monolithe modulaire]
  MOB --> API
  API --> AUTH[Service d'authentification]
  API --> DB[(PostgreSQL)]
  API --> OBJ[Stockage objet privé]
  API --> JOB[Outbox / tâches asynchrones]
  JOB --> PUSH[Push / e-mail]
  API --> AUDIT[Événements d'audit]
  DB --> AUDIT
```

## 5. Modules backend et frontières

- **Identity & tenancy** : entreprises, sites, adhésions, rôles, portée des permissions.
- **Projects/APQP** : projets, phases, jalons, livrables, revues.
- **Product/process** : produits, révisions, opérations, étapes, éléments 4M, caractéristiques spéciales.
- **FMEA** : fonctions, modes, effets, causes, contrôles, cotations configurées, Action Priority, actions.
- **Control plan** : lignes/versions et liens de source vers PFMEA et MSA.
- **MSA/assets** : instruments, calibration, études, décisions d'aptitude.
- **SPC/measurements** : séries, mesures brutes immuables, calculs de cartes/capabilité, alarmes et réactions.
- **PPAP/FAI** : checklist versionnée, pièces/preuves, PSW et partage contrôlé.
- **Documents/workflow/audit** : versions immuables, approbations, historique des événements.
- **Notification** : boîte d'envoi persistée, retries et états de livraison.

Un module ne doit pas écrire directement dans les tables privées d'un autre; exposer un service métier ou un événement transactionnel.

## 6. Multi-tenant et sécurité d'accès

- Toutes les données client portent un `tenant_id` obligatoire (ou héritent d'une relation vérifiée en base).
- Toute requête serveur déduit le tenant à partir de l'identité et de l'adhésion vérifiées; ne jamais faire confiance à un `tenant_id` fourni librement par le navigateur/mobile.
- Contrôle hiérarchique : tenant → site → projet → action/ressource. Refuser par défaut.
- Si PostgreSQL/Supabase RLS est activé, politiques pour `SELECT/INSERT/UPDATE/DELETE`, tests de séparation entre deux tenants et protection contre valeur `NULL`/ID deviné.
- Clés privilégiées uniquement côté serveur; secrets jamais embarqués dans l'app mobile ni commits.
- Auditer authentifications sensibles, changement de rôle, lecture/partage/export sensible, approbation, dérogation, synchronisation conflit et modification de configuration.
- Fichiers privés servis par URL signée courte durée; valider type/taille, nom neutralisé, analyse antivirus si disponible.

## 7. Modèle de versionnement et workflow

Un document métier possède une identité durable et des révisions. Proposition d'états : `DRAFT → IN_REVIEW → APPROVED`, retour possible `IN_REVIEW → DRAFT` avec commentaire, `DRAFT → SUPERSEDED` lors d'une nouvelle révision. Une révision approuvée n'est pas éditable. Un retrait/annulation est un événement audité, pas une suppression physique.

Les actions de workflow s'enregistrent transactionnellement avec : version ciblée, acteur, rôle, horodatage UTC, décision, commentaire/motif et empreinte du document rendu si nécessaire. Clarifier la politique de quorum et la signature attendue.

## 8. Mode hors ligne et synchronisation

### Écriture locale

- Télécharger un paquet de travail borné (projet/site/poste, version du plan, caractéristiques et règles publiées) avec révision/`ETag` et date de validité.
- Toute mesure/action locale reçoit un UUID client, `device_id`, horodatage local et UTC si connu, `plan_revision_id`, `user_id` et clé d'idempotence.
- Enregistrer localement dans SQLite avant de confirmer à l'opérateur; maintenir statut `pending`, `synced`, `conflict` ou `rejected`.
- Stocker photo/voix en file locale avec métadonnées et tentative d'upload séparée.

### Synchronisation serveur

1. Authentifier l'utilisateur et vérifier ses droits encore valides.
2. Recevoir un lot avec `client_mutation_id` stable; une contrainte unique rend les retries idempotents.
3. Vérifier tenant, projet, ressource, version du plan, moyen et règles MSA/calibration.
4. Accepter la mesure brute sans la réécrire; retourner l'identifiant serveur et la décision de validation.
5. En cas de donnée obsolète ou d'accès révoqué, conserver l'enregistrement local, le marquer en conflit/rejet avec explication et demander une résolution autorisée; ne jamais l'abandonner silencieusement.
6. Créer alertes et notification via outbox transactionnelle; les tentatives d'envoi n'annulent pas l'enregistrement SPC.

Le délai d'alerte <15 minutes est mesurable lorsque le terminal est connecté. Hors réseau, afficher « en attente de synchronisation »; la réception distante ne peut être garantie avant reconnexion.

## 9. Mesures, SPC et MSA

- Conserver les mesures brutes immuables, unités, source, précision, événement, instrument, date et contexte de production.
- Versionner les règles de carte, limites et paramètres appliqués; conserver la version utilisée lors du calcul pour permettre audit/recalcul contrôlé.
- Les cartes et indices sont implémentés uniquement selon références métier validées et jeux d'essais de référence fournis/licenciés.
- Bloquer une nouvelle saisie si le moyen est hors validité, résolution non acceptable ou MSA invalide selon politique configurée; autoriser une dérogation seulement avec permission, motif et audit, après décision métier.
- Distinguer carte de contrôle (stabilité du procédé) et indices de capabilité (comparaison à tolérances); ne pas présenter Cpk comme verdict de conformité sans contexte.

## 10. API et contrats

- API versionnée et documentée (OpenAPI si API HTTP REST choisie).
- Validation à la frontière; erreurs métier typées et explicites; dates en UTC ISO-8601, unités explicites.
- Endpoints conceptuels : `/projects`, `/characteristics`, `/fmeas`, `/control-plans`, `/instruments`, `/measurements:sync`, `/alerts`, `/ppap-submissions`, `/documents/{id}/workflow`.
- Les endpoints de sync acceptent idempotency key et pagination par curseur; support des versions/ETag pour éviter écrasement.
- Toutes les mutations sensibles incluent un motif lorsque requis et un identifiant de corrélation.

## 11. Exigences non fonctionnelles initiales

Les valeurs exactes de charge, disponibilité, rétention et reprise sont **à confirmer**; ne pas prétendre à un SLA sans validation.

- Sécurité : isolation multi-tenant, MFA recommandé pour administrateurs/approbateurs, chiffrement transport et stockage, gestion des secrets, sauvegardes testables.
- Traçabilité : événements append-only et exportables, heures UTC, version de schéma et acteur.
- Performance : tableaux de bord paginés/agrégés; mesures en lots; établir une base de référence par tests ciblés.
- Mobile : interface grands boutons, contraste, taille de cible tactile adaptée, reprise après fermeture/crash, SQLite durable.
- Accessibilité/usabilité : labels, navigation clavier web, erreurs compréhensibles et français/anglais.
- Observabilité : logs sans secrets/données personnelles inutiles, métriques API/sync/notifications, corrélation requête.
- Sauvegarde/restauration et conservation : politique, localisation et délais à décider selon données client et obligations applicables.

## 12. Environnements et déploiement

Séparer développement, démonstration/préproduction et production si mise en ligne. Migrations SQL versionnées et relues; données fictives en développement; tests automatisés et contrôles de permissions dans CI; déploiement avec rollback documenté. Hébergeur, région, domaine, pipeline CI/CD et comptes mobiles restent à choisir.

## 13. Stratégie de vérification technique

- Tests unitaires des règles et calculateurs à partir d'exemples validés par expert qualité.
- Tests d'intégration pour workflows, versionnement, transaction/outbox et synchronisation idempotente.
- Tests de sécurité d'accès inter-tenant et droits rôle/site/projet.
- Tests de bout en bout des parcours critiques web et mobile.
- Scénarios mobile : coupure réseau, fermeture forcée, retry, doublon, session expirée, plan mis à jour, permission révoquée, conflit et fichier média.
- Inspection manuelle de lisibilité sur téléphone/tablette durcis et d'usage avec grands boutons.

## 14. Décisions et questions restantes

Les décisions D-01 à D-09 sont validées : monolithe modulaire, stack Next.js/Expo/TypeScript, PostgreSQL, SQLite et outbox, autorité serveur, immuabilité, versionnement des calculs, authentification e-mail/mot de passe et périmètre complet M/S/V2. Voir `DECISIONS-ET-QUESTIONS.md` et `PLAN-IMPLEMENTATION.md`.

Les questions encore ouvertes concernent l'hébergement, l'identité des clients externes, la politique de signature, les référentiels réglementaires, les instruments connectés et les volumes. Ne pas lancer une migration technique irréversible sans arbitrage sur ces points.
