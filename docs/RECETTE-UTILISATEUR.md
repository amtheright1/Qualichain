# Guide de recette QualiChain

## Démarrer la recette isolée sur Windows

Depuis `.`, avec Node.js 22 ou plus récent et pnpm 12.26.0, installer les dépendances si nécessaire avec `pnpm install --frozen-lockfile`. Ouvrir un terminal PowerShell et choisir un nom de dossier de recette inédit. Le jeu de données comprend deux entreprises. Il utilise des fichiers réservés à la recette pour PGlite, les justificatifs et la messagerie locale.

```powershell
$recette = 'mega-02-prod-ma-recette'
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

Ouvrir [QualiChain sur localhost:3122](http://localhost:3122/login). Le port 3122 est réservé à cette recette. Arrêter toute autre instance de recette qui l’utilise avant le démarrage. Le serveur habituel peut fonctionner sur 3001. La commande génère l’`AUTH_SECRET` et les mots de passe de façon aléatoire. Les accès sont dans `.data\<recette>\acces-fixtures.local.json`. Le fichier `recette.env` et les accès restent dans le dossier ignoré par Git.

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
7. Ouvrir `MEGA-PPAP-RECETTE`. Parmi les 18 éléments, la révision A, la PFMEA et l’étude MSA revue sont disponibles. Le PDS et la capabilité restent exploratoires. Dans le formulaire de justificatifs, choisir « Résultats dimensionnels » et `mega-resultats-dimensionnels.txt / V1`. Motiver la liaison puis signer le PSW avec la déclaration et l’intention de signature requises. Télécharger le ZIP, ouvrir le PDF et le classeur, puis vérifier dans `manifest.json` l’identifiant, la version et l’empreinte du justificatif extrait. Le dossier signé affiche « Admissibilité industrielle non évaluée ». Vérifier les refus directs avec l’opérateur et ATLAS.
8. Basculer en anglais depuis l’en-tête, revenir au dossier et télécharger le classeur. Vérifier la langue des sections et des statuts. Les noms d’articles et les champs métiers saisis dans le jeu conservent leur texte d’origine.
9. Dans « Mon travail », créer ou modifier une tâche brouillon du projet « Assemblage faisceau ». Choisir un livrable APQP existant, une échéance et deux personnes distinctes. Vérifier l’affichage du lien, de l’échéance et de l’état dans le planning APQP. L’accès à la tâche dépend de l’affectation et des droits de gestion du projet.

Effectuer les essais sur une base isolée. La [recette du chantier 02](CHANTIER-02-RECETTE-UTILISATEUR.md) décrit les comptes fictifs, les commandes de démarrage et les pièces locales. Les versions et contrôles métier examinés pendant la reprise figurent dans le [suivi de développement](SUIVI-DEVELOPPEMENT.md).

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
