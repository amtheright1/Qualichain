# Guide de recette QualiChain

Effectuer les essais sur une base isolée. La [recette du chantier 02](CHANTIER-02-RECETTE-UTILISATEUR.md) décrit les comptes fictifs, les commandes de démarrage et les pièces locales. Les versions et contrôles métier examinés pendant la reprise figurent dans le [suivi de développement](SUIVI-DEVELOPPEMENT.md).

## Référentiel et préparation APQP

1. Se connecter avec l’administration de l’entreprise fictive. Ouvrir le référentiel et vérifier le nom complet de l’organisation et la distinction entre processus 4M et gammes. Comparer les compteurs aux listes avant puis après la sélection d’un site ou d’un projet.
2. Depuis « Importation et exportation », importer d’abord une famille racine, puis une famille enfant qui référence son code. Vérifier l’aperçu et confirmer uniquement les lignes valides. Importer un moyen avec le code exact d’un site actif. Tenter à nouveau avec le code d’un site étranger ou archivé et vérifier que la ligne reste exclue. Vérifier le catalogue XLSX et PDF depuis l’administration et le refus avec un compte hors périmètre.
3. Ouvrir une gamme figée. Contrôler les opérations, leurs numéros et les transitions. Créer un successeur, sélectionner une opération de départ et une destination, puis ajouter ou retirer une transition. Revenir à la version figée pour vérifier son intégrité.
4. Dans une fiche client, enregistrer une classification spécifique avec une classe canonique et, si nécessaire, une version exacte d’exigence. Créer la version suivante. Vérifier l’ancienne version et tenter de choisir l’exigence d’un autre client.
5. Dans APQP, choisir « Préparer un projet ». Enregistrer d’abord le nom. Le projet préparé apparaît dans la liste personnelle des brouillons. Ajouter le code, un site actif et un modèle, enregistrer, puis créer le projet. Vérifier l’apparition du projet et de ses phases dans le site choisi. Avec un autre compte, vérifier que l’ancien lien du brouillon est refusé.

## Étapes métier suivantes

La recette globale par module suivra les [critères d’acceptation](CRITERES-ACCEPTATION.md). Tester en priorité le cloisonnement entreprise et site, la séparation des approbateurs et auteurs, la conservation des révisions exactes et les liaisons entre documents et caractéristiques. Les référentiels normatifs, jeux métrologiques et modèles client sont détaillés dans les [questions ouvertes](DECISIONS-ET-QUESTIONS.md).
