# Suivi du développement QualiChain

## Web au 16 décembre 2026

La branche `feature/web-finalization` prolonge le socle 02–08. Les détails courants et les points de reprise sont dans le [suivi web](WEB-FINALISATION-SUIVI.md). Voir aussi le [scénario NEXA](SCENARIO-DEMONSTRATION-WEB.md) et le [guide Windows et HTTPS](RECETTE-UTILISATEUR.md). Les états datés ci-dessous sont historiques. Leurs identifiants de commits locaux sont conservés dans les sauvegardes.

## État au 15 décembre 2026

Branche `feature/industrial-referential`, reprise depuis `5a3ac48`, dernière révision fonctionnelle `59b4312`. Voir le [rapport final](CHANTIERS-02-08-RAPPORT-FINAL.md), la [matrice des preuves](MATRICE-CONFORMITE-CDC.md) et le [guide Windows](RECETTE-UTILISATEUR.md).

| Chantier | État technique | Validation restante |
| --- | --- | --- |
| 01 · Gouvernance | Travaux préservés | Voir le rapport du chantier 01. |
| 02 · Référentiel | Échanges, révisions, classifications, usages et impact vérifiés | Fichiers et règles réels du client. |
| 03 · APQP | Modèles, dépendances, réserves et planning vérifiés | Contenus et dates du projet client. |
| 04 · AMDEC | Sept étapes DFMEA et PFMEA, profils et familles | Modèles autorisés AMD-07. |
| 05 · Plan de surveillance | Revue web, critères et preuves par projet | PDS-05 reste verrouillé selon D-14. |
| 06 · MSA | Grille, calculs, revue et refus après rejet | Qualification des seuils et jeux métrologiques. |
| 07 · SPC | Cartes, règles, alertes, diffusion et réactions | Paramètres, fournisseur réel et push mobile ultérieur. |
| 08 · PPAP | Dossier, justificatifs, PSW et partage nominatif | Modèles EN9102 autorisés et distribution réelle. |

**Prochaine étape** · Recette utilisateur sur le jeu `mega-02-prod-recette-55` avec le premier bloc du guide. Aucun serveur de recette en cours. Ne pas confondre ce jeu avec celui de la campagne technique.

## Journal historique des interventions

Les états et prochaines actions ci-dessous correspondent à chaque point de reprise au moment de son enregistrement. La synthèse ci-dessus et le dernier bilan les remplacent pour la situation actuelle.

## Reprise 02 · Accueil et échanges

- TRA-01 et TRA-09. L’accueil distingue les processus et étapes 4M des gammes versionnées. Les compteurs reprennent les listes accessibles et distinguent les identités de gamme ou de nomenclature de leurs versions. Les cartes sans accès sont omises. L’en-tête de l’espace de travail défile avec la page et affiche le nom complet de l’organisation.
- CA-01. La migration additive 0035 ouvre les imports Excel et CSV de familles, unités et moyens. La famille parente doit déjà exister dans l’entreprise. Un moyen cible le code d’un site actif de l’entreprise. L’aperçu identifie les références invalides. Les confirmations restent atomiques et leur résultat est idempotent.
- Les catalogues des six catégories de la page Échanges sont téléchargeables en XLSX et PDF paginé. Les droits du référentiel restent vérifiés sur le téléchargement. Le PDF utilise le jeu de caractères WinAnsi. Le XLSX conserve les données Unicode.
- Le logigramme de gamme s’appuie sur les opérations et transitions canoniques. Sur un brouillon, la sélection d’opérations renseigne une création de transition et chaque liaison peut être retirée sous verrou optimiste. Les versions figées utilisent le même affichage en consultation.
- APQP-01 et CA-01. La migration 0036 ajoute un brouillon privé de préparation. Le projet apparaît dans la liste de travail après activation avec code, site et modèle, via la procédure existante de création des phases et livrables. Le brouillon activé est conservé et protégé.
- TRA-08, APQP-04 et CA-02. La migration 0037 ajoute les classifications client versionnées, par classe canonique et exigence client exacte. Le contrat de lecture des six Core Tools vérifie la permission du module et le rattachement du contexte au projet. Les usages métier de ces références seront branchés par module.
- Recette Edge sur `localhost:3120` avec une base fictive neuve. Contrôles de l’en-tête à nom long, du débordement mobile, des familles de compteurs, du téléchargement PDF, du logigramme et de l’activation d’un brouillon APQP. Le PDF exporté a été contrôlé visuellement avec Poppler.
- Quatorze tests ciblés réussis sur cinq suites. Ils couvrent la restauration, le rejet de sites étrangers ou archivés, les parents de famille, les unités, les permissions d’export, la protection des versions de gamme, le brouillon privé et les rattachements du contrat Core Tools.

