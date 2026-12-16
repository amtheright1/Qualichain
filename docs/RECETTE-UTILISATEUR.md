# Guide de recette QualiChain

## Recette web NEXA · 16 décembre 2026

Depuis la racine, une fois les dépendances installées via `pnpm install --frozen-lockfile`, exécuter **`node scripts/nexa.mjs`** et ouvrir [localhost:3130](http://localhost:3130/login). Lire le [scénario vidéo et les instructions d’accès](SCENARIO-DEMONSTRATION-WEB.md). Ce jeu dispose de son propre environnement, de sa base, de ses fichiers et d’un secret aléatoire. Le lanceur ne touche pas à la recette historique. Il faut un seul processus web par répertoire PGlite.

### Contrôles manuels prioritaires

1. Salma, ouvrir Utilisateurs puis Rôles et permissions. Vérifier poste, type de membre, rôle d’organisation et projet. Dans un jeu jetable en mode développement, créer un rôle d’organisation avec « Créer des versions du référentiel partagé ». Vérifier la sélection de la consultation. Inviter un collaborateur sur tous les sites, accepter dans un autre profil via le courrier local et contrôler le rôle. Le responsable de projet ne peut déléguer que des droits autorisés. Contrôler le retrait puis le refus par accès direct.
2. Avec un gestionnaire habilité, ouvrir Clients et fournisseurs, saisir un code inédit, créer un fournisseur, le renommer puis l’archiver avec motif. Dans Catalogue des articles, créer une famille puis une sous-famille. L’archivage de la famille utilisée doit échouer. Dans Sites et moyens, tester un poste et une machine du même site. Les anciennes références doivent rester lisibles.
3. Avec Lina, ouvrir SPC, l’étude MSA, le paquet de préparation PDS et le PPAP. Comparer les identifiants des versions. Tester l’export français puis anglais. Avec le profil opérateur, le téléchargement direct du dossier doit échouer. Avec l’administrateur Atlas, le dossier NEXA doit être introuvable.
4. Comparer la révision B à A sur NX-DIM. Contrôler le projet concerné avant de décider du traitement. Tester les choix de colonnes, les filtres et l’aperçu des imports du référentiel sur une copie dédiée. La première ligne valide peut être importée. La tentative de modification d’une version déjà approuvée doit rester bloquée.

### Héberger une recette HTTPS

Aucun compte hébergeur ni secret de base distante trouvé dans l’environnement de réalisation. Aucun déploiement effectué. Le choix proposé est un **service Node.js Render et une base dédiée Neon**. Vérifier les quotas, la disponibilité régionale et l’absence de frais avant toute création. Ne déployer que la branche relue.

1. Créer une base distante vide réservée à la recette. Pour la démo, la nommer `qualichain_nexa`. Utiliser une connexion PostgreSQL **directe**, chiffrée, avec certificat valide et un rôle dédié propriétaire du seul schéma de recette. Le pilote vérifie le certificat et utilise un verrou de session pour les migrations. Le [pool transactionnel Neon](https://neon.com/docs/connect/connection-pooling) ne garantit pas cette session. Fournir une URL standard sans paramètres supplémentaires hormis éventuellement `sslmode=require` ou `sslmode=verify-full`. Ne pas désactiver la vérification TLS. Refuser l’accès des rôles anonymes aux tables de l’application.
2. Dans un terminal de provisionnement de confiance, injecter les secrets via le gestionnaire de secrets. Définir `QUALICHAIN_DB=postgres`, `DATABASE_URL` et `AUTH_SECRET` aléatoire d’au moins 32 octets. Exécuter `pnpm db:migrate`. Choisir ensuite **un seul** des parcours ci-dessous. Ne pas exécuter le seed général en ligne.
   - Pour la démo, exécuter depuis la racine PowerShell `node node_modules/tsx/dist/cli.mjs apps/web/scripts/chantier-02-recette.ts ("nexa-video-" + [guid]::NewGuid().ToString("N").Substring(0,12)) --nexa-postgres`. Le générateur refuse une base contenant déjà des utilisateurs ou entreprises. Il crée les données fictives depuis le code et écrit les accès dans le répertoire privé local annoncé. Il inclut un administrateur plateforme de démonstration. Garder ce compte réservé à la personne en charge de la recette.
   - Pour une installation sans jeu fictif, définir temporairement `PLATFORM_ADMIN_EMAIL` et `PLATFORM_ADMIN_PASSWORD` (16 à 72 octets), exécuter `pnpm db:platform-admin` puis retirer les deux variables du terminal. La route réservée est `/platform`.
3. Dans [Render Web Service](https://render.com/docs/web-services), sélectionner le dépôt à sa racine, la branche `feature/web-finalization`, Node 24 et pnpm 12.26.0. Build `corepack enable && pnpm install --frozen-lockfile && pnpm build`. Démarrage `pnpm --filter @qualichain/web exec next start -H 0.0.0.0 -p "$PORT"`. Contrôle HTTP sur `/login`. Renseigner les trois variables serveur de l’étape 2 et `APP_PUBLIC_URL` avec l’origine HTTPS exacte de l’instance. Garder les variables de test local, `NEXT_ISOLATED_BUILD` et les secrets de provisionnement hors du service.
4. Pour une démo fermée, conserver `MAIL_PROVIDER=local` sans clé d’envoi. L’application de production désactive alors les expéditions et les inscriptions autonomes ne peuvent pas être vérifiées. Pour activer les invitations réelles après autorisation, choisir `MAIL_PROVIDER=resend`, `MAIL_API_KEY`, `MAIL_FROM_ADDRESS` vérifiée et `MAIL_FROM_NAME`. [Render gratuit](https://render.com/docs/free) coupe les ports SMTP usuels, met le service en veille après 15 minutes sans trafic et ne conserve pas le disque local. Sur un hôte qui autorise SMTP, utiliser `MAIL_PROVIDER=smtp`, `MAIL_SMTP_HOST`, `MAIL_SMTP_PORT=587`, `MAIL_SMTP_TLS=starttls`, `MAIL_SMTP_USER`, `MAIL_SMTP_PASSWORD` et les deux variables d’expéditeur.
5. Avant partage, vérifier HTTPS, cookie sécurisé, connexion réelle, langue, accès direct refusé sans session, téléchargement d’une preuve et persistance après redémarrage. Si le courrier est autorisé, vérifier les liens vers l’origine HTTPS. Transmettre à chacun seulement son compte via un canal confidentiel. Communiquer l’URL de connexion, puis faire vérifier l’organisation, le site et les projets avant toute saisie.

En mode PostgreSQL les fichiers privés sont conservés dans `private_attachment_bytes` avec clé d’organisation. L’accès aux fichiers reste soumis aux services métier. Prévoir la surcharge Base64 d’environ un tiers et la limite applicative de 10 Mio par fichier. Les [limites des fonctions Vercel](https://vercel.com/docs/functions/limitations) imposent de vérifier séparément les gros imports et les réponses ZIP. Le service Node reste préférable ici. Ne pas charger de documents réels sans protection antivirus opérationnelle et validation de l’hébergement.

**Sauvegarde et reprise.** Arrêter les écritures, conserver un instantané fournisseur et une sauvegarde chiffrée incluant les pièces. Avec les paramètres libpq sécurisés fournis par le gestionnaire de secrets, exécuter `pg_dump --format=custom --no-owner --file=qualichain.dump` hors du dépôt. Restaurer dans une seconde base vide via `pg_restore --exit-on-error --no-owner --dbname=qualichain_restore qualichain.dump`. Pointer une instance isolée sur cette copie, appliquer `pnpm db:migrate`, comparer les comptes, versions, signatures et empreintes de pièces avant de changer la connexion. Ne jamais restaurer par-dessus la source. Pour PGlite, serveur arrêté, copier le dossier complet du jeu et ses pièces avant toute montée de version.

## Recette historique MEGA

Les instructions suivantes sont réservées à un **nouveau jeu**. Ne pas redémarrer le code actuel sur le répertoire historique non sauvegardé. Le premier accès applique automatiquement les migrations, y compris 0056 et 0057. Pour éviter un mélange de moteurs, le terminal doit aussi être exempt de `DATABASE_URL` et `QUALICHAIN_DB` et l’environnement de développement doit rester en PGlite.

## Créer une nouvelle recette isolée sur Windows

Depuis la racine du dépôt, avec Node.js 22 ou plus récent et pnpm 12.26.0, installer les dépendances si nécessaire avec `pnpm install --frozen-lockfile`. Ouvrir un terminal PowerShell et choisir un nom de dossier de recette inédit. Le jeu de données comprend deux entreprises. Il utilise des fichiers réservés à la recette pour PGlite, les justificatifs et la messagerie locale.

```powershell
$recette = 'mega-02-prod-ma-recette'
$variables = 'QUALICHAIN_DB','DATABASE_URL','AUTH_SECRET','PGLITE_DATA_DIR','ATTACHMENT_STORAGE_DIR','MAIL_LOCAL_DIR','MAIL_PROVIDER','APP_PUBLIC_URL','NEXT_ISOLATED_BUILD'
if (Get-ChildItem Env: | Where-Object { $_.Name -in $variables }) { throw 'Utiliser une session propre' }
node node_modules/tsx/dist/cli.mjs apps/web/scripts/chantier-02-recette.ts $recette --production-fixture
if ($LASTEXITCODE -ne 0) { throw 'Création de la recette interrompue' }
$dossier = (Resolve-Path -LiteralPath ".data\$recette").Path
$fichierEnv = Join-Path $dossier 'recette.env'
Push-Location apps/web
try {
  node "--env-file=$fichierEnv" node_modules/next/dist/bin/next build
  if ($LASTEXITCODE -ne 0) { throw 'Build de recette interrompu' }
  node "--env-file=$fichierEnv" node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3122
} finally {
  Pop-Location
}
```

Ouvrir [QualiChain sur localhost:3122](http://localhost:3122/login). Le script refuse de remplacer un dossier existant. L’étalonnage fictif est créé pour trente jours. Créer un jeu neuf si ce délai est dépassé. Le port 3122 est réservé à cette recette. Arrêter toute autre instance de recette qui l’utilise avant le démarrage. Le serveur habituel peut fonctionner sur 3001. La commande génère l’`AUTH_SECRET` et les mots de passe de façon aléatoire. Les accès sont dans `.data\<recette>\acces-fixtures.local.json`. Le fichier `recette.env` et les accès restent dans le dossier ignoré par Git.

Les identifiants se terminent par `@qualichain.example.test`.

| Préfixe | Profil et vérification |
| --- | --- |
| `mega-plateforme` | Superadministration. La connexion ouvre `/platform` et la liste des organisations. |
| `mega-admin` | Administration MEGA. Imports, versions du référentiel et configuration des règles de test. |
| `mega-projet` | Chef de projet à Kénitra. Projet « Assemblage faisceau », planning et PFMEA. Le projet de Tanger est hors de son périmètre. |
| `mega-qualite` | Qualité. Contrôles du plan, études, justificatif et PSW applicatif. |
| `mega-methodes` | Méthodes à Kénitra. Tâche « Comparer la tolérance de sertissage » dans « Mon travail ». |
| `mega-metrologie` | Membre du site de Tanger chargé de la métrologie dans le jeu fictif. `MEGA-INS-TNG` est visible. L’instrument de Kénitra est hors de son périmètre. |
| `mega-operateur` | Opérateur de Kénitra. L’accès au dossier PPAP et à son téléchargement est refusé. |
| `atlas-admin` | Administration de la seconde entreprise. Les identifiants MEGA restent hors de son périmètre, y compris via une URL copiée. |

### Fil rouge MEGA INDUSTRIES

1. Avec l’administration MEGA, ouvrir « Importation et exportation ». Importer `specifications-recette.csv` dans « Spécifications produit et processus ». Une ligne est valide dans la révision B de `MEGA-CAB`. La ligne de la révision A est refusée car celle-ci est approuvée. Confirmer et retrouver `MEGA-EPAIS` dans la révision B.
2. Importer `gamme-recette.csv` dans « Gammes, opérations et transitions ». Confirmer les deux lignes ensemble. La version 2 brouillon de `MEGA-GAM` affiche `OP-30` et le lien depuis `OP-20`. Ouvrir la version 1 figée et vérifier l’absence d’`OP-30`. Tester l’export Excel ou PDF du catalogue.
3. Ouvrir `MEGA-PLAN` dans la documentation en brouillon. Passer à la seconde page tournée, changer le zoom et placer un repère lié à la révision exacte. Le déplacer, actualiser la page et le retirer. Sur le plan approuvé, seule la consultation est disponible.
4. Avec le chef de projet, ouvrir « Assemblage faisceau » dans APQP. Consulter les phases et le Gantt. Ouvrir `MEGA-PFMEA` approuvée et choisir « Structure ». Les opérations de la première gamme et le contrôle au micromètre alimentent le plan `MEGA-PDS`. Avec l’administration MEGA, revenir au projet. Dans « Caractéristiques et exigences », vérifier le symbole `SYM-MEGA` et l’exigence `MEGA-EXG-01 v1`. Choisir « Atlas Mobilité (fictif) » pour afficher `MEGA-CLASSE v1`. Cet écran exige un droit de lecture des références du projet.
5. Avec Qualité, ouvrir le plan et télécharger le paquet de préparation du poste `MEGA-ST`. Vérifier l’opération `OP-20`, la caractéristique `MEGA-DIM`, l’étalonnage et l’étude MSA de `MEGA-INS`, puis le résultat SPC exploratoire. Le paquet porte `draft: true` et `publishable: false`. Télécharger également le rapport PDS en PDF ou Excel et comparer les identifiants de preuve.
6. Ouvrir la fiche MSA de `MEGA-INS`, suivre le lien de l’étude revue et télécharger son rapport. Ouvrir la fiche SPC de `MEGA-DIM`. Le lot `MEGA-LOT-FICTIF` contient six mesures et une étude de capabilité. Comparer les limites de spécification de la révision A (1,9 et 2,1 mm) avec les limites de la carte calculées sur les sous-groupes fictifs. Déplier l’histogramme et télécharger le rapport de capabilité.
7. Ouvrir `MEGA-PPAP-RECETTE`. Parmi les 18 éléments, la révision A, la PFMEA et l’étude MSA revue sont disponibles. Le PDS et la capabilité restent exploratoires. Avant la liaison de la pièce, vérifier que la signature est bloquée et que le téléchargement du dossier renvoie HTTP 409. Dans le formulaire de justificatifs, choisir « Résultats dimensionnels » et `mega-resultats-dimensionnels.txt / V1`. Motiver la liaison puis signer le PSW avec la déclaration et l’intention de signature requises. Télécharger le ZIP, ouvrir le PDF et le classeur, puis vérifier dans `manifest.json` l’identifiant, la version et l’empreinte du justificatif extrait. Le dossier signé affiche « Admissibilité industrielle non évaluée ». Vérifier les refus directs avec l’opérateur et ATLAS.
8. Basculer en anglais depuis l’en-tête, revenir au dossier et télécharger le classeur. Vérifier la langue des sections et des statuts. Les noms d’articles et les champs métiers saisis dans le jeu conservent leur texte d’origine.
9. Dans « Mon travail », créer ou modifier une tâche brouillon du projet « Assemblage faisceau ». Choisir un livrable APQP existant, une échéance et deux personnes distinctes. Vérifier l’affichage du lien, de l’échéance et de l’état dans le planning APQP. L’accès à la tâche dépend de l’affectation et des droits de gestion du projet.

## Vérifications complémentaires des lots 0049 à 0055

| Parcours | Manipulation et résultat attendu |
| --- | --- |
| Tâches et réserves | Dans « Mon travail », choisir une tâche à clôturer au préalable. Une soumission avant sa clôture est refusée. Après un jalon assorti de réserves, associer une tâche au jalon, préciser responsable et échéance et retrouver ce lien dans le planning. |
| Référentiel partagé | Sur deux projets du même site, rattacher explicitement une même révision approuvée avec les droits de réutilisation. Ouvrir les liens de mesure depuis le plan de chaque projet. Les résultats métrologiques et les mesures du premier projet ne suffisent pas au second. Vérifier l’impact de la version et la période applicable. |
| Profils client | Créer puis versionner une exigence et une classification liées au même client. Configurer les profils PDS, SPC et PPAP. Vérifier la distinction entre la version retenue et le catalogue courant après ajout d’une nouvelle version. |
| DFMEA et PFMEA | Avec le chef de projet, créer une DFMEA sur la révision A avec le profil fictif MEGA-RISQUE. Saisir successivement un élément, une fonction, un effet, un mode, une cause, les notes, une action puis sa recotation. Soumettre en étape 7. Avec Qualité, approuver, vérifier le gel puis comparer les sept étapes avec MEGA-PFMEA. Refaire les contrôles en anglais. |
| Revue du PDS | Avec Méthodes, valider le critère de sortie et soumettre la version web. Avec Qualité, consigner la décision. Le chef de projet sans lecture SPC ne peut pas valider la capabilité. Vérifier les motifs et l’historique. Aucun paquet mobile publiable ne doit apparaître. |
| MSA et SPC | Tester la grille R&R équilibrée, le refus d’une observation manquante, les rapports et les graphiques. Faire les essais de rejet ou d’étalonnage en échec après le fil rouge pour ne pas invalider ses preuves. Attribuer l’alerte à un membre autorisé, vérifier les états d’envoi et le refus de clôture avant vérification. |
| Portail client | Après signature, inviter une adresse extérieure sans compte interne, indiquer durée et motif. Sur un profil de navigateur séparé, ouvrir `/client-ppap` et saisir adresse et code. Vérifier le ZIP, déposer un retour motivé et vérifier son caractère unique. Révoquer depuis le dossier et réessayer le téléchargement. Une invitation consommée nécessite un nouveau code après déconnexion. |

### Messagerie de recette

Le build de production sur HTTP local ne distribue aucun courriel. Le fournisseur local est limité au développement. L’envoi en échec révoque l’invitation PPAP. Pour un test de bout en bout sans destinataire réel, arrêter le serveur, puis, dans le même terminal PowerShell avec `$dossier` et `$fichierEnv` déjà définis, démarrer en développement. Utiliser uniquement une adresse fictive en `.test`. Ce serveur réutilise la même base de recette. Le fichier JSON de courrier reste privé. Ne pas copier de code dans une URL ou dans un ticket.

```powershell
$env:AUTH_SECRET = ([System.IO.File]::ReadAllLines($fichierEnv) | Where-Object { $_ -match '^AUTH_SECRET=[A-Za-z0-9_-]{64}$' }) -replace '^AUTH_SECRET=', ''
if (-not $env:AUTH_SECRET) { throw 'Secret de recette manquant' }
$env:PGLITE_DATA_DIR = Join-Path $dossier 'pglite'
$env:ATTACHMENT_STORAGE_DIR = Join-Path $dossier 'fichiers'
$env:MAIL_PROVIDER = 'local'
$env:APP_PUBLIC_URL = 'http://localhost:3122'
$env:MAIL_LOCAL_DIR = Join-Path $dossier 'mail'
$env:NEXT_ISOLATED_BUILD = '2'
Push-Location apps/web
try {
  node node_modules/next/dist/bin/next dev -H 127.0.0.1 -p 3122
} finally {
  Pop-Location
  foreach ($nom in $variables) { Remove-Item -LiteralPath "Env:$nom" -ErrorAction SilentlyContinue }
}
```

Le courrier de recette se lit localement dans le sous-dossier `mail`. Un envoi réel de production nécessite une URL publique HTTPS et un fournisseur SMTP ou Resend configuré avec des secrets privés. Ne pas réutiliser la base originale pour ces essais.

## Référentiel et préparation APQP

1. Se connecter avec l’administration de l’entreprise fictive. Ouvrir le référentiel et vérifier le nom complet de l’organisation et la distinction entre processus 4M et gammes. Comparer les compteurs aux listes avant puis après la sélection d’un site ou d’un projet.
2. Depuis « Importation et exportation », importer d’abord une famille racine, puis une famille enfant qui référence son code. Vérifier l’aperçu et confirmer uniquement les lignes valides. Importer un moyen avec le code exact d’un site actif. Tenter à nouveau avec le code d’un site étranger ou archivé et vérifier que la ligne reste exclue. Vérifier le catalogue XLSX et PDF depuis l’administration et le refus avec un compte hors périmètre.
3. Ouvrir une gamme figée. Contrôler les opérations, leurs numéros et les transitions. Créer un successeur, sélectionner une opération de départ et une destination, puis ajouter ou retirer une transition. Revenir à la version figée pour vérifier son intégrité.
4. Dans une fiche client, enregistrer une classification spécifique avec une classe canonique et, si nécessaire, une version exacte d’exigence. Créer la version suivante. Vérifier l’ancienne version et tenter de choisir l’exigence d’un autre client.
5. Dans APQP, choisir « Préparer un projet ». Enregistrer d’abord le nom. Le projet préparé apparaît dans la liste personnelle des brouillons. Ajouter le code, un site actif et un modèle, enregistrer, puis créer le projet. Vérifier l’apparition du projet et de ses phases dans le site choisi. Avec un autre compte, vérifier que l’ancien lien du brouillon est refusé.

## Vérification des nouveaux parcours

1. Dans le référentiel, ouvrir une spécification de type processus et créer une nouvelle version de travail. Vérifier que la version précédente et la fiche de la révision produit restent consultables. Enregistrer une vue sur les articles, puis se reconnecter sous un autre compte et contrôler son absence. Appliquer un type à deux articles sélectionnés et retrouver les deux modifications dans l’audit.
2. Dans « Mon travail », configurer un préparateur, deux approbateurs intermédiaires et un approbateur final distincts. Soumettre la tâche. Vérifier que seule la personne attendue peut agir à chaque étape. Demander une correction au second niveau et vérifier la reprise au premier niveau après soumission.
3. Dans APQP, ouvrir un projet avec une révision partagée. Suivre le lien vers la révision dans son contexte exact. Dans l’AMDEC du projet, vérifier la présence des caractéristiques de cette révision et la sélection d’étapes du site correct.
4. Dans le plan de surveillance, partir d’une PFMEA approuvée avec un contrôle lié à une caractéristique. Rattacher un poste du site et un instrument avec étalonnage courant et étude MSA acceptable. Vérifier l’audit et l’absence d’écart de vérification sur cette ligne. Enregistrer ensuite un étalonnage en échec dans la base fictive et vérifier le retour de l’écart. La publication reste conditionnée au paquet mobile.
5. Pour le SPC, créer une version de règle X̄/S avec le niveau de limites et le facteur adaptés à la taille du sous-groupe, fournis par l’entreprise. Évaluer une série comportant plusieurs sous-groupes complets. Contrôler les moyennes, écarts-types, limites et alertes, puis répéter la même évaluation pour vérifier la déduplication.
6. Dans PPAP, ouvrir le projet qui réutilise une révision approuvée. Créer un dossier avec un profil et un niveau fictifs. Vérifier la provenance des éléments, puis signer le PSW applicatif après contrôle des pièces requises. Rouvrir le dossier pour confirmer la révision exacte et l’état signé.

## Critères et données client

La recette globale par module suivra les [critères d’acceptation](CRITERES-ACCEPTATION.md). Tester en priorité le cloisonnement entreprise et site, la séparation des approbateurs et auteurs, la conservation des révisions exactes et les liaisons entre documents et caractéristiques. Les référentiels normatifs, jeux métrologiques et modèles client sont détaillés dans les [questions ouvertes](DECISIONS-ET-QUESTIONS.md).
