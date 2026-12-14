# QualiChain — Recette utilisateur du chantier 02

## Retrouver les données manuelles

Depuis la racine du dépôt dans PowerShell, lancer cette commande si le port 3001 est libre. Elle utilise la copie restaurée et migrée, qui contient les comptes et données manuels habituels.

```powershell
$env:ATTACHMENT_STORAGE_DIR = Join-Path $PWD '.data/chantier-02-final-fichiers'
.\scripts\dev-local.ps1 -DataDir '.data/chantier-02-final-recette' -Port 3001 -PublicUrl 'http://localhost:3001' -MailProvider local -LocalMailDir '.data/chantier-02-final-mail'
```

Ouvrir [QualiChain sur localhost:3001](http://localhost:3001/login). L’instance laissée en service après la recette utilise le build de production. Pour exercer la messagerie locale, arrêter proprement l’instance sur ce port, puis utiliser la commande de développement ci-dessus. Les pièces nouvelles de cette instance vont dans `.data/chantier-02-final-fichiers`.

## Utiliser le jeu fictif MEGA INDUSTRIES

Le jeu préparé est dans `.data/mega-02-validation`. Il contient deux sites, deux projets MEGA, deux clients et un fournisseur, un article fini, un sous-ensemble et un composant, deux révisions avec une caractéristique spéciale versionnée, une caractéristique qualitative, un PDF approuvé et annoté, une gamme et des moyens, ainsi qu’une organisation ATLAS témoin. Les comptes fictifs sont de type démonstration. Utiliser le serveur de développement pour ce jeu.

```powershell
$env:ATTACHMENT_STORAGE_DIR = Join-Path $PWD '.data/mega-02-validation/fichiers'
.\scripts\dev-local.ps1 -DataDir '.data/mega-02-validation/pglite' -Port 3117 -PublicUrl 'http://localhost:3117' -MailProvider local -LocalMailDir '.data/mega-02-validation/mail'
```

Ouvrir [la recette MEGA sur localhost:3117](http://localhost:3117/login). Le serveur de développement a été laissé en service. Les identifiants et mots de passe fictifs générés sont dans `.data/mega-02-validation/acces-fixtures.local.json`, ignoré par Git. Le nom de connexion se termine par `@qualichain.example.test`.

| Compte | Contrôle à faire |
| --- | --- |
| `mega-admin` | Administration, catalogue global, création et import, passeport et analyse. |
| `mega-projet` | Gestion des tâches dans le projet de Kénitra. Vérifier l’accès au projet de Tanger selon l’affectation. |
| `mega-qualite` | Revue qualité d’une version proposée par un autre compte. |
| `mega-methodes` | Préparation de tâche assignée. Le formulaire de gestion de l’équipe ou d’affectation dépend des droits effectifs. |
| `mega-metrologie` | Métrologie sur le site de Tanger. Les instruments de Kénitra relèvent d’un autre site. |
| `mega-operateur` | Profil terrain. Vérifier le refus des écrans de gestion et l’absence de données des autres projets. |
| `atlas-admin` | Autre organisation et article de même code. Vérifier l’isolement de l’article et du fichier MEGA. |

Pour recréer un jeu neuf et reprendre tous les scénarios, choisir un nom de dossier inédit.

```powershell
node node_modules/tsx/dist/cli.mjs apps/web/scripts/chantier-02-recette.ts mega-02-nouvelle-recette
```

Adapter les chemins de l’instance 3117 au dossier neuf. Arrêter proprement l’instance précédente avant de réutiliser son port.

## Ordre conseillé et résultats attendus

1. Ouvrir `Référentiel → Articles → MEGA-CAB` en tant qu’administrateur. Le passeport relie les caractéristiques, la nomenclature, la gamme et le plan. La nomenclature montre un sous-ensemble de version exacte contenant la cosse. Un changement sur sa version gelée est refusé.
2. Ouvrir `Référentiel → Documentation technique → MEGA-PLAN`. Vérifier l’état approuvé et le repère sur la copie PDF. Télécharger l’original et vérifier qu’il conserve sa représentation initiale. En tant que compte ATLAS, le lien de téléchargement du fichier MEGA doit être refusé.
3. Dans « Spécifications », comparer `MEGA-DIM` V1 et V2. V1 conserve ses limites de 1,9 à 2,1 mm et V2 possède ses propres limites. « Usages et impact » remonte les opérations et les contextes de V1. Tester une décision projet justifiée et observer l’historique. Le compte doit avoir les droits de gestion du projet si une tâche est affectée.
4. Ouvrir `Référentiel → Importation et exportation`. Choisir `Articles`, puis `exemple-article.xlsx` dans le dossier MEGA. Sur le jeu déjà recetté, `MEGA-VALID` apparaît parmi les lignes importées. Sur un jeu neuf, l’aperçu doit montrer cette unique ligne valide, un champ obligatoire manquant et deux lignes en doublon. Confirmer la ligne valide et rejouer le fichier pour vérifier le résultat enregistré. Les classeurs `exemple-customer.xlsx` et `exemple-supplier.xlsx` exercent les mêmes validations dans leurs catégories. Pour un tableur avec des titres historiques, indiquer la feuille et les numéros de colonnes dans l’ordre affiché.
5. Ouvrir `Mon travail` en chef de projet. La tâche exemple a été clôturée pendant la recette navigateur. Créer une tâche et affecter Méthodes à la préparation et Qualité à l’approbation. Tester, si souhaité, un vérificateur distinct. En Méthodes, soumettre la préparation. En Qualité, approuver ou demander une correction. Vérifier l’auteur, le motif et l’étape dans l’historique. Essayer le même écran en opérateur et dans ATLAS.
6. En Métrologie Tanger, ouvrir « MSA et instruments ». `MEGA-INS-TNG` appartient au site visible. Vérifier l’absence de `MEGA-INS` de Kénitra. Une affectation dans la gamme ne constitue pas une étude MSA et ne lève pas les contrôles de publication ou d’ingestion.
7. Basculer la langue FR/EN depuis l’en-tête. Revenir sur les articles, l’impact et les tâches et vérifier les intitulés et états.

Les validations externes de contenu industriel et PostgreSQL managé restent à faire. Les statuts partiels et les fonctions à compléter figurent dans le [rapport du chantier 02](CHANTIER-02-RAPPORT-FINAL.md).