## Reprise 02 · Versions processus, vues et approbations

- 0038 conserve des versions de travail des spécifications processus liées à une caractéristique exacte. Le contrat Core Tools les expose séparément de la spécification de référence.
- 0039 ajoute les vues privées par utilisateur et organisation pour les articles, spécifications et gammes. L’édition groupée change le type des articles actifs sélectionnés dans une transaction avec contrôle de concurrence et audit.
- 0040 permet jusqu’à deux approbateurs intermédiaires distincts entre la vérification facultative et l’approbation finale. Une demande de correction relance le parcours. « Mon travail » signale les tâches en attente d’une action du collaborateur.
- Les vingt tests des suites référentiel, services de référence et migration historique ont réussi. La vérification TypeScript web a réussi sur ce lot.
- Les trois tests ciblant les tâches et la migration historique ont réussi après l’ajout de 0040. Ils couvrent l’ordre de décision, le retour en correction et le refus d’un approbateur hors équipe.
- Restent à compléter pour le 02 les imports de nomenclatures, gammes et spécifications, l’annotation graphique native de PDF, les notifications hors application et la couverture transversale de l’impact. Le scan antivirus dépend d’un service externe.

## 03 · APQP

- La fiche affiche les révisions exactes rattachées au projet et ouvre la fiche du référentiel dans leur contexte. La lecture vérifie les droits APQP et les droits du référentiel, ainsi que l’organisation, le site et le projet.
- Douze tests réussis dans les suites APQP et référentiel. Le test de raccordement couvre un rattachement exact, un autre projet sans rattachement et le refus interentreprises.
- Les modèles de référence soumis à autorisation, le Gantt avec dépendances et la gestion de checklists propres à chaque standard restent à traiter.

## 04 · AMDEC

- La fiche exploite les caractéristiques exactes du contexte de référence rattaché au projet. Les dossiers hérités restent accessibles selon leurs droits actuels.
- Les étapes proposées et acceptées par les services sont limitées au site du projet et aux processus sans site de la même révision.
- Six tests réussis sur les suites AMDEC, revue et export. Le scénario de référence contient deux sites de la même entreprise et vérifie aussi le refus d’un membre hors projet.
- Le raccordement des opérations des gammes versionnées, les modèles autorisés et l’import des bibliothèques métier attendent leur livraison.

## 05 · Plan de surveillance

- Sur une ligne brouillon avec caractéristique, un utilisateur habilité au plan et à la lecture MSA peut rattacher un instrument et un poste du site. Le serveur vérifie l’étalonnage courant et la dernière étude acceptable de la caractéristique, refuse une dérogation et journalise les preuves exactes.
- Le contrôle des écarts réévalue les preuves. Un nouvel étalonnage en échec rend la liaison non vérifiée. Les révisions figées restent en lecture seule.
- Trois tests réussis dans la suite PDS. Ils couvrent notamment le poste hors site, le compte hors projet, l’absence de preuve, la preuve valide et l’invalidation ultérieure.
- D-14 maintient la publication fermée jusqu’à la validation du paquet mobile au poste. Le calcul Ppk et sa réutilisation dans le plan restent à relier.

## 06 · MSA

