# Chantier 01 · Authentification et gouvernance

## Finalisation locale du 13 décembre 2026

Le travail est réalisé sur `feature/auth-governance`. Le périmètre comprend la gouvernance de la plateforme, les affectations projet, les invitations et les parcours de l’entreprise. La recette utilise une base PGlite isolée sur le port 3122 et la boîte privée `.data/chantier-01-final-mail`.

### Audit de départ de cette passe

La demande d’organisation, la vérification de l’adresse, l’activation manuelle et les trois transports étaient en place. L’activation était disponible seulement après vérification. La plateforme regroupait les organisations et le journal sur un seul écran. Le refus, le réexamen et la restauration étaient absents. Les rôles personnalisés donnaient uniquement accès à la lecture ou à la gestion APQP. Les invitations utilisaient un périmètre implicite quand aucun site n’était sélectionné. Le tableau de bord montrait encore des éléments de suivi du développement dans les espaces ordinaires.

L’extension réutilise les sessions, les appartenances, les rôles, les audit events et les services métier existants. L’identifiant de projet provient de la ressource contrôlée, par exemple de la révision de plan ou de la caractéristique canonique. Ce calcul borne les droits de l’utilisateur au projet de la donnée. La décision plateforme utilise le statut métier, la vérification d’adresse et le rôle plateforme comme contrôles distincts.

### Administration de la plateforme

| Route | Fonction |
| --- | --- |
| `/platform` | Compteurs par état, distinction vérification et approbation, inscriptions par mois et décisions récentes |
| `/platform/requests` | Demandes et filtres nom, statut et vérification |
| `/platform/organizations` | Répertoire trié et paginé |
| `/platform/organizations/[id]` | Demandeur, adresse vérifiée, coordonnées, décisions motivées et historique |
| `/platform/administrators` | Comptes, état, désactivation et révocation des sessions et jetons |
| `/platform/audit` | Décisions, provisionnements, récupérations et actions sur les administrateurs |
| `/platform/settings` | Fournisseur configuré et durée des invitations |

Les fiches et actions demandent une session d’administrateur de plateforme. Les mutations revérifient le compte en base. Une désactivation verrouille la liste des comptes plateforme dans une transaction, exige un opérateur actif et vérifié et protège le compte de l’opérateur. Le provisionnement et la récupération utilisent les commandes de maintenance existantes. Les sessions plateforme sont exclues du contexte de travail entreprise et du point d’entrée de synchronisation mobile.

| Départ | Décision | Résultat et règle |
| --- | --- | --- |
| En attente | Renvoyer le lien | Adresse toujours en attente, rotation du jeton, trois émissions maximum par quart d’heure |
| En attente | Activer | Adresse vérifiée et demandeur actif requis. Appartenance administrateur et accès à l’onboarding |
| En attente | Refuser | Motif obligatoire, état refusé, confirmation d’adresse conservée |
| Refusée | Réexaminer | Retour en attente. Vérification et approbation initiales restent applicables |
| Active | Suspendre | Accès entreprise fermé immédiatement lors de la prochaine requête |
| Suspendue | Réactiver | État actif. Nouvelle connexion requise pour accéder au périmètre |
| En attente, refusée ou suspendue | Archiver | Données conservées et accès fermé |
| Archivée | Restaurer | Retour à l’état précédent parmi attente, refus et suspension. Sans trace exploitable, retour en attente |

Les décisions sont enregistrées dans la même transaction que le changement d’état. La messagerie s’exécute ensuite et indique un éventuel échec de remise au fournisseur. La restauration conserve les appartenances, leurs statuts et leurs révocations. L’approbation d’une demande passe toujours par le contrôle de l’adresse vérifiée. Une organisation archivée peut entrer en conflit avec une demande plus récente de même identité. La contrainte d’unicité garde l’archive fermée dans ce cas.

### Relations et droits effectifs

Un compte a des appartenances distinctes par organisation et par site. L’intitulé professionnel sert à décrire la personne. Les appartenances conservent le rôle système et leur état. Un rôle personnalisé d’organisation a un identifiant stable, un état et un catalogue de permissions administratives. Une affectation projet relie une appartenance compatible avec le site du projet à un ou plusieurs rôles de la même organisation.

