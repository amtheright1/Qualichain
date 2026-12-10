# Décisions validées et questions ouvertes

**Dernière mise à jour :** 2026-12-09

Les décisions D-01 à D-09 sont validées. Les questions produit, métier et d'exploitation restent ouvertes ; elles doivent être tranchées ou explicitement mises en hypothèse avant les modules dépendants. Aucun détail normatif ne doit être inventé par l'agent.

## Décisions techniques validées

| ID | Décision validée | Précisions | Statut |
|---|---|---|---|
| **D-01** | Monolithe modulaire pour la V1, sans microservices | Un seul backend, une seule base, des modules à frontières explicites ; workers outbox et notifications séparés possibles | Validée le 2026-12-07 |
| **D-02** | Web Next.js, mobile Expo/React Native, TypeScript strict et monorepo pnpm | Commencer avec la configuration Expo la plus simple ; passer à un development build dès qu'une dépendance native l'exige | Validée le 2026-12-07 |
| **D-03** | PostgreSQL comme source de vérité ; Supabase accepté comme option pour le prototype | Règles métier indépendantes du fournisseur ; ORM choisi à l'incrément 1 | Validée le 2026-12-07 |
| **D-04** | SQLite mobile et synchronisation idempotente | UUID généré côté client ; gestion explicite des conflits ; aucune perte de charge utile | Validée le 2026-12-07 |
| **D-05** | Le serveur est l'autorité pour les permissions, la cohérence et les calculs officiels | Les résultats hors ligne sont provisoires jusqu'à la synchronisation | Validée le 2026-12-07 |
| **D-06** | Les révisions approuvées et les mesures brutes sont conservées sans écrasement | Toute correction est versionnée ou auditée ; une révision approuvée reste immuable | Validée le 2026-12-07 |
| **D-07** | Chaque calcul SPC/MSA référence la version des règles et paramètres appliqués | Les résultats restent recalculables et auditables | Validée le 2026-12-07 |
| **D-08** | Authentification par e-mail et mot de passe pour le prototype | Permissions vérifiées côté serveur ; SSO et MFA hors du premier incrément, sauf exigence contraire | Validée le 2026-12-07 |
| **D-09** | Périmètre cible complet : toutes les exigences M, S et V2 du cahier des charges | Aucune fonctionnalité retirée sans signalement et décision explicite ; livraison par incréments démontrables | Validée le 2026-12-07 |
| **D-10** | Approbation des révisions produit en incrément 3 | Un ingénieur qualité distinct de l’auteur de la dernière soumission approuve ; un seul événement applicatif, sans prétention de signature juridique | Validée le 2026-12-09 |
| **D-11** | Approbation AMDEC pour l'incrément 7 | Un ingénieur qualité distinct du dernier soumetteur approuve par événement applicatif audité ; une proposition NC acceptée par un relecteur humain distinct de son auteur crée une nouvelle révision brouillon, jamais approuvée automatiquement | Validée le 2026-12-09 |
| **D-12** | Exports AMDEC génériques en attente de modèles autorisés | PDF/XLSX génériques versionnés, explicitement non normatifs ; aucun modèle du manuel ou client supposé. Export uniquement de la révision AMDEC approuvée et téléchargement autorisé/audité | Validée le 2026-12-09 |
| **D-13** | Ordre et sortie des phases de plan de surveillance | Le tenant configure l'ordre des quatre phases et les critères de sortie ; aucune transition sans critères déclarés et vérifiés, sans ordre normatif supposé | Validée le 2026-12-09 |
| **D-14** | Publication PDS fail-closed avant MSA/postes | Brouillons, cohérence et aperçu d'impact seulement ; publication refusée tant que l'instrument, l'étalonnage, l'étude MSA et le poste ne sont pas vérifiables par leurs modules | Validée le 2026-12-09 |

### Précisions d'application

