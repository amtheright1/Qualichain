# QualiChain — dossier de conception

Documentation de référence pour réaliser un SaaS web et mobile de digitalisation des Core Tools qualité. Le cahier des charges original est conservé dans `sources/CDC- Application web et mobile de digitalisation des Core Tools.pdf` ; sa transcription de travail est [`cahier_des_charges_core_tools.md`](cahier_des_charges_core_tools.md). L'index des identifiants et priorités est dans [`sources/EXIGENCES-ORIGINE.md`](sources/EXIGENCES-ORIGINE.md).

## Démonstration web indépendante

Depuis la racine, avec Node.js 22+ et pnpm 12.26.0, installer les dépendances avec `pnpm install --frozen-lockfile` puis lancer `node scripts/nexa.mjs`. Ouvrir [la connexion locale](http://localhost:3130/login). Consulter le [guide vidéo et les accès privés](docs/SCENARIO-DEMONSTRATION-WEB.md) et le [guide de recette et d’hébergement](docs/RECETTE-UTILISATEUR.md). Le jeu NEXA est indépendant de la base de développement.

## Démarrage rapide

Prérequis : Node.js ≥ 22 et pnpm 12.26.0. Aucun PostgreSQL ni Docker n'est requis en local : la base est PGlite, stockée dans `.data/pglite`.

```bash
pnpm install
pnpm db:migrate
pnpm db:seed
pnpm dev            # http://localhost:3000
```

Lors de la première création des comptes de démonstration, renseignez `DEMO_PASSWORD` dans votre fichier `.env` local ignoré par Git. Le seed conserve les mots de passe des comptes déjà créés. Voir le [guide du chantier Gouvernance](docs/CHANTIER-01-GOUVERNANCE.md).

Sous Windows, le script de démarrage accepte explicitement la base, le port, l’URL publique et le fournisseur de messagerie.

```powershell
.\scripts\dev-local.ps1 -DataDir '.data/pglite-plateforme-test' -Port 3001 -PublicUrl 'http://localhost:3001' -MailProvider local -LocalMailDir '.data/mail-plateforme-test'
```

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm dev:mobile     # coquille Expo
```

Toutes les données et tous les comptes sont fictifs. Aucun calcul, seuil ou formulaire affiché n'est normatif tant qu'il n'a pas été validé par le métier.

## Documents

- [`AGENTS.md`](AGENTS.md) : consignes à lire par l'agent IA avant toute modification.
- [`cahier_des_charges_core_tools.md`](cahier_des_charges_core_tools.md) : transcription de travail du cahier des charges.
- [`docs/PLAN-IMPLEMENTATION.md`](docs/PLAN-IMPLEMENTATION.md) : plan directeur, incréments et couverture des 56 exigences.
- [Architecture du chantier 02-B](docs/CHANTIER-02-B-ARCHITECTURE.md) et commande de recette sur une base isolée.
- [Interfaces du chantier 02-C](docs/CHANTIER-02-C-INTERFACES.md) et parcours de recette du référentiel.
- [`docs/PRD.md`](docs/PRD.md) : besoin produit, utilisateurs, périmètre et priorités.
- [`docs/TRD.md`](docs/TRD.md) : proposition technique, architecture, sécurité, offline et déploiement.
- [`docs/MODELE-DONNEES.md`](docs/MODELE-DONNEES.md) : concepts métier et diagramme de données.
- [`docs/DIAGRAMMES-UML.md`](docs/DIAGRAMMES-UML.md) : cas d'utilisation, composants, séquences, activités et états.
- [`docs/CRITERES-ACCEPTATION.md`](docs/CRITERES-ACCEPTATION.md) : critères vérifiables et couverture des exigences.
- [`docs/DECISIONS-ET-QUESTIONS.md`](docs/DECISIONS-ET-QUESTIONS.md) : décisions validées et questions encore ouvertes.
- [`sources/EXIGENCES-ORIGINE.md`](sources/EXIGENCES-ORIGINE.md) : inventaire des identifiants et priorités du cahier des charges.

## Statut des choix

Ce dossier traduit le cahier des charges en conception initiale. Les décisions techniques D-01 à D-09 ont été validées le 2026-12-07 (voir [`docs/DECISIONS-ET-QUESTIONS.md`](docs/DECISIONS-ET-QUESTIONS.md)) ; la cible couvre l'ensemble des exigences M, S et V2, livrées par incréments. Les standards AIAG, IATF, EN9100 et EN9102 sont des références métier : ne pas inventer leur contenu, leurs grilles ou leurs formulaires. Les règles exactes devront être fournies/validées par l'équipe et utilisées selon les droits applicables.

## Ordre de réalisation

Le plan directeur complet, la couverture des 56 exigences et les 21 étapes (0 à 20) sont dans [`docs/PLAN-IMPLEMENTATION.md`](docs/PLAN-IMPLEMENTATION.md). Principe : socle et référentiel, puis APQP, AMDEC, plan de surveillance, MSA et SPC, mobile hors ligne, PPAP/FAI, fonctions transverses, V2, puis durcissement et recette finale.

## Démarrage de l'agent

Depuis la racine du dépôt, demander à l'agent de lire `AGENTS.md`, le cahier des charges, le plan directeur, puis le PRD, le TRD, le modèle de données, les diagrammes UML et les critères d'acceptation. Il doit suivre les incréments du plan et signaler les questions bloquantes avant d'implémenter. Chaque fonctionnalité devra être reliée à un identifiant d'exigence et à des critères d'acceptation.