- Les jeux synthétiques calculés à la main vérifient les composantes R&R ANOVA et moyenne-étendue, un kappa de 0,6, un biais de 1, une pente de linéarité de 0,2 et une dérive de 1 unité par jour. Les entrées incomplètes et les statistiques indéfinies sont aussi couvertes. [NIST, études du système de mesure](https://www.itl.nist.gov/div898/handbook/mpc/section4/mpc4.htm)
- Sept tests réussis sur les valeurs indépendantes et le serveur MSA. Le calcul de dispersion réutilise une seule moyenne pour chaque série.
- Les seuils d’acceptation et règles validées restent fournis par le client. Les résultats du biais, de la linéarité et de la stabilité sont exploratoires.

## 07 · SPC

- 0041 ajoute X̄/S aux versions de règles et évaluations. L’entreprise renseigne `c4`, la taille du sous-groupe et le multiplicateur. L’évaluation affiche les moyennes et écarts-types, fige les limites et déduplique les alertes de la carte des moyennes en conservant les mesures du sous-groupe. La création d’une évaluation exige le droit d’écriture SPC du projet. [NIST, cartes de Shewhart X̄ et S](https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc321.htm)
- Huit tests réussis dans les suites SPC et migration historique. Les tests vérifient les limites à la main, la taille versionnée, la provenance des alertes et leur déduplication.
- Les cartes attributaires, les alarmes spécifiques à la carte des écarts-types, l’envoi externe et les règles client validées restent à traiter.

## 08 · PPAP

- La création accepte une révision exacte approuvée et explicitement rattachée au projet, avec le droit de réutilisation du référentiel. L’assemblage et le PSW conservent la révision déjà sélectionnée et contrôlent les droits PPAP.
- Les plans de surveillance repris proviennent de la PFMEA de la révision et du projet. Les preuves MSA et SPC sont limitées aux instruments du site du projet. Le dossier signé reste figé.
- Huit tests PPAP et compléments réussis. Ils couvrent le rattachement requis, l’autorisation de réutilisation, le refus interentreprises, la provenance et le PSW sur la révision partagée.
- La matrice de soumission et les modèles officiels dépendent des règles et des droits client. Le partage reste nominatif et interne.

## Vérification générale

Vitest · 183 tests réussis dans 44 fichiers. TypeScript sur tous les workspaces et build Next.js de production réussis. La recette Edge sur une base fictive a ouvert les six modules et créé un PPAP à partir d’une révision partagée. [Rapport de reprise](CHANTIERS-02-08-RAPPORT-REPRISE.md)

## Clôture web · Nomenclatures

- L’onglet Échanges accepte les nomenclatures Excel et CSV. Chaque ligne cible un brouillon existant par code article, révision et version de nomenclature. Un sous-ensemble peut pointer sur une version figée exacte. La validation du brouillon et le gel suivent les actions existantes.
- La migration 0042 ajoute la catégorie d’import. Le lot réutilise les modèles, le mappage, l’aperçu, la confirmation transactionnelle et l’historique. Le contrôle vérifie les positions, références, unités et cycles. Le catalogue est exportable en Excel et PDF.
- Quatre tests ciblés réussis pour les échanges, les nomenclatures et les migrations historiques. Le contrôle TypeScript web a réussi.
- La [matrice du CDC](MATRICE-CONFORMITE-CDC.md) couvre les 56 exigences et indique les preuves disponibles et les écarts par exigence.

## Clôture web · Gamme, PFMEA et plan de surveillance

- 0043 ajoute la provenance d’une gamme figée du site et de la révision exacte. La PFMEA créée depuis cette gamme reçoit ses opérations dans la structure, le logigramme partagé et les éléments 4M des étapes de référence. Les contrôles reprennent l’opération portée par le nœud de structure ou son ancêtre. Le plan de surveillance conserve cette référence et vérifie le poste assigné par la gamme.
- Neuf tests AMDEC, révision et PDS réussis. Ils couvrent un contrôle défini sur un nœud enfant, la reprise de l’opération et la préservation du parcours d’approbation.

## Clôture web · Cartes SPC attributaires

- 0044 enregistre les comptages par sous-groupe dans un historique distinct des mesures variables. La saisie conserve le filtre métrologique et le périmètre du projet. Les règles versionnées proposent p, np, c et u. Les cartes np et c vérifient la taille constante. Les limites des cartes p et u sont calculées pour chaque taille.
- Le graphique web et son tableau rendent les points et limites des sept familles. Pour les cartes attributaires, les règles évaluent les écarts standardisés et les alertes pointent sur les sous-groupes exacts.
- Douze tests réussis pour SPC, valeurs indépendantes, documents et restauration historique. Les résultats de référence comprennent des limites binomiales et de Poisson calculées séparément. [NIST, cartes par attributs](https://www.itl.nist.gov/div898/handbook/pmc/section3/pmc33.htm)

## Clôture web · Planning APQP

- La migration 0045 ajoute les dépendances entre livrables du même projet. Le Gantt présente les préalables, les échéances dépassées et les livrables en attente. Le serveur sérialise les écritures par projet, refuse les cycles, contrôle les droits de gestion et trace l’ajout ou le retrait.
- Huit tests APQP et restauration réussis. Ils couvrent les boucles transitives, les écritures concurrentes et les refus hors projet. Les tâches de l’espace « Mon travail » restent à raccorder au planning.

## Clôture web · Éditeur PDF

- Le repérage graphique affiche une page à la fois, avec un zoom et des coordonnées correctes pour les pages tournées. Les changements utilisent les actions auditées existantes et une version exacte de spécification. La version d’origine reste téléchargeable et le fond d’édition est réservé aux utilisateurs habilités sur un brouillon.
- La base neuve `.data/mega-02-prod-cloture` contient un plan approuvé et un successeur brouillon. Le build de production a réussi. Edge a vérifié les connexions plateforme et entreprise, l’ajout sur la deuxième page tournée, le déplacement conservé après rechargement, le retrait du repère et la consultation de la version approuvée.

## Clôture web · Justificatifs PPAP

- Les éléments manuels du dossier peuvent recevoir une pièce déjà déposée dans le projet, sur la révision exacte du dossier. L’ajout, le remplacement et le retrait sont motivés et audités. Le réassemblage conserve la version sélectionnée. Le dossier signé est protégé au niveau du service et de la base.
- Huit tests PPAP et FAI réussis. Un justificatif d’une autre révision est refusé et le retrait d’un justificatif obligatoire ramène le dossier en brouillon avant signature.

## Clôture web · Paquets par poste

- Le plan exporte un paquet JSON de préparation pour chaque poste du projet concerné. Il contient les identifiants exacts de la PFMEA, de l’opération, de la caractéristique et des preuves de mesure. Il expose ses écarts. Une capabilité apparaît comme exploratoire quand les limites et l’instrument correspondent exactement et que l’utilisateur a accès au SPC.
- Dix tests PDS et SPC réussis. Le scénario calcule le Ppk à partir de mesures réelles du jeu fictif et vérifie les refus d’un poste extérieur et d’un compte hors projet. D-14 reste fermé en attendant la validation sur appareil.

## Clôture web · Échanges techniques

- La migration 0046 ajoute les catégories « Spécifications produit et processus » et « Gammes, opérations et transitions » à l’écran d’échanges. Les fichiers Excel et CSV identifient les brouillons par les codes exacts. Une spécification successeur reprend l’identité de la dernière version approuvée. Une transition peut utiliser les opérations du même lot, si elles sont sélectionnées.
- Les lots vérifient les tolérances, les doublons, les postes, les boucles hors reprise et les conflits d’édition. Les écritures et leur audit sont transactionnels. Les catalogues Excel et PDF contiennent les références exactes.
- Le scénario automatisé a confirmé l’import Excel et CSV, les versions, le refus d’une révision approuvée, le rejet d’une sélection incomplète, le verrou concurrent et les fichiers exportés. Les tests d’import existant, de nomenclature et de restauration précèdent la reprise générale.

## Clôture web · Export du dossier PPAP signé

- Le PDF et le classeur bilingues réunissent le PSW applicatif, le profil et le niveau exacts, la révision, le projet, le site et le registre figé des preuves. Le serveur exige l’accès actuel au projet et un PSW signé. Chaque fichier est privé et sa génération est auditée avec une empreinte SHA-256.
- Sept tests PPAP et échanges techniques réussis. Le dossier en brouillon et le compte d’une autre entreprise sont refusés. Les tests ont ouvert le PDF et relu le classeur pour vérifier les identifiants.

## Recette de la chaîne industrielle en production

- Le mode `--production-fixture` prépare une installation fictive exclusive avec deux entreprises, deux sites MEGA, huit comptes dont l’administration de plateforme, une PFMEA approuvée, un plan de surveillance de travail, un étalonnage, une étude MSA, des mesures SPC et un PPAP prêt à recevoir sa dernière pièce. La commande crée des secrets aléatoires et des fichiers cloisonnés.
- Edge a confirmé deux imports, la persistance des données et la conservation de la gamme figée. La recette a ensuite vérifié les provenances du paquet PDS après passage par APQP, PFMEA, MSA et SPC, le verrou D-14 et le PPAP de 18 éléments. La pièce manuelle a été rattachée et le PSW signé dans l’interface. Le navigateur a téléchargé le PDF en français et le classeur en anglais et vérifié les refus d’accès par profil et par entreprise.
- Vitest général à cette étape · 188 tests réussis dans 46 fichiers. TypeScript sur les sept workspaces et build Next.js de production réussis.

## Clôture web · Modèles APQP et exploitation SPC

- L’administration d’organisation crée les cinq phases et leurs points de revue dans un modèle APQP versionné. Un projet conserve sa version initiale. Une seconde tentative concurrente de créer la même version est refusée. Les points du modèle deviennent les livrables et sont figés dans l’instantané de revue de jalon.
- Le SPC importe les mesures et comptages CSV sous la même porte métrologique que la saisie. Les identifiants de ligne garantissent la reprise sans duplication. Un lot avec une ligne refusée reste sans écritures. Les cartes de dispersion appliquent les règles de dépassement de limites configurées et conservent les mesures exactes du sous-groupe. L’histogramme fige les fréquences sur l’échantillon de capabilité, exportable en PDF et Excel avec ses limites de spécification.
- Vingt et un tests ciblés APQP, SPC, PDS et cartes attributaires réussis. Ils couvrent les permissions, les limites de casier d’histogramme, la lecture des exports et les refus. Le contrôle TypeScript web a réussi.

## Clôture web · Revue MSA, rapports PDS, planning et dossier PPAP

- 0047 consigne la décision qualité MSA en écriture unique avec séparation auteur et relecteur. Le rejet bloque la porte métrologique à compter de sa décision. Les rapports MSA distinguent le résultat selon seuil et la décision de revue. Le parc liste les échéances à trente jours et les étalonnages en anomalie.
- Les PDF et classeurs PDS contiennent les opérations, limites, preuves et écarts. Les exports restent des copies de travail et D-14 demeure verrouillé.
- 0048 permet de relier une tâche à un livrable du même projet. Le planning affiche la tâche, l’échéance et l’état sous les mêmes restrictions que « Mon travail ».
- Le dossier PPAP signé propose une archive avec ses fichiers binaires, leurs empreintes, le manifeste et les exports. L’absence de revue d’une étude MSA obligatoire empêche la signature. Le dossier indique que l’admissibilité industrielle reste à évaluer.
- La reprise a validé les cinq suites ciblées sur la base fraîche et la restauration historique. Le jeu `.data/mega-02-prod-verifie` a été créé avec une MSA revue par un compte distinct.

## Clôture web · Classifications et exigences en APQP

- Le projet affiche les caractéristiques de la révision industrielle exacte, avec leur classe canonique, leur symbole et la version de l’exigence explicitement rattachée. Un filtre expose les classifications versionnées d’un client déjà lié à l’article. Le serveur applique les droits sur le projet et la révision et refuse un client sans liaison.
- La clôture d’une alerte SPC exige que la dernière action ait été suivie d’une vérification. Le serveur verrouille l’alerte pendant l’écriture, ce qui évite une double clôture ou une réaction écrite après la clôture.
- Les trois suites ciblées ont réussi, avec 23 tests. Elles incluent le symbole et l’exigence exacts dans le contexte autorisé, le refus du client sans liaison et la concurrence de deux clôtures. TypeScript a réussi sur les sept workspaces.

## Recette de fin d’intervention

- 192 tests Vitest dans 46 fichiers et 23 tests ciblés après les compléments APQP et SPC. La restauration historique a été vérifiée jusqu’à 0048. TypeScript sur les sept workspaces, Biome sur copie LF, installation figée pnpm et build de production réussis.
- Le scénario Edge `.data/mega-02-prod-cloture-web-2` rejoue les mutations et les téléchargements, dont l’archive PPAP signée. Pour la consultation des classifications, la révision A est rattachée explicitement au projet de Kénitra. Le scénario vérifie le droit de lecture de l’administration et son absence chez le chef de projet de test.
- Les travaux et les résultats figurent dans le [rapport de vérification](CHANTIERS-02-08-RAPPORT-FINAL.md). Les états et refus attendus sont dans le [guide de recette](RECETTE-UTILISATEUR.md). La [matrice](MATRICE-CONFORMITE-CDC.md) conserve 21 exigences partielles, dont 19 obligatoires.

**Prochaine action** · Raccorder les réserves de jalon aux tâches APQP et introduire une dépendance entre tâches du même projet avec contrôle des cycles. Poursuivre les écarts de la matrice avant toute déclaration de clôture globale.

## Reprise après d4f6ea9 · APQP 0049

Un prédécesseur direct par tâche, chaînage sans cycle, contrôle à la soumission et aux décisions. Réserves multiples par jalon via les tâches. Suite industrial-work réussie dans PGlite isolé.

**Prochaine action** · PDS, revue de la version de travail sans publication.

## Revue PDS 0050

Trois scénarios PDS passés, dont la décision à deux ingénieurs distincts, les contrôles de prévention au poste, l’approbation MSA et la perte de validité après étalonnage. La revue porte sur un instantané web et reste non publiable.

**Prochaine action** · Diffusion et suivi SPC, puis espace client PPAP.

## SPC 0051

27 tests SPC et messagerie réussis. Envoi groupé à l’évaluation quand le responsable est choisi. Reprise manuelle sur incident et nouvelle affectation sur alerte ouverte. Aucun envoi à une adresse réelle.

**Prochaine action** · Partage client nominatif PPAP et décisions.

## PPAP externe 0052

Six tests PPAP réussis. Le partage crée une copie privée et vérifiée du dossier signé. Code à usage unique transmis au seul destinataire, session limitée à une heure. Sans droit organisation ni effet sur le PSW. Le premier essai avec métadonnées seules a refusé le justificatif manquant. Le parcours positif utilise la pièce réelle isolée.

**Prochaine action** · AMDEC par famille et profil, assistant de mesures MSA.

## AMDEC 0053

Sept tests AMDEC réussis. Les familles sont sélectionnées à la création et conservées à la nouvelle version. Les bibliothèques sans famille restent générales. La visibilité du RPN est configurable, son calcul reste traçable.

**Prochaine action** · Assistant R&R et critères versionnés.

## Saisie R&R

Construction de la grille par pièces, opérateurs et répétitions, avec saisie JSON toujours disponible. Contrôle des cellules, libellés et dimensions côté serveur. Quatre tests réussis.

**Prochaine action** · Exigences et symboles client sur les décisions des modules consommateurs.

## 0054 · Exigences client

Les profils PPAP, PDS et SPC peuvent référencer une exigence exacte et les identifiants des classifications associées. Les versions de travail courantes sont signalées séparément. La lecture des catalogues complets exige un droit organisation. Les décisions vérifient le lien client–article. Les quatre suites ont passé 26 tests puis le test de conservation d’une version de profil a réussi. Migration appliquée sur bases isolées.

**Prochaine action** · Rattachements de gamme et versions autonomes du processus dans les échanges.

## Échanges de gamme et de processus

Le test industrial-technical-exchange réussit sur PGlite isolé avec réouverture du classeur. Le même fichier est reconnu de manière idempotente. Une autre demande de création portant sur un numéro déjà consommé est refusée.

**Prochaine action** · Contexte projet des preuves MSA et SPC, cohérence et impact.

## Preuves projet et applicabilité · 0055

26 tests réussis dans quatre suites isolées (référentiel, PDS, MSA, SPC). Les données historiques sans projet explicite restent attachées au projet initial. Les nouvelles études et les mesures réutilisant une référence portent le projet consommateur. Contrôle des périodes, de la cohérence PFMEA et de l’impact. D-14 inchangé.

**Prochaine action** · Décisions et journal du portail PPAP, puis campagne finale séquentielle incluant la restauration 0054–0055.

## Portail PPAP et piste d’audit

Les six tests PPAP passent. La déconnexion invalide la session en base et efface le cookie. Le test vérifie le refus des téléchargements et des décisions après sortie, la non-répétition des événements et la traçabilité d’une révocation. Le retour du client ne vaut pas approbation industrielle.

**Prochaine action** · Campagne générale, restauration, puis parcours métier Edge FR/EN pour AMD-01 et TRA-09.

## Campagne générale · restauration

Vitest, un seul worker, 47 fichiers, 195 réussites sur 196 au premier passage. Seule la comparaison du schéma historique attendait deux colonnes de moins. Ajout des attentes explicites process_family et project_id à NULL, sans retirer de champ historique. Rejeu des deux tests de restauration et d’échec transactionnel réussi. Les 196 cas sont passés en cumul.

**Prochaine action** · Terminer TypeScript, Biome, build isolé et parcours Edge, puis synchroniser le rapport et le guide.

## Recette Edge et retours de validation

Build isolé sur le jeu mega-02-prod-cloture-web-55. Imports et gel, planning avec prédécesseur, sept étapes AMDEC dans les deux langues, décision Qualité distincte, critère et revue PDS avec verrou mobile, rapports, SPC avec vérification avant clôture, archive et refus PPAP. Portail client FR/EN sur développement isolé avec boîte locale. TypeScript passe sur sept workspaces et Biome sur copie LF après deux ajustements. Correction des messages dynamiques, du statut d’action AMDEC et du diagnostic Ppk sans lecture SPC. Deux tests bilingues complémentaires réussis.

**Prochaine action** · Recompiler le web avec les libellés corrigés, vérifier le jeu manuel séparé puis synchroniser les documents finaux.

## Bilan de la campagne au code 59b4312

Reprise depuis 5a3ac48, puis 8ddfc3f (0054 et règles client), 185b41e (échanges), 56e6136 (0055 et preuves projet), ee7696e (clôture des sessions PPAP), f8d6765 (preuve de restauration), 59b4312 (retours FR/EN). Les onze lignes initialement partielles ont été traitées. Les documents distinguent les 39 mécanismes opérationnels, les deux modèles dépendant du client, le verrou mobile et les 14 exigences hors de la clôture.

Vitest a validé 198 cas distincts en cumul, dont les deux nouveaux contrôles de traduction. Le rapport détaille le rejeu ciblé de la migration. TypeScript passe sur sept workspaces, Biome sur 390 fichiers suivis en LF et le build de production a réussi. Les parcours Edge ont été exécutés en séquence, y compris la déconnexion et la révocation PPAP. Le jeu utilisateur a été rouvert avec 56 migrations, deux entreprises, huit connexions réussies, six mesures et un dossier vierge de signature. Le contrôle de démarrage attend explicitement le blocage du PSW avant la liaison de la pièce. Les serveurs de test sont arrêtés.

**Prochaine action** · Recette manuelle du guide et consignation des écarts constatés. Les limites documentaires AMD-07 et PPAP-04, le verrou PDS-05 et les validations industrielles restent explicites. Aucune publication et aucun chantier ultérieur engagé.
