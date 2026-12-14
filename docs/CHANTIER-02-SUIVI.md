# Chantier 02 — Suivi et reprise

Branche `feature/industrial-referential`. Point de départ `c628893`, avec les fondations du commit `927fd60`.

| Tranche | État | Dernier point stable et prochaine action |
| --- | --- | --- |
| 02-A | Livré | `879c244`. Diagnostic et délégation des équipes projet. |
| 02-B | Livré | `927fd60`. Migration 0026, identités et applicabilité. |
| 02-C | Livré techniquement | `c628893`. Reprise des rattachements cohérents et création des contextes hérités atomiques dans 0027. Les contextes ne créent aucune période. |
| 02-D | Partiel | Clients et fournisseurs, références tiers, familles, provenance d’achat/fabrication, exigences client versionnées. Les conventions sont consultables comme exigences, avec intégration aux modèles Core Tools à poursuivre. |
| 02-E | En cours | Introduire les versions de nomenclatures et leurs lignes à révision exacte. |
| 02-F | À faire | Réutiliser le stockage privé pour la bibliothèque documentaire. |
| 02-G | À faire | Rattacher gammes, opérations et ressources industrielles. |
| 02-H | À faire | Enrichir les spécifications avec conservation des preuves. |
| 02-I | À faire | Importer avec aperçu et validation, exporter selon les permissions. |
| 02-J | À faire | Étendre les tâches et workflows. |
| 02-K | À faire | Relier les usages et calculer les impacts. |
| 02-L | À faire | Recette générale, documentation et vérification de la copie migrée. |

## Sauvegarde et migration 0027

- Sauvegarde fermée `.data/backups/chantier-02-final-20261214-012111`, 1 568 empreintes vérifiées. Le dossier documentaire désigné était absent et la table des pièces jointes vide.
- Restauration `.data/chantier-02-final-recette`, migration jusqu’à 0027 et relance réussies. Empreintes identiques pour les lignes historiques contrôlées, dont 5 organisations, 11 utilisateurs, 3 sites, 2 projets, 1 article, 1 révision, 1 caractéristique et 151 événements d’audit.
- Vitest ciblé catalogue, référentiel et restauration historique, 5 tests. TypeScript web et Biome ciblé réussis.
