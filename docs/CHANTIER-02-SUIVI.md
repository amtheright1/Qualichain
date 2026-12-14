# Chantier 02 — Suivi et reprise

Branche `feature/industrial-referential`. Point de départ `c628893`, avec les fondations du commit `927fd60`.

| Tranche | État | Dernier point stable et prochaine action |
| --- | --- | --- |
| 02-A | Livré | `879c244`. Diagnostic et délégation des équipes projet. |
| 02-B | Livré | `927fd60`. Migration 0026, identités et applicabilité. |
| 02-C | Livré techniquement | `c628893`. Reprise des rattachements cohérents et création des contextes hérités atomiques dans 0027. Les contextes ne créent aucune période. |
| 02-D | Partiel | `ad965d2`. Clients et fournisseurs, références tiers, familles, provenance d’achat/fabrication, exigences client versionnées. Les conventions sont consultables comme exigences, avec intégration aux modèles Core Tools à poursuivre. |
| 02-E | Livré pour la nomenclature canonique | `73ba442`. Versions figées, lignes éditables en brouillon, sous-ensembles figés, arborescence et remontée des usages. Le rapprochement des imports CSV historiques reste à traiter dans 02-I. |
| 02-F | Partiel | `c42d4e9`. Bibliothèque privée, versions, revue, liens et repères normalisés. Recette visuelle, analyse documentaire et accès contextuel depuis les fiches projet à compléter. |
| 02-G | Partiel | `b72b063`. Hiérarchie industrielle, catalogues de moyens, opérations, transitions relationnelles et duplication des versions figées. Éditeur graphique, QR Code et qualification assistée à poursuivre. |
| 02-H | Partiel | Modes de spécification, unités, sources versionnées et influences produit/processus. La version indépendante liée à une gamme et le classement par client restent à compléter. |
| 02-I | Partiel | Échange XLSX/CSV clients, fournisseurs et articles. Les imports des autres catégories et les exports PDF sont à compléter. |
| 02-J | Partiel | Mon travail, affectation projet, vérification facultative, approbation et historique. Notifications par e-mail et workflows multiniveaux à poursuivre. |
| 02-K | Partiel | Passeport article, usages par UUID, contrôles consultatifs, décisions et tâches. Réutilisation explicite d’une révision approuvée dans une AMDEC. Le traitement des autres types de changement reste à étendre. |
| 02-L | Recette locale exécutée | Jeu MEGA et organisation témoin, Playwright/Edge en développement et production isolée, contrôles généraux et rapports. Les fonctionnalités encore partielles sont détaillées dans le rapport final. |

## Sauvegarde et migration 0027

- Sauvegarde fermée `.data/backups/chantier-02-final-20261214-012111`, 1 568 empreintes vérifiées. Le dossier documentaire désigné était absent et la table des pièces jointes vide.
- Restauration `.data/chantier-02-final-recette`, migration jusqu’à 0027 et relance réussies. Empreintes identiques pour les lignes historiques contrôlées, dont 5 organisations, 11 utilisateurs, 3 sites, 2 projets, 1 article, 1 révision, 1 caractéristique et 151 événements d’audit.
- Vitest ciblé catalogue, référentiel et restauration historique, 5 tests. TypeScript web et Biome ciblé réussis.

## Migration 0028

- Relations et versions de nomenclatures explicites. Une ligne conserve le composant, sa révision si renseignée, la version figée du sous-ensemble si sélectionnée, la quantité décimale et l’unité. Le verrouillage du brouillon protège les modifications simultanées. Le gel d’une nomenclature est distinct de l’approbation produit.
- Migration et relance réussies sur la restauration. Les empreintes des tables anciennes contrôlées concordent. Deux tests d’intégration catalogue/nomenclature, TypeScript web et Biome ciblé réussis. Les tests incluent une arborescence multiniveau, un cycle indirect, l’isolation, la mutation concurrente et l’immutabilité.

## Migration 0029

- Bibliothèque indépendante des preuves APQP existantes. Les fichiers privés réutilisent le stockage existant. Taille, extension, signature et SHA-256 sont contrôlés. Les formats bureautiques et CAO sont servis en téléchargement. La validation des signatures ne constitue pas une analyse antivirus.
- Le PDF d’aperçu est une copie calculée avec les repères par version. Le fichier original est conservé. L’approbateur qualité est distinct de l’auteur et du soumetteur. Les liens, décisions et opérations sur les repères sont audités.
- Migration et relance réussies sur la restauration. Quatre tests ciblés et TypeScript web réussis. Biome ciblé signale deux suggestions de chaînage optionnel dans le service documentaire. La recette visuelle reste à vérifier.

## Migration 0030

