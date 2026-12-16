# Finalisation web · 16 décembre 2026

Branche `feature/web-finalization`. Sauvegarde locale `backup/web-20261216` (4084b7a) incluant le fichier généré next-env.d.ts. Base 5c04f21. Aucun commit distant à intégrer au départ. Les jeux existants restent hors essais.

## GOV-001 à 004 · CA-09/10

Filtrage des droits par périmètre, libellés métier, lecture organisationnelle explicite du référentiel et gestion du rôle d’un administrateur global. Droits distincts pour mesures, capabilité, instruments, étalonnage et partage externe. Les rôles personnalisés de préparation PPAP ne permettent plus de partager sans autorisation dédiée. Aucun compte modifié. Les contrôles de revue qualité restent indépendants.

Contrôles · 44 tests réussis, cinq suites (permissions, gouvernance, SPC, MSA, PPAP). Rendu et invitations à rejouer sur la nouvelle base.

Reprise · Rubriques de saisie, dashboard et scénario vidéo, puis revue visuelle, validation complète et publication.

## Référentiel et pilotage · TRA-01/07/09

Actions client et fournisseur distinctes, filtre de partenaire, pagination masquée sans résultat et effacement des filtres. Les droits de définition, d’édition et de catalogue sont distincts. Le dashboard calcule les taux par projet accessible sur les livrables et relie les tâches. Les alertes et Cpk utilisent la paire projet et caractéristique au lieu du seul code.

Contrôles · 5 tests ciblés sur cinq suites et TypeScript web réussis. Vérification navigateur à suivre.

Reprise · Générer NEXA sur base exclusive, vérifier les pourcentages et les parcours avant et après la refonte.

## Démonstration NEXA

Générateur et lanceur indépendants. Trois projets, deux sites, comptes et justifications fictives, fil industriel de la PFMEA au PPAP. Les réinitialisations créent un nouveau dossier et basculent uniquement le pointeur après succès.

Contrôles · Création isolée complète, deux réutilisations avec --prepare et TypeScript web. Aucun courriel externe.

Reprise · Captures avant/après, contrôle Edge des profils et guide vidéo, puis validation générale et publication.

## Interface web et TRA-07

Menu rétractable, icônes par outil, navigation clavier, focus et formulaires, tableaux et compteurs adaptatifs. Les mesures du portefeuille reposent sur les livrables. Rattachement de TRA-07 à la version web.

Contrôles · Captures locales avant et après de l’accueil entreprise, des partenaires et du référentiel. Edge développement à 1366 et 390 px sur ces pages, accueil public et connexion, zéro erreur console et aucune largeur excédentaire de page. Taux 100 %, 50 %, 10 % vérifiés.

Reprise · Recette des invitations et des écritures manuelles. Compléter les familles et emplacements puis la vérification des profils.

## Gouvernance en situation et annuaire industriel

Migration additive 0056 pour familles et emplacements. Renommage audité des familles, emplacements et ressources. Archivage motivé, verrou optimiste et refus si utilisé. Sélection active en PDS, gammes et import. Dialogue de création fermé après réussite.

Contrôles · Edge développement, NEXA TEST avec alias +, vérification et attente, activation plateforme, deux sites, rôle organisationnel, invitation acceptée, un client et trois fournisseurs, création article. Aucune erreur React observée. Catalogue, gammes, import, PDS et restauration historique réussis sur bases isolées. Après incident V8 en threads, reprise réussie en processus séparé à un worker. TypeScript web réussi.

Reprise · Recréer la démonstration autonome et rejouer les parcours en production. Contrôler la diffusion publique des chemins locaux et traiter les prérequis hébergeur.

## PostgreSQL et pièces privées · 0057

Opt-in QUALICHAIN_DB=postgres, TLS vérifié, migrations avec verrou de session et table privée pour les octets. Les deux workspaces utilisent la même résolution de Drizzle. Démo PostgreSQL sur une base dédiée vide nommée qualichain_nexa. Le mode local NEXA reste forcé sur PGlite.