| Périmètre | Permissions personnalisables | Points de contrôle |
| --- | --- | --- |
| Organisation | `user:read`, `audit:read` | Appartenance globale active, rôle organisationnel actif |
| APQP | `apqp:read`, `apqp:manage` | Projets, planning, livrables, risques, fichiers et métriques |
| AMDEC | `fmea:read`, `fmea:manage` | Documents, brouillons, actions et soumission. Revue soumise aux règles métier historiques |
| Plan de surveillance | `control_plan:read`, `control_plan:manage` | Projet de la révision et droits AMDEC sur la source. Publication soumise aux règles métier existantes |
| MSA | `msa:read`, `msa:manage` | Caractéristique du projet et instrument du site. Étude créée dans le projet |
| SPC | `quality:read`, `quality:write` | Projet de la caractéristique pour les mesures, cartes, annotations, réactions et études de capabilité |
| PPAP | `ppap:read`, `ppap:manage` | Projet du dossier pour consultation, création et assemblage. Signature PSW réservée aux rôles système autorisés |
| Mobile | `mobile:use` | Lecture de paquet du projet. Synchronisation associée à un paquet contrôlée au niveau du projet puis de chaque caractéristique |

Le catalogue personnalisable est dans `packages/domain/src/permission-catalog.ts`. Le catalogue complet et la matrice des rôles système restent dans `packages/domain/src/permissions.ts`. Les dépendances de lecture sont vérifiées au moment de l’enregistrement. La gestion des sites, du parc MSA, des dérogations, des modèles, du référentiel et des approbations continue d’utiliser les droits système applicables. La délégation des rôles personnalisés exige l’administrateur global d’organisation.

`project-role-access.ts` recalcule les droits à partir des rôles, des affectations et des appartenances actives. Le projet, son site et l’organisation doivent être compatibles. Les permissions d’un projet sont cumulées dans ce projet. Une appartenance historique conserve son fonctionnement jusqu’à sa conversion explicite en affectation par rôle. Une telle affectation utilise les droits de ses rôles valides et la suppression d’un rôle laisse son ancien accès désactivé. Les administrateurs d’organisation conservent leurs pouvoirs transversaux. Les comptes historiques avec des rôles système restent soumis à leurs contrôles propres.

Le périmètre d’invitation est explicite. `all` autorise la portée globale, `selected` exige un ou plusieurs sites actifs et `none` conserve l’appartenance sans accès industriel. Les anciennes invitations gardent leur interprétation historique et les appartenances existantes gardent leur portée. Un rôle de projet suggéré est mémorisé et présélectionné lors d’une affectation. L’administrateur doit confirmer l’affectation dans l’équipe projet pour créer des droits. Un rôle organisationnel global peut être attribué et retiré depuis la fiche de l’utilisateur. Les liens de vérification et d’invitation utilisent une empreinte stockée, une durée de vie et une consommation unique.

### Installation et migrations

`0024_governance_lifecycle.sql` étend les statuts et reprend l’état précédent des archives à partir de l’audit. `0025_scoped_governance_roles.sql` ajoute le périmètre des rôles, la distinction entre équipes historiques et affectations personnalisées, et les paramètres d’affiliation. Les colonnes et valeurs par défaut permettent de conserver les données déjà enregistrées.

Pour appliquer ces migrations sur une base persistante, arrêter l’instance qui utilise le répertoire PGlite et conserver une copie complète de ce répertoire pendant qu’il est fermé. Exécuter ensuite la commande contre le chemin choisi. Le premier démarrage du service applique également les migrations en attente.

```powershell
$env:PGLITE_DATA_DIR = '.data/pglite-plateforme-test'
pnpm.cmd db:migrate
.scriptsdev-local.ps1 -DataDir '.data/pglite-plateforme-test' -Port 3001 -PublicUrl 'http://localhost:3001' -MailProvider local -LocalMailDir '.data/mail-plateforme-test'
```

En SMTP, utiliser une adresse d’expédition autorisée. Pour Gmail, utiliser un mot de passe d’application et saisir le secret dans la console à l’invite du script. Le script ne prend pas de mot de passe en argument et restaure les variables du processus à la fermeture.

```powershell
$expediteur = Read-Host 'Adresse Gmail expéditrice'
.scriptsdev-local.ps1 -DataDir '.data/pglite-plateforme-test' -Port 3001 -PublicUrl 'http://localhost:3001' -MailProvider smtp -SmtpHost 'smtp.gmail.com' -SmtpPort 587 -SmtpTls starttls -SmtpUser $expediteur -FromAddress $expediteur
```

Se connecter comme administrateur plateforme sur `/login`, puis utiliser `/platform/requests`. Pour la recette réelle, inscrire une entreprise depuis une fenêtre privée, confirmer depuis le PC qui héberge localhost, vérifier le changement dans les demandes, activer avec un motif, puis terminer l’onboarding et envoyer une invitation à une adresse accessible. Une transmission acceptée par le fournisseur se confirme séparément dans la boîte du destinataire. La procédure détaillée de récupération figure plus bas.

### Vérification fonctionnelle sur une base de recette