- Les gammes ont un UUID et des versions propres, un site et une révision produit facultative. Les transitions relient des opérations réelles, avec variantes séquence, décision, parallèle et retouche. Une version figée peut être dupliquée en brouillon avec ses relations. Les opérations documentent l’emplacement, le temps de cycle et les références.
- Le registre MSA reste la source des instruments. La liaison garantit le site et l’état actif de l’instrument pour la nouvelle affectation. Elle ne constitue pas une qualification MSA. Les intégrations terrain et la publication PDS restent soumises à D-14.
- Migration et relance sur la restauration réussies. Cinq tests ciblés gamme/MSA réussis, TypeScript web et Biome ciblé réussis.

## Migration 0031

- Tolérances symétriques et asymétriques, limites simples, intervalle, valeur exacte, critères qualitatif et documentaire. Les limites calculées alimentent les champs existants utilisés par les modules. Les unités sont converties par facteur multiplicatif au sein de la même dimension et les sources documentaires pointent vers une version approuvée.
- Le successeur suit la chaîne existante de révision produit. Le test confirme deux UUID différents pour la même identité, avec les valeurs historiques intactes. Les influences relient les identités produit et processus au sein du même article.
- Migration et seconde exécution validées sur la restauration. Empreintes historiques identiques. Quatorze tests ciblés référentiel réussis.

## Migration 0032

- Import XLSX et CSV avec choix de la feuille, proposition de mapping, mapping manuel, aperçu, erreurs et sélection par ligne. Catégories clients, fournisseurs et articles. La mise à jour d’articles actifs vérifie la version lue au moment de l’aperçu. Les colonnes XLSX exportées restent du texte.
- Historique personnel avec confirmation transactionnelle, empreinte par importateur et résultat idempotent. Fichiers bruts écartés après le parsing. Test ciblé réussi sur un fichier Excel réel, un CSV, la plupart des rejets, l’isolation et le rollback d’une modification concurrente. TypeScript web et migration sur la copie réussis.

## Migration 0033

- « Mon travail » rassemble les tâches personnelles et les livrables APQP et actions AMDEC visibles. Un gestionnaire de projet affecte ses membres actifs disposant d’un accès APQP et sélectionne l’approbateur ainsi que le vérificateur facultatif. Chaque transition garde le motif, l’auteur et l’empreinte. Les décisions concernent la tâche.
- Le scénario ciblé couvre une décision distincte par rôle, l’accès direct, deux sites et tenants et les modifications concurrentes. Cinq tests ciblés avec APQP réussis.

## Migration 0034

- L’analyse compare deux spécifications successives et retrouve les références de l’ancienne version, dont les contextes APQP, causes AMDEC, lignes PDS, études MSA, mesures SPC, dossiers PPAP/FAI et paquets mobiles selon les accès effectifs. Les liens aux opérations et aux documents sont consultables depuis le passeport article.
- Les règles consultatives couvrent caractéristiques spéciales sans opération, contrôles PFMEA absents du PDS et état des moyens et études vérifiables. Les décisions de projet exigent un motif et peuvent créer une tâche, en une transaction auditée.
- Douze tests ciblés référentiel, migration historique, AMDEC et PDS réussis. Migration 0034 et relance validées sur la copie, empreintes inchangées. Les centres métier conservent leur porte de publication et leurs contrôles propres.

## Recette 02-L

- Jeu fictif reproductible dans `.data/mega-02-validation`. Serveur de développement sur `localhost:3117`. Comptes de recette, classeurs et pièces dans le dossier ignoré. L’instance `localhost:3001` utilise `.data/chantier-02-final-recette` et répond sur `/login`.
- Playwright avec Edge a vérifié les sept profils, l’isolement site/organisation, la soumission et l’approbation d’une tâche, l’import XLSX, l’anglais et le français et la conversion. Le PDF annoté a été servi par l’application et son repère a été vérifié sur l’image produite par Poppler.
- Pour la production, compte fictif créé par les services d’inscription, vérification, activation et configuration sur une base indépendante. L’application compilée a été testée dans Edge sur `localhost:3118` avec ce compte hors démo. Connexion, référentiel, espace de travail, export XLSX et refus anonyme vérifiés.
- Suite complète Vitest 43 fichiers et 174 tests. Six tests ciblés après les corrections de recette. TypeScript tous workspaces, Biome sur 339 fichiers et `pnpm build` réussis. Les 1 568 empreintes SHA-256 de la sauvegarde correspondent de nouveau à la source.
- Voir [le rapport final](CHANTIER-02-RAPPORT-FINAL.md) et [les étapes de recette](CHANTIER-02-RECETTE-UTILISATEUR.md).
