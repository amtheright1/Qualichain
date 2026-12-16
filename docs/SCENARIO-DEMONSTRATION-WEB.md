# QualiChain · Démonstration vidéo NEXA Cable Systems

## Démarrage sous Windows

Depuis la racine du dépôt, Node.js 22 ou plus récent et pnpm 12.26.0 installés. Sur une nouvelle machine, lancer une fois `pnpm install --frozen-lockfile`.

```powershell
node scripts/nexa.mjs
```

Patienter jusqu’à « Ready », puis ouvrir [la connexion locale](http://localhost:3130/login). L’application écoute sur la boucle locale. Le premier démarrage crée le jeu, son secret de session et le build isolé. Les lancements suivants conservent le travail. Arrêter par Ctrl+C avant de changer de jeu.

- Après modification du code, utiliser `node scripts/nexa.mjs --build`.
- Pour repartir à neuf, utiliser `node scripts/nexa.mjs --reset`. La commande crée un dossier distinct et remplace le pointeur seulement après réussite. L’ancien jeu reste disponible. Les dates sont calculées le jour de la génération.
- Pour créer ou vérifier le dossier sans démarrer le serveur, utiliser `node scripts/nexa.mjs --prepare`. La génération ne fait aucun envoi réel. Pour une recette d’invitation avec boîte locale, utiliser `node scripts/nexa.mjs --dev` sur un jeu séparé. En production, la messagerie locale est désactivée.
- Pour l’enregistrement, préférer une fenêtre Edge propre à 1366 × 768 minimum. Utiliser des profils de navigateur distincts pour les rôles. Deux onglets ordinaires partagent les cookies de connexion.

### Accès privé

Hors enregistrement, ouvrir le fichier que le lanceur indique. La commande suivante affiche uniquement son emplacement.

```powershell
$jeu = (Get-Content -LiteralPath .data/nexa-video.local -Raw).Trim()
Resolve-Path -LiteralPath ".data/$jeu/acces-fixtures.local.json"
```

Le fichier associe chaque adresse fictive à un mot de passe aléatoire. Copier les deux champs dans la page de connexion, puis fermer le fichier. Ne jamais filmer ce fichier, le terminal, les courriers ni le gestionnaire de mots de passe. Une nouvelle génération change les mots de passe et les identifiants internes.

| Préfixe du compte | Usage |
| --- | --- |
| `nexa-admin` | Salma, portefeuille, partenaires, articles, exigences et décisions d’impact |
| `nexa-projet` et `nexa-projet-tanger` | Younes, projets A et C à Kénitra. Nora, projet B à Tanger |
| `nexa-qualite` et `nexa-qualite-tanger` | Lina pour le fil A, Nabil pour le fil B, études, SPC et PPAP selon les droits |
| `nexa-methodes` et `nexa-methodes-tanger` | Gammes, tâches et échéances |
| `nexa-metrologie` | Instruments de Tanger, profil méthodes limité au site |
| `nexa-operateur` et `nexa-operateur-tanger` | Saisie selon le projet, sans export PPAP |
| `nexa-audit` | Lecture et vérification des restrictions |
| `nexa-plateforme` et `atlas-admin` | Administration plateforme et entreprise témoin d’isolation, à garder hors vidéo |

### Préparer les pages

Le tableau de bord calcule les pourcentages sur les livrables terminés. Un projet à 100 % peut encore nécessiter une décision qualité. Pour préparer les onglets directement sur les bonnes versions, utiliser le bloc suivant hors champ. Les liens sont locaux et ne contiennent aucun jeton. Les ouvrir dans le profil approprié. La bascule FR/EN se trouve en haut de page.

```powershell
$jeu = (Get-Content -LiteralPath .data/nexa-video.local -Raw).Trim()
$v = Get-Content -LiteralPath ".data/$jeu/parcours.local.json" -Raw | ConvertFrom-Json
$web = 'http://localhost:3130'
[ordered]@{
  Portefeuille = "$web/dashboard"
  Partenaires = "$web/reference/parties"
  Articles = "$web/reference/articles"
  Nomenclature = "$web/reference/bom"
  Plans = "$web/reference/documents"
  Gamme = "$web/reference/routings/$($v.routingId)"
  ProjetA = "$web/apqp/projects/$($v.projectId)"
  ProjetB = "$web/apqp/projects/$($v.pilot.projectId)"
  ProjetC = "$web/apqp/projects/$($v.third)"
  AMDEC = "$web/fmea/projects/$($v.projectId)/$($v.pfmeaId)?step=2"
  PDS = "$web/control-plans/projects/$($v.projectId)/revisions/$($v.planId)"
  MSA = "$web/msa/studies/$($v.studyId)"
  SPC = "$web/spc/characteristics/$($v.specificationId)"
  Alertes = "$web/spc/alerts"
  PPAP = "$web/ppap/projects/$($v.projectId)/submissions/$($v.dossierId)"
  Pilote = "$web/ppap/projects/$($v.pilot.projectId)/submissions/$($v.pilot.dossierId)"
  Impact = "$web/reference/characteristics/$($v.changedId)/impact"
  Travail = "$web/my-work"
}
```

## Parcours court · 4 min 20

| Temps | Manipulation et résultat attendu | Narration |
| --- | --- | --- |
| 0:00–0:40 | Salma, Portefeuille. Pointer les trois jauges, puis le retard de NX-APQ-02. | « NEXA Cable Systems fabrique des faisceaux automobiles à Kénitra et Tanger. Les dix livrables du faisceau de porte sont terminés. Le tableau de bord en compte cinq sur dix, et le coffre vient de démarrer. » |
| 0:40–1:20 | Articles, NX-CAB, révision A. Montrer le repère de NX-PLAN, puis NX-DIM. | « Partons d’une exigence concrète. La hauteur de sertissage est fixée à deux millimètres, avec une tolérance de plus ou moins un dixième. Le plan, la révision et le contrôle restent reliés. » |
| 1:20–2:05 | Lina, AMDEC puis PDS. Montrer l’usure de la matrice, la détection et le micromètre. | « L’équipe identifie l’usure de la matrice comme cause de défaillance. La surveillance reprend le contrôle au micromètre et décrit la réaction attendue en cas d’écart. » |
| 2:05–2:50 | MSA puis SPC. Afficher l’étude revue et la série. Passer au profil de Nabil, Alertes. | « La métrologie conditionne la saisie. La série pilote de Tanger dérive. Le signal permet de suivre la réaction, son responsable et sa vérification. Les paramètres de cette simulation sont fictifs. » |
| 2:50–3:35 | Lina, PPAP. Montrer le PSW, la mention d’admissibilité, puis télécharger le PDF. | « Le dossier rassemble les justificatifs de la version présentée. Sa signature fige la décision applicative. L’admissibilité industrielle reste à évaluer. » |
| 3:35–4:20 | Salma, Impact. Comparer A et B et les projets concernés. | « Le client propose une tolérance de deux dixièmes. QualiChain montre les usages à réexaminer. L’équipe peut attribuer le travail sans réécrire les preuves de la version précédente. » |

## Parcours détaillé · 12 min 30

| Temps | Séquence de tournage | Texte proposé |
| --- | --- | --- |
| 0:00–1:00 | Salma, Portefeuille. Réduire le menu, montrer les sites et les 16 livrables sur 30, puis le rouvrir. | « Nous pilotons trois programmes en parallèle. Chaque indicateur est calculé sur les projets accessibles à la personne connectée. » |
| 1:00–2:00 | Partenaires, filtrer par client, ouvrir NX-CLI-01 et NX-EXG-01. Revenir puis filtrer les trois fournisseurs. Ouvrir Ajouter un fournisseur puis Annuler. | « La traçabilité du sertissage vient du client Atlas Mobilité. Les partenaires peuvent être saisis manuellement ou importés après vérification. » |
| 2:00–3:10 | Articles, déplier les familles ELEC et CAB. Ouvrir NX-CAB, révision A puis la nomenclature. Montrer NX-ASS et NX-CMP. | « La nomenclature décompose le faisceau de porte jusqu’à la cosse. Le même article garde son identité quand sa révision évolue. » |
| 3:10–4:10 | Plans, NX-PLAN, ouvrir le PDF et son repère. Gamme NX-GAM, montrer OP-10 et OP-20, le poste NX-ST et la sertisseuse NX-MAC. | « Le document technique précise la cote. La gamme relie sa fabrication, son contrôle et les moyens du poste. » |
| 4:10–5:25 | Projet A, vérifier le chef, les cinq phases et les dépendances. Projet B, repérer les livrables en attente. Projet C, montrer la première phase. | « Younes et Nora coordonnent deux sites. Nous distinguons une phase terminée, une échéance dépassée et un projet qui doit encore constituer ses preuves. » |
| 5:25–6:20 | Adam, Travail. Sélectionner Comparer la tolérance de sertissage. Dans le projet C, montrer la tâche de vérification du plan soumise à revue. | « Les tâches sont rattachées au projet. Une demande de revue reste ouverte jusqu’à la décision de la personne habilitée. » |
| 6:20–7:30 | Lina, NX-A-PFMEA, étapes structure, défaillances et actions. Comparer avec NX-B-PFMEA côté Tanger. | « L’analyse relie l’effet, le mode, la cause et le contrôle. À Tanger, l’équipe doit encore vérifier la butée de dénudage et traiter l’usure de la matrice. » |
| 7:30–8:30 | NX-A-PDS, sélectionner la ligne liée à la cause et consulter le rapport. Montrer la fréquence horaire et la réaction. | « Le plan reprend la détection de la PFMEA. L’instruction demande d’arrêter et d’isoler le lot. La publication au poste reste verrouillée. » |
| 8:30–9:25 | MSA, NX-INS, échéance et étude Kappa. Ouvrir la revue et télécharger le classeur. | « L’étude attributaire compare les décisions de l’évaluateur à une référence fictive. Ce petit échantillon illustre le calcul et sa revue indépendante. » |
| 9:25–10:30 | SPC, NX-DIM. Afficher la carte et la capabilité. Avec Nabil, ouvrir les alertes de Tanger et inspecter le formulaire de réaction sans soumettre. | « Chaque série comporte soixante mesures. Le déplacement des dernières valeurs génère des signaux sur le lot pilote. Une décision métier reste nécessaire pour les traiter. » |
| 10:30–11:30 | Lina, PPAP, exporter ZIP et PDF, basculer EN puis Excel. Comparer au dossier Pilote de Nabil où une pièce reste à fournir. | « Le premier dossier contient les dix-huit rubriques configurées et le relevé du lot. Le second indique ce qui manque. Les documents exportés conservent la provenance des preuves. » |
| 11:30–12:30 | Salma, Impact, NX-DIM version B. Montrer les limites 1,90–2,10 puis 1,80–2,20 mm. Examiner Affecter une tâche sans confirmer sur le jeu de tournage. | « La nouvelle demande élargit la tolérance. Nous pouvons identifier les références touchées, confier leur revue et garder les justificatifs du dossier signé. » |

Les noms, produits, exigences et mesures sont fictifs. Les dossiers et les règles ne constituent ni une validation de procédé, ni un formulaire propriétaire agréé. La saisie et les clics d’approbation modifient réellement le jeu. Pour une seconde prise identique, privilégier la navigation et les téléchargements.

## Contrôle reproductible

Serveur démarré, Edge installé, ouvrir un deuxième terminal à la racine. Si Playwright est absent, installer uniquement son pilote de test dans un dossier ignoré. Le contrôle ouvre les sessions successivement et écrit ses captures dans le jeu actif. Il ne signe et ne modifie aucun dossier.

```powershell
npm.cmd install --prefix .data/edge-tools --no-save --ignore-scripts --no-audit --no-fund playwright
$env:NODE_PATH = (Resolve-Path .data/edge-tools/node_modules).Path
node scripts/verify-nexa.mjs
```