| Scénario | Vérification manuelle |
| --- | --- |
| A. Inscription | Soumettre une nouvelle demande. Lister les demandes non vérifiées, vérifier l’adresse depuis la boîte locale, activer dans la fiche puis reprendre l’assistant jusqu’au tableau de bord |
| B. Cycle de vie | Refuser et réexaminer une demande de test. Suspendre une organisation active, contrôler la session ouverte dans une autre fenêtre, archiver, restaurer et réactiver. Se reconnecter pour vérifier les sites et les droits préservés |
| C. Configuration | Créer deux sites et des rôles personnalisés de différentes fonctions. Dupliquer un rôle, modifier les permissions de la copie et contrôler le détail d’impact avant de désactiver un rôle affecté |
| D. Invitations | Sélectionner le type d’appartenance, le rôle organisationnel et un rôle projet suggéré. Vérifier l’aperçu, accepter, puis vérifier la fiche de l’utilisateur et l’absence d’accès projet avant affectation. Utiliser les actions de renvoi et d’annulation pour contrôler les liens remplacés |
| E. Projets | Depuis l’équipe de A, attribuer la gestion AMDEC, PDS et MSA. À la même personne, attribuer la lecture de B. Laisser C sans affectation. Vérifier les écrans, les listes et le tableau de bord, puis retirer l’affectation et actualiser la session |
| F. Isolation | Sur deux entreprises fictives, utiliser un nom de rôle identique et vérifier que chaque catalogage, recherche, fichier et projet reste lié à sa propre entreprise |
| G. Administration | Dans des sessions distinctes, vérifier le refus du menu plateforme pour un collaborateur et la désactivation d’un autre opérateur de test. Le compte connecté ne peut pas se désactiver |
| H. Régressions | Rejouer Vitest, les vérifications TypeScript et Biome et la compilation production. Utiliser la boîte locale pour la recette sans expéditeur SMTP réel |

Pour reproduire les tests de service dans le dépôt, exécuter la suite comme suit. Les tests de gouvernance instancient leur propre base en mémoire.

```powershell
pnpm.cmd exec vitest run --pool=threads --maxWorkers=2 --hookTimeout=120000 --testTimeout=60000
pnpm.cmd typecheck
pnpm.cmd exec biome lint .
pnpm.cmd build
```

### Décisions et limites avant le chantier 02

- Les rôles personnalisés de lecture et de gestion suivent les capacités raccordées au serveur. Les délégations fines pour l’administration, les approbations, les exports et la signature restent à définir. Les conditions métier des six Core Tools restent appliquées.
- La saisie MSA par projet exige une caractéristique canonique et un instrument du site. Le parc, les étalonnages et les dérogations restent administrés au niveau du site ou de l’organisation.
- Les programmes réels peuvent utiliser les catalogues génériques disponibles comme modèles. Le parcours d’onboarding ne crée ni projets, ni mesures, ni documents industriels fictifs.
- Le journal plateforme présente les événements administratifs. Le journal entreprise est paginé et filtre les événements par appartenance et, le cas échéant, par site. Les traces historiques sans repère de site vérifiable sont visibles au niveau organisation.
- La recette Gmail valide un vrai fournisseur et une vraie boîte de réception. Les tests de transport et la recette locale couvrent seulement l’intégration applicative et la génération des messages.
- Les écrans de dossier et d’export propres à chaque Core Tool conservent des contrôles métier dédiés. Le suivi d’une file commune de documents à valider et la personnalisation de toutes les permissions système restent ouverts.

Les fichiers centraux de cette passe sont `account-governance.ts` pour le cycle de vie, `organization-governance.ts` pour les affectations, `project-role-access.ts` et `apqp-services.ts` pour la résolution, les répertoires `platform`, `onboarding`, `roles`, `users` et `organization` pour l’interface et `scripts/dev-local.ps1` pour le démarrage. Les assertions de ressources sont intégrées dans les services AMDEC, plan de surveillance, MSA, SPC, PPAP et mobile. La recette s’appuie sur Edge piloté par DevTools et sur les outils de capture locale. La compétence Computer Use a été consultée pour préparer la recette Windows.

### Résultats de cette passe