- **D-01** : un module ne lit ou n'écrit pas directement dans les tables privées d'un autre module ; il passe par un service métier ou un événement transactionnel.
- **D-02** : TypeScript strict, monorepo `pnpm`, packages partagés pour le domaine et la validation ; l'UI web/mobile n'est mutualisée que si le bénéfice est réel.
- **D-03** : les migrations SQL et les interfaces de repository restent dans le dépôt ; la RLS est une défense en profondeur, pas un remplacement des contrôles serveur.
- **D-04** : contrainte d'idempotence côté serveur, états `pending`, `synced`, `conflict`, `rejected`, conservation de la charge utile en conflit.
- **D-05** : le mobile ne soumet que des mesures brutes et des intentions ; il ne soumet pas de résultat SPC ou MSA officiel.
- **D-06** : l'immuabilité est garantie par l'API et par des contraintes ou triggers en base ; les approbations pointent sur la révision exacte.
- **D-07** : la version des règles, constantes, seuils et paramètres est enregistrée avec chaque évaluation.
- **D-08** : les mots de passe sont hachés correctement, les sessions sont révocables, les secrets ne sont jamais embarqués dans l'application mobile.
- **D-09** : le plan directeur et la couverture des 56 exigences figurent dans [`PLAN-IMPLEMENTATION.md`](PLAN-IMPLEMENTATION.md).
- **D-10** : portée limitée aux révisions produit en incrément 3 ; seul `quality_engineer` peut revoir/approuver et l'identité de l'approbateur doit différer de l'auteur de la dernière soumission. L'événement d'approbation applicatif n'a pas de valeur juridique affirmée ; les rôles et signatures des autres classes de document restent à décider avant leurs incréments.
- **D-11** : règle d'approbation applicative étendue à la seule AMDEC en incrément 7, sans signature juridique. Le refus de revue renvoie au brouillon ; l'acceptation d'une proposition NC clone la chaîne et les références canoniques dans une nouvelle version brouillon, soumise ensuite à une revue distincte.
- **D-12** : format générique de démonstration seulement ; modèles propriétaires/client, droits d'usage et fidélité normative à confirmer. Le PDF utilise une police WinAnsi : tout caractère hors de cette police est remplacé visiblement ; le XLSX conserve la chaîne textuelle.
- **D-13** : profil de phases versionné/immuable par tenant ; chaque phase dispose d'au moins un critère explicite. Les décisions de sortie sont des événements append-only avec motif ; une révocation ultérieure d'un critère annule l'éligibilité à la transition.
- **D-14** : les identifiants instrument, étude MSA, étalonnage et poste sont des contrats réservés sans assertion de validité ; aucun paquet mobile ou ETag publié à cet incrément.

## Questions produit / métier

1. Qui est le client pilote et quels profils utiliseront la démonstration ?
2. Quels types de projet sont à montrer en priorité : automobile, aéronautique ou modèle générique ?
3. Existe-t-il un fichier exemple de PFMEA, plan de surveillance et dossier PPAP à utiliser avec droits de partage ?
4. Quels modèles et grilles de cotation (sévérité, occurrence, détection, Action Priority) sont autorisés et quelle version du référentiel doit s'appliquer ?
5. Quelles règles client définissent les 18 éléments PPAP, niveaux 1 à 5 et PSW attendu ?
6. Quelle configuration représente une caractéristique spéciale CC, SC ou KC, et quels codes ou symboles client faut-il prendre en charge ?
7. Quelles unités, tolérances, limites de spécification et conventions d'arrondi sont utilisées ?
8. Qui peut rédiger, vérifier et approuver chaque classe de document ? Une ou plusieurs signatures sont-elles nécessaires ?
9. Quelle action atelier est obligatoire pour chaque type d'alarme et qui peut la clôturer ?
10. Comment établir le seuil « MSA inacceptable » et quelle procédure dérogatoire, si elle existe, est permise ?
11. Les photos et notes vocales peuvent-elles contenir des données personnelles ou informations client confidentielles ? Quelle durée de conservation ?
12. L'auditeur ou client externe se connecte-t-il par compte nominatif ? Comment le partage est-il accordé, expiré et révoqué ?