Contrôles · PostgreSQL 17.12 local en TLS, 58 migrations, génération de deux organisations fictives, 13 comptes, 4 projets dont un témoin isolé et 4 fichiers privés. TypeScript sur sept workspaces et 12 tests ciblés réussis, dont restauration à 0057. Mise en ligne non effectuée.

Reprise · Vérifier le build et Edge sur les deux moteurs, finir les contrôles UI, la documentation et la publication sans chemin personnel.

## Portefeuille, administration et recette Edge

La plateforme partage le menu rétractable et le focus du web. Mon travail distingue tâches en cours et en retard. Le script verify-nexa vérifie les profils, les aperçus de progression, les identifiants de preuves, la non-publication au poste, les exports et l’isolation. La dernière génération désigne explicitement les chefs via un rôle projet et rapproche les libellés des lots SPC et du PDS.

Contrôles · Build de production en un worker, Edge PostgreSQL sur dix profils en plusieurs passages, 1366, 820 et 390 px. ZIP, PDF et Excel contrôlés. Imports CSV sur révision et gamme brouillons sans écrasement de la version figée. Tâche visible au planning et mesure importée. Nouvelle génération PGlite et réutilisation réussies après corrections des codes.

Reprise · Suite Vitest à un worker en cours. Rejouer verify-nexa complet sur la génération locale, compiler la dernière interface, vérifier la branche publiable puis créer la PR.

## Recette générale et préparation de la publication

Le dossier vidéo est distinct de la copie d’écriture. Le guide contient les parcours de 4 min 20 et 12 min 30, les comptes par fonction, le contrôle Edge et le lien vers la procédure HTTPS. Les 55 commits de travail et leur arborescence finale sont conservés. La branche backup/web-raw-20261216 garde les références locales initiales. Dans la copie de publication, 22 versions du guide ont été nettoyées d’un chemin utilisateur. Le dépôt distant existant est public.

Contrôles · 201 tests réussis dans 50 fichiers en 296,96 s, sans relâcher les délais Vitest. Sept workspaces TypeScript et build Next de production réussis. Un nouvel essai Edge après désignation des responsables a signalé un manque de droits du rôle de démonstration. Correction des seules autorisations du rôle fictif.

Reprise · Génération corrigée validée par le script de vérification complet. Les dix sessions Edge sur PGlite passent avec diagnostics vides, y compris les refus 403/404, le ZIP contenant le relevé du lot et les exports dans les deux langues. Terminer les écritures complémentaires sur la copie, Biome et l’historique avant publication.

## Intégration web et préparation HTTPS

La [PR nº 2](https://github.com/amtheright1/Qualichain/pull/2) a intégré les 58 commits d’écart, dont les deux commits de gouvernance. Le commit de fusion `c107d46` est identique à la version testée `ce04fc8` pour tous les fichiers. Sauvegarde complète Git vérifiée hors publication. Le fichier Next généré reste local. Retrait du rapport de reprise du 14 décembre, remplacé par le rapport final et la matrice.

Contrôles · CI GitHub réussie sur la PR, Biome local sur 398 fichiers, Edge sur une copie jetable pour les deux projets et leurs responsables, la revue MSA, la DFMEA bilingue, la soumission et l’acceptation PDS par deux profils avec publication mobile bloquée, la création et la signature applicative PPAP, les 18 rubriques et le relevé vérifié dans le ZIP. Trois tests ciblés sur la configuration hébergée et TLS, Biome et TypeScript du paquet de données réussis. Sur un PostgreSQL TLS local vierge, deux démarrages consécutifs ont laissé 58 migrations, zéro compte, zéro entreprise et zéro pièce. Le seed a été refusé et les compteurs sont restés à zéro.

Reprise · [Démarrage et mises à jour HTTPS](RECETTE-UTILISATEUR.md#héberger-qualichain-en-https-depuis-main). Réserver une base et des accès distincts par environnement. Les tests locaux ne prouvent ni la livraison réelle des courriels ni le fonctionnement du site public.