- **Vitest** a exécuté 155 tests dans 33 suites. Les scénarios couvrent notamment l’activation conditionnée par la vérification, le refus et la restauration, la révocation des sessions, les droits A/B/C, les refus hors organisation et le rôle suggéré sans affectation implicite.
- **TypeScript** a réussi sur les sept espaces de travail. Le build de production Next.js a réussi, avec les routes de plateforme, la fiche utilisateur et les études MSA par projet.
- **Biome** a validé les règles de lint du dépôt et le contrôle des fichiers repris. La commande globale `biome check .` signale des écarts de format du checkout Windows, dont des fichiers CRLF hors du périmètre de cette passe.
- **Sécurité des secrets** vérifiée avec `git check-ignore` pour `.env`, `.env.local`, le fichier local web et les artefacts de recette dans `.data`. Les deux migrations ont été testées sur la base de recette et dans les tests PGlite.
- **Edge** a ouvert la plateforme, le registre des demandes, la fiche organisation, les administrateurs, l’audit et les paramètres sur l’instance de recette. L’inscription, la vérification et l’activation jusqu’au passage à l’onboarding ont utilisé la boîte locale. Captures à 1440 × 900 et à 390 × 844 dans `.data/chantier-01-final-browser`.
- **Recette du collaborateur** dans Edge. Invitation avec aperçu du rôle suggéré, acceptation, état initial sans projet, affectation depuis l’équipe, affichage de l’édition AMDEC dans A, lecture dans B, refus depuis l’URL de C et tableau de bord borné à A et B. Le parcours de mot de passe a accepté le nouveau mot de passe et rejeté une seconde utilisation du lien. La capture `project-access-denied.png` montre le refus dans C.
- **Corrections issues de la recette**. Le sélecteur de pays utilise à présent un rendu initial stable entre le serveur et le navigateur. L’éditeur réinitialise la sélection de permissions après la création réussie d’un rôle. La deuxième passe a contrôlé la sélection à zéro et la création d’un rôle de lecture sans reprendre les droits d’écriture du précédent.

Le socle de gouvernance peut servir au chantier 02. La validation du chantier 01 reste ouverte pour une livraison SMTP réelle et pour les délégations fines qui demeurent réservées aux rôles système.

### Correction ciblée de la gestion d’équipe APQP