## Questions techniques / exploitation

1. Où héberger l'application et dans quelle région ? Les données doivent-elles rester dans un pays ou une région imposé ?
2. Le prototype doit-il être accessible publiquement, ou une démonstration locale suffit-elle ?
3. Avez-vous déjà un dépôt GitHub, une organisation ou propriétaire, une branche principale et un workflow de revue ?
4. ~~Quelle méthode de connexion est attendue ?~~ **Résolue par D-08** : e-mail et mot de passe pour le prototype ; SSO et MFA hors du premier incrément.
5. Quels systèmes externes sont visés à terme (ERP/MES, appareils métrologiques, e-mail, stockage) ? Existe-t-il une documentation d'API ?
6. Quels modèles de lecteurs ou instruments Bluetooth/USB doivent être testés et quelles données ou protocoles exposent-ils ?
7. Quels volumes approximatifs : utilisateurs, sites, projets, mesures par jour, pièces jointes et périodes d'archivage ?
8. Quelle politique de sauvegarde, reprise, export et suppression doit s'appliquer ?
9. Quelles versions minimales Android/iOS et quels modèles de tablettes durcies sont disponibles ?
10. Quelle stratégie de build et de distribution mobile pour la démonstration (simulateur, appareils, TestFlight, Play Internal Testing) ?

## Hypothèses temporaires si personne ne répond

- Utiliser des données fictives non confidentielles et aucun secret réel.
- Démontrer un seul parcours client, un site et quelques rôles distincts.
- Exclure l'intégration effective ERP/MES et instruments ; simuler ces échanges par des adaptateurs explicitement marqués démo.
- Garder les références réglementaires configurables et les calculs en attente de validation métier.
- Afficher les événements hors ligne comme « à synchroniser » et expliquer que la notification et le délai réseau attendent la reconnexion.
- Marquer toute donnée non validée par le métier comme **DÉMO — non normative**.
- **APQP incrément 4** : le chef de projet consigne la revue de jalon (la matrice des rôles lui attribue les jalons) en un événement applicatif ; les livrables de la phase sont figés comme checklist instantanée, sans seuil de complétion inventé. La valeur juridique et un éventuel quorum restent à valider.
- Le seul modèle livré à l'incrément 4 est `DEMO-GENERIC-5`, cinq phases et livrables placeholders non normatifs ; les contenus AIAG, AS9145 et client nécessitent des modèles fournis et autorisés.
- Pour APQP-03, le chef de projet consigne la décision de jalon (le cahier des charges lui attribue les jalons) en un événement applicatif ; un quorum ou une valeur juridique de signature n'est pas affirmé et reste à confirmer.
- **APQP incrément 5** : le score de risque est le produit déterministe probabilité × gravité, borné par l'échelle du profil de cotation du tenant. Aucune bande, aucun seuil ni libellé (faible/moyen/élevé) n'est fourni par défaut : le profil de démonstration `DEMO-RISK-5` (échelle 1–5, sans bande) est explicitement non normatif. Les métriques programme sont calculées à partir des lignes accessibles et acceptent une date de référence pour des tests déterministes.
- **Fichiers incrément 5** : stockage local privé sous `.data/attachments` (surchargeable par `ATTACHMENT_STORAGE_DIR`), 10 Mio maximum, liste d'extensions autorisées et contrôle des octets d'en-tête. Chaque import crée une version immuable ; un même nom logique n'écrase jamais la version précédente. Le téléchargement exige une URL signée HMAC de courte durée **et** une nouvelle vérification de session, permission et appartenance projet. Aucun antivirus n'est intégré au stockage local de démonstration ; ce contrôle reste à brancher avant un usage réel.
- **Nomenclature incrément 5** : l'import CSV accepte les colonnes `item_code`, `description`, `quantity`, `unit` et la colonne optionnelle `sequence`, dans la limite de 1000 lignes. Un code article déjà présent dans la révision provoque `bom_duplicate_item` sans écrasement ; l'insertion est transactionnelle.