Le [parcours 02-A de désignation du chef de projet](CHANTIER-02-A-DIAGNOSTIC.md#recette-utilisateur) complète cette procédure. L’administrateur peut désigner le responsable affiché au moment d’attribuer le rôle de gestion d’équipe.

Le catalogue propose `project:team_manage` sous le libellé **Gérer l’équipe du projet**. Ce droit exige la consultation du projet. Son attribution nécessite une modification explicite du rôle personnalisé, puis une affectation sur le projet. Les rôles système et les rôles personnalisés déjà enregistrés conservent leurs permissions initiales.

Le titulaire peut attribuer sur ce projet les rôles actifs dont il détient toutes les permissions. Le droit de gérer l’équipe est réservé à l’attribution par un administrateur d’organisation. Le délégué ne peut modifier ses propres affectations, intervenir sur une appartenance administratrice ou convertir une ancienne affectation héritée d’un rôle système. Le serveur vérifie l’appartenance, l’état du compte, le site, le projet et l’organisation. Il contrôle aussi le rôle retiré et le rôle ajouté lors d’un remplacement transactionnel.

L’équipe affiche le poste, l’appartenance et les rôles projet nommés. Le retrait révoque les droits du membre sur le projet et conserve une trace technique de l’affectation ainsi que les données et responsabilités historiques. Les nouvelles affectations héritées d’un rôle système sur un projet existant restent réservées à l’administrateur d’organisation.

Le catalogue affiche les prérequis en langue claire. La sélection d’une permission ajoute ses prérequis et le retrait d’un prérequis enlève les permissions dépendantes. Le serveur refuse une sélection incohérente. Le menu combine les permissions d’organisation avec les affectations projet actives pour les modules métier. Les pages administratives restent conditionnées par les droits organisationnels.

## Première livraison du chantier

### Diagnostic initial

La branche locale partait d’un arbre Git propre. Next.js et PGlite fournissaient déjà des sessions opaques, le stockage d’empreintes de session, l’authentification e-mail et mot de passe, l’isolation tenant, les appartenances multi-organisations, les rôles système et l’audit. Les services et les exports métier vérifiaient leur périmètre côté serveur.

L’accueil redirigeait les visiteurs vers une connexion qui mélangeait présentation et authentification. Le serveur injectait les comptes de démonstration et leur mot de passe dans le composant client. L’inscription créait immédiatement une organisation active. Les utilisateurs étaient créés avec un mot de passe initial choisi par un administrateur et l’équipe APQP héritait uniquement des rôles des appartenances.

## Architecture et plan mis en œuvre

1. Séparer l’accueil, la connexion et les étapes du compte. Conserver le logo officiel et utiliser des fonds CSS ainsi qu’un SVG décoratif léger. L’accueil et la connexion s’adaptent à la hauteur disponible, et la préférence de réduction du mouvement arrête l’animation.
2. Ajouter une migration additive. Réutiliser les sessions, les appartenances, le contrôle d’accès, les catalogues existants et l’audit.
3. Relier la demande d’organisation, la validation administrative, l’onboarding, les invitations et la récupération du compte. Mettre la messagerie derrière un service central.
4. Protéger les mutations de gouvernance. Accorder les nouvelles permissions APQP dans le périmètre de leur projet et conserver les droits déjà attribués aux équipes existantes.
5. Vérifier les parcours sur une base isolée.

### Frontend et routes

| Route | Fonction |
| --- | --- |
| `/`, `/login`, `/register` | Accueil, connexion et demande d’espace entreprise |
| `/verify-email`, `/activate` | Vérification d’adresse et activation d’une invitation |
| `/forgot-password`, `/reset-password` | Demande et réinitialisation d’un mot de passe |
| `/workspace`, `/onboarding` | Accès après connexion, attente administrative et assistant à sept étapes |
| `/platform` | Décisions administratives de la plateforme et journal filtré |
| `/organization`, `/sites`, `/users`, `/roles` | Identité, paramètres, sites, invitations, appartenances et affectations |
| `/settings`, `/audit` | Profil, préférences, mot de passe, changement d’e-mail vérifié et audit |

La navigation sépare l’espace de travail et la gouvernance. Le sélecteur d’organisation vérifie l’appartenance et réactualise ses permissions. Le sélecteur de site propose les périmètres portés par les appartenances actives. Le logo client et les initiales sont affichés à côté de l’identité QualiChain. L’import de PNG, JPEG ou WebP est borné et réencodé en PNG. L’aperçu local précède l’enregistrement. Les images réencodées sont servies dans le contexte autorisé, notamment à la personne disposant d’un lien d’invitation valide.

### Backend et migration

`0023_governance.sql` ajoute les statuts, la progression persistante et les paramètres d’organisation, les métadonnées de site et de profil, les invitations, les empreintes de jeton, les compteurs de fréquence et les rôles affectables. Les clés étrangères composites lient les sites et les rôles à leur tenant. Les organisations déjà présentes sont considérées comme actives et configurées. Les comptes existants conservent leurs accès. Les comptes du domaine fictif du seed sont marqués comme démo.

Une organisation nouvellement créée est en attente jusqu’à la vérification de l’adresse et la décision motivée du super administrateur. L’adresse vérifiée confirme le contrôle de la boîte. La validation de la représentation de l’entreprise relève de la revue administrative. La plateforme n’ajoute aucun accès aux dossiers qualité. La suspension retire le périmètre dans les sessions existantes. Après réactivation, une nouvelle connexion est nécessaire pour ce périmètre. Les autres organisations restent accessibles.

Les invitations utilisent un jeton aléatoire et une empreinte HMAC. La consommation et l’attribution sont transactionnelles. Le renvoi ou l’annulation rend les anciens liens inutilisables. Un compte existant doit prouver son identité avant le rattachement. Une réinitialisation invalide les sessions et les autres liens de récupération. Les liens placent les jetons dans le fragment de l’URL. Le navigateur les transmet dans une action POST, si bien que les requêtes GET standards ne contiennent pas le jeton. Les traces Next.js des arguments d’actions serveur sont désactivées. La boîte locale contient les messages de test tels qu’ils seraient remis au destinataire.

Le RBAC historique reste compatible. Les nouveaux collaborateurs ont des droits de base sur leur organisation et leurs sites. Les rôles personnalisés cumulent leurs droits APQP à l’intérieur d’un même projet. La lecture et la gestion des phases et livrables sont contrôlées indépendamment. L’administration du catalogue et la délégation des rôles personnalisés sont réservées à l’administrateur d’organisation. Les sites incompatibles, les appartenances suspendues et les rôles désactivés sont exclus de la résolution des nouvelles permissions. Les validations qualité spécifiques et les approbations continuent de suivre leurs règles propres.

## Démarrage local et messagerie

Copier `.env.example` vers `.env` si le fichier n’existe pas, puis configurer `AUTH_SECRET` et l’adresse utilisée par Next.js. Pour une recette distincte, fournir une valeur différente de celle de la base de travail dans `PGLITE_DATA_DIR`.

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Pour créer les comptes fictifs du seed, renseigner `DEMO_PASSWORD` dans le fichier `.env` local ignoré par Git. Le mot de passe doit contenir au moins 8 caractères et tenir dans 72 octets UTF-8. Les comptes déjà créés conservent leurs identifiants. Leur authentification et leurs sessions sont refusées sous `NODE_ENV=production`. Utiliser `pnpm dev` pour la démonstration locale.

Pour créer un super administrateur, fournir temporairement `PLATFORM_ADMIN_EMAIL` et `PLATFORM_ADMIN_PASSWORD` au processus qui exécute `pnpm db:platform-admin`. Utiliser une adresse dédiée, jamais inscrite, et un mot de passe de 16 à 72 octets UTF-8. La commande crée un compte plateforme sans appartenance et journalise son provisionnement. Retirer ensuite les variables de l’environnement. L’inscription publique ne dispose d’aucun chemin de provisionnement plateforme.

### Récupérer un compte plateforme existant sous Windows

Le parcours `/forgot-password` fonctionne pour un compte plateforme actif et vérifié si son adresse ou la boîte locale est accessible. Pour une récupération directe, arrêter d’abord le serveur qui utilise la base PGlite, puis exécuter la commande de maintenance depuis la racine du dépôt. Choisir le répertoire de la base existante et repérer l’identifiant du compte dans la liste. La commande exige une base existante et n’applique aucune migration.

```powershell
$base = '.data/pglite' # Utiliser le PGLITE_DATA_DIR de l’instance à récupérer.
pnpm.cmd db:platform-recover list --data-dir $base

$id = Read-Host 'Identifiant du compte plateforme'
$adresse = Read-Host 'Nouvelle adresse e-mail (Entrée pour conserver l’adresse actuelle)'
$options = @('reset', $id, '--data-dir', $base)
if ($adresse) { $options += @('--email', $adresse) }
$secret = Read-Host 'Nouveau mot de passe (16 à 72 octets UTF-8)' -AsSecureString
try {
    $env:PLATFORM_ADMIN_RECOVERY_PASSWORD = ([pscredential]::new('recovery', $secret)).GetNetworkCredential().Password
    pnpm.cmd db:platform-recover @options
} finally {
    Remove-Item Env:PLATFORM_ADMIN_RECOVERY_PASSWORD -ErrorAction SilentlyContinue
    $secret.Dispose()
}
```

L’opération conserve l’identifiant et les droits du compte, refuse une adresse déjà attribuée et révoque les sessions et les jetons de ce seul compte. Elle journalise la récupération sans enregistrer le mot de passe ou son empreinte dans le journal. En cas de changement d’adresse, utiliser une boîte contrôlée par le titulaire du compte. Relancer le serveur avec la même base, puis se connecter par `/login`.

| Variable | Usage |
| --- | --- |
| `PGLITE_DATA_DIR` | Base locale ou base dédiée à la recette |
| `AUTH_SECRET` | Empreintes HMAC des sessions et jetons. Utiliser au moins 32 caractères aléatoires en production |
| `APP_PUBLIC_URL` | Origine de confiance des liens de compte, HTTPS en production |
| `MAIL_PROVIDER` | `local` en développement, `resend` ou `smtp` |
| `MAIL_LOCAL_DIR` | Répertoire privé de distribution locale, `.data/mail` par défaut sous `pnpm dev` |
| `MAIL_API_KEY` | Clé d’accès à l’API Resend |
| `MAIL_SMTP_HOST`, `MAIL_SMTP_PORT` | Serveur et port SMTP. Exemple Gmail `smtp.gmail.com` et `587` |
| `MAIL_SMTP_TLS` | `starttls` par défaut, obligatoire sur le port `587`. `implicit` établit TLS dès la connexion, par exemple sur le port `465` |
| `MAIL_SMTP_USER`, `MAIL_SMTP_PASSWORD` | Identifiant et secret SMTP côté serveur. Pour Gmail, utiliser l’adresse complète et le mot de passe d’application |
| `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | Adresse et nom de l’expéditeur pour Resend et SMTP |
| `INVITATION_TTL_HOURS` | Validité des invitations, 48 heures par défaut |
| `TRUST_PROXY_IP` | Limite réseau complémentaire quand le proxy de confiance réécrit l’en-tête d’origine |

En mode local, ouvrir les fichiers JSON de la boîte depuis le système de fichiers. Avec Resend, configurer le domaine et l’expéditeur autorisés. Pour SMTP, utiliser une adresse d’expédition autorisée par le compte SMTP. Les écrans distinguent le dépôt local, la transmission au fournisseur et l’échec. Les réponses publiques de récupération restent identiques pour les adresses connues et inconnues. Une invitation en échec peut être renvoyée au moyen d’un nouveau lien.

### Recette Gmail SMTP sur localhost:3001 avec PowerShell

1. Sur le compte Gmail expéditeur, activer la validation en deux étapes et créer un mot de passe d’application pour QualiChain. L’adresse destinataire peut appartenir à n’importe quel fournisseur. [Aide Google sur les mots de passe d’application](https://support.google.com/accounts/answer/185833?hl=fr)
2. Arrêter l’instance de développement avec `Ctrl+C`. Depuis la racine du dépôt, utiliser le terminal qui possède les réglages de la base de test actuelle. Garder les valeurs de `PGLITE_DATA_DIR` et `AUTH_SECRET` utilisées par cette instance.
3. Démarrer le serveur avec les variables suivantes. La saisie masquée évite d’inscrire le mot de passe dans l’historique. Le secret est fourni au processus serveur pendant son exécution et retiré de l’environnement de ce terminal à la fermeture. Les fichiers `.env` et `.env.local` sont ignorés par Git.

```powershell
$env:MAIL_PROVIDER = 'smtp'
$env:MAIL_SMTP_HOST = 'smtp.gmail.com'
$env:MAIL_SMTP_PORT = '587'
$env:MAIL_SMTP_TLS = 'starttls'
$env:MAIL_SMTP_USER = Read-Host 'Adresse Gmail expéditrice complète'
$env:MAIL_FROM_ADDRESS = $env:MAIL_SMTP_USER
$env:MAIL_FROM_NAME = 'QualiChain'
$env:APP_PUBLIC_URL = 'http://localhost:3001'

$smtpSecret = Read-Host 'Mot de passe d’application Google sans espaces' -AsSecureString
try {
    $env:MAIL_SMTP_PASSWORD = ([pscredential]::new('smtp', $smtpSecret)).GetNetworkCredential().Password
    pnpm.cmd --filter @qualichain/web dev --port 3001 --hostname localhost
} finally {
    Remove-Item Env:MAIL_SMTP_PASSWORD -ErrorAction SilentlyContinue
    $smtpSecret.Dispose()
}
```

4. Ouvrir `http://localhost:3001/register` dans une fenêtre privée et soumettre une organisation de recette avec une adresse destinataire accessible. Ouvrir le lien complet du message, y compris son fragment `#token=…`, sur le PC où tourne QualiChain. Confirmer avec le mot de passe choisi lors de l’inscription.
5. Dans la session du super administrateur, ouvrir `http://localhost:3001/platform/requests`, ouvrir la fiche et choisir **Activer** pour la demande vérifiée et saisir un motif. Vérifier que le demandeur reçoit le message d’activation et accède à l’onboarding. Une fois l’organisation configurée, utiliser `/users` pour vérifier l’envoi d’une invitation à une seconde adresse de test.

Si l’envoi de vérification échoue, la demande reste en attente et l’écran indique l’échec. Le même demandeur peut resoumettre la demande avant vérification pour obtenir un nouveau lien. Le serveur invalide le lien précédent. Les délais de connexion SMTP sont bornés et les traces de transport sont désactivées. La livraison réelle dans la boîte du destinataire se vérifie pendant la recette.

Les tests de messagerie simulent les transports SMTP et Resend et contrôlent le message produit en mode local. Le scénario de reprise après un échec SMTP utilise une base PGlite en mémoire.

```bash
pnpm exec vitest run apps/web/src/server/governance-mail.test.ts
```

## Guide de recette

- Vérifier l’accueil et la connexion aux six dimensions bureautiques demandées. Sur mobile, parcourir la page, utiliser les deux boutons principaux, changer de langue, tester le clavier et activer la réduction du mouvement.
- Créer une demande d’entreprise fictive. Ouvrir son message de vérification et confirmer avec le mot de passe choisi. Se connecter avant activation et vérifier l’état d’attente. Dans une session plateforme distincte, activer la demande avec un motif.
- Reprendre l’assistant après déconnexion. Enregistrer le logo, la langue, le fuseau, les référentiels et un site. Créer un rôle ou poursuivre. Reporter l’invitation si nécessaire et contrôler le récapitulatif avant de terminer.
- Inviter un nouveau collaborateur, puis un compte appartenant déjà à une autre organisation. Essayer un ancien lien après renvoi, un lien annulé et une seconde utilisation. Suspendre puis réactiver l’accès et vérifier l’autre organisation.
- Attribuer à un même collaborateur la gestion APQP du projet A et la lecture du projet B. Ouvrir les deux projets, tenter de modifier B et vérifier que C reste inaccessible. Désactiver un rôle et contrôler son effet.
- Demander une récupération de mot de passe. Réutiliser le lien après changement et vérifier l’expiration des anciennes sessions. Pour l’isolation, essayer un site et un projet de l’autre organisation et les routes de téléchargement ou de synchronisation existantes.

## Fichiers modifiés

- Configuration et démarrage dans `.env.example`, `.gitignore`, `AGENTS.md`, `README.md`, les scripts pnpm et `apps/web/next.config.ts`. Les anciens fichiers HTML à la racine contiennent un lien vers les routes actives.
- Modèle dans `packages/db/migrations/0023_governance.sql`, `packages/db/src/schema.ts`, le provisionnement et le seed. Rôles et validations dans `packages/domain/src` et `packages/validation/src`.
- Parcours publics et gouvernance dans les routes du tableau. Les composants partagés se trouvent dans `auth-shell.tsx`, `public-shell.module.css`, `account-token-flow.tsx`, les composants de formulaire, de logo, d’import et le CSS global.
- Services dans `services.ts`, `session.ts`, `account-governance.ts`, `organization-governance.ts`, `governance-mail.ts`, `auth-rate-limit.ts`, `project-role-access.ts` et les actions serveur correspondantes. L’APQP, les gardes des risques et fichiers, le tableau de bord et l’API mobile ont reçu les adaptations de périmètre.
- Recette automatisée dans `governance.test.ts` et les suites existantes de services et de permissions.

## Limites de la première livraison

La matrice personnalisable couvre les deux contrôles APQP raccordés à cette livraison. Les autres permissions métier et de gouvernance restent associées aux rôles système. Les futures matrices projet devront expliciter la gestion d’équipe, la revue et les approbations, les écritures du référentiel, les accès AMDEC, PDS, MSA, SPC et PPAP, la signature PSW, les partages et les exports. L’extension de la résolution par projet aux modules qualité doit être faite module par module et recettée sur les écritures, les exports et les approbations. Les préférences de format et d’unité sont enregistrées. Le fuseau est appliqué aux affichages de gouvernance concernés et les dates calendaires sont conservées. La généralisation des formats aux modules métier reste à faire.

La plateforme administre les organisations et son journal. Les réglages techniques d’exploitation sont fournis par l’environnement. La validation reste manuelle. Le parcours fournisseur transactionnel nécessite sa configuration et une recette avec un expéditeur autorisé. Les administrateurs gèrent le statut et les sites des collaborateurs. Chaque utilisateur modifie son identité et ses préférences personnelles depuis son profil. Les interfaces de gouvernance offrent recherche et filtres. Une pagination serveur sera utile lorsque le volume l’exigera. Les emplacements des conditions d’utilisation et de la confidentialité sont prévus pour les textes validés.

## Résultats de la première recette locale

- Vitest a exécuté 31 suites et 134 tests avec succès, avec deux workers, un délai d’initialisation de 120 secondes et un délai de test de 60 secondes. Une exécution concurrente à quatre workers a dépassé le délai d’initialisation PGlite. La recette complète à deux workers est passée.
- TypeScript a été vérifié dans les sept workspaces. Le build de production Next.js 16.5.1 a réussi. Biome a validé les 68 fichiers de code et configuration touchés et les règles de lint sur 254 fichiers. Le contrôle global du format détecte les fins de ligne CRLF héritées du checkout Windows sur des fichiers hors chantier.
- PGlite a appliqué les migrations sur une base de recette isolée. Le seed y a créé les deux organisations et neuf comptes fictifs. Une seconde exécution a créé zéro enregistrement. Le provisionnement d’un super administrateur fictif a été vérifié dans cette base.
- Edge a rendu l’accueil et la connexion en FR et EN à 1920 × 1080, 1440 × 900, 1366 × 768, 1366 × 635, 1366 × 607 et 1280 × 600 à 100 %. Aucun débordement et aucun contrôle essentiel hors cadre. Les deux pages ont également été vérifiées à 390 × 844 et 320 × 568, avec défilement vertical disponible sur l’accueil mobile. La recette a vérifié le logo chargé, l’absence d’identifiants fictifs, les liens, le changement de langue, le focus clavier, la visibilité du mot de passe et la réduction des animations. Les captures se trouvent dans le répertoire local ignoré par Git `.data/chantier-01-browser`.
- La recette Edge avec boîte locale a validé le refus d’un mauvais mot de passe, la connexion d’un compte du seed et sa déconnexion, l’accès aux pages de gouvernance, l’inscription d’une entreprise, la vérification d’adresse et l’état d’attente, l’activation plateforme, les sept étapes de l’assistant avec reprise, l’activation d’un invité, l’état sans projet et la récupération du mot de passe avec refus d’un lien déjà consommé.
- Les tests serveur couvrent aussi la protection du dernier administrateur, la suspension et la réactivation avec conservation des accès aux autres organisations, les invitations expirées, renvoyées, annulées et consommées simultanément, les droits séparés par projet, l’interdiction d’associer un site ou projet d’un autre tenant et la révocation des droits. Les suites existantes d’exports, de pièces jointes, de synchronisation mobile et des modules qualité ont été rejouées. Le fournisseur transactionnel a été configuré comme option et la recette a utilisé uniquement la boîte locale.
