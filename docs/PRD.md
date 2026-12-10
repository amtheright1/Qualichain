# PRD — QualiChain

**Version :** 0.2 — cible complète M, S et V2  
**Source :** cahier des charges « Application web et mobile de digitalisation des Core Tools », année universitaire 2026–2027.  
**Statut :** périmètre cible validé le 2026-12-07 ; questions métier et d'exploitation encore ouvertes.

## 1. Résumé

QualiChain est un SaaS multi-entreprise, accessible sur le Web et sur mobile, destiné à relier les données des six Core Tools qualité : APQP, AMDEC, plan de surveillance, MSA, SPC et PPAP/FAI. Le produit doit réduire la ressaisie et maintenir la cohérence des documents tout au long du cycle de vie d'un projet industriel. L'application mobile permet aux opérateurs d'exécuter les contrôles au poste, y compris en l'absence de réseau.

## 2. Problème et opportunité

Aujourd'hui, les PME industrielles gèrent les outils dans des fichiers séparés. Une même caractéristique est ressaisie plusieurs fois; les AMDEC, plans de surveillance et instructions divergent; les mesures SPC restent sur papier; les études MSA sont mal reliées aux instruments; le dossier PPAP est assemblé à la main et la piste d'audit est incomplète. QualiChain crée un référentiel partagé et matérialise les dépendances entre ces outils.

## 3. Objectifs et indicateurs

Les cibles ci-dessous proviennent du cahier des charges et sont visées à 12 mois après mise en service pilote. Elles ne constituent pas encore des garanties de service.

| Objectif | Indicateur | Cible |
|---|---|---|
| Supprimer les ressaisies | Nombre de saisies d'une caractéristique | Une seule |
| Fiabiliser la cohérence | Écarts AMDEC / plan de surveillance détectés en audit | 0 |
| Accélérer le PPAP | Temps de constitution d'un dossier niveau 3 | Réduction de 70 % |
| Exploiter la SPC | Caractéristiques spéciales suivies en temps réel | 100 % |
| Réagir plus vite | Délai entre signal hors contrôle et réaction tracée | < 15 minutes |

## 4. Utilisateurs et rôles

Un utilisateur possède des droits selon l'entreprise, le site et, le cas échéant, le projet. La matrice exacte des permissions reste à confirmer.

| Profil | Besoins principaux |
|---|---|
| Administrateur client | Configurer entreprise, sites, utilisateurs, rôles et grilles autorisées |
| Chef de projet | Créer projet APQP, jalons, affectations, échéances et revues |
| Ingénieur qualité | Gérer AMDEC, plan, MSA, PPAP; vérifier et approuver les documents |
| Méthodes | Définir logigramme, opérations, éléments 4M et instructions |
| Opérateur / contrôleur | Voir les contrôles du poste, saisir mesures et écarts sur mobile |
| Responsable atelier | Recevoir les alertes et confirmer les réactions/actions |
| Auditeur / client | Consulter un projet ou un dossier PPAP partagé en lecture seule |
| Consultant | Accéder à plusieurs clients selon mandat et droits accordés |

## 5. Périmètre

La cible validée le 2026-12-07 couvre **toutes les exigences M, S et V2** du cahier des charges. Les sous-sections ci-dessous conservent la priorisation d'origine pour l'ordre de livraison, mais aucune fonctionnalité n'est retirée du périmètre final. Le séquencement est défini dans [`PLAN-IMPLEMENTATION.md`](PLAN-IMPLEMENTATION.md).

### V1 — exigences indispensables (M)

- **APQP :** création depuis un modèle; 5 phases, livrables, responsables, échéances et Gantt; revues de jalon go/go sous réserve/stop avec signature; caractéristiques spéciales CC/SC/KC.
- **AMDEC :** DFMEA/PFMEA selon le processus en 7 étapes; structure/fonctions/défaillances; étapes et éléments 4M reliés au logigramme; cotations configurables S/O/D, Action Priority et RPN optionnel; suivi des actions et bibliothèques réutilisables; exports client.
- **Plan de surveillance :** génération depuis les contrôles PFMEA; phases prototype, pré-lancement, production et Safe Launch; ligne avec moyen, échantillon, fréquence et réaction; liens MSA/étalonnage; publication des contrôles sur mobile.
- **MSA :** parc et échéances instruments; études R&R variables ANOVA et moyenne-étendue; études attributs Kappa/accord; empêcher la SPC quand étude inacceptable ou étalonnage expiré.
- **SPC :** mesures mobile/clavier; cartes X̄-R, X̄-S, I-MR, p, np, c et u; règles de pilotage; alertes et réaction documentée; Cp/Cpk/Pp/Ppk, normalité et histogramme.
- **PPAP :** suivi des 18 éléments selon niveau et exigences client; statut, PSW généré et signature.
- **Transverse :** référentiel unique; détection des incohérences; analyse d'impact; workflow rédaction/vérification/approbation; versionnement et audit; tableaux de bord; modèles/grilles configurables; français/anglais.
- **Mobile :** identification du poste/OF par QR ou code-barres; contrôles issus du plan; saisie SPC et attributs; réaction guidée; déclaration d'écart avec photo/note vocale; mode hors ligne sans perte ni doublon; notification du responsable; grands boutons utilisables avec gants.

### S — exigences souhaitées, intégrées à la cible

Suivi de risques et métriques APQP; import nomenclature/plans; proposition de mise à jour AMDEC après non-conformité; MSA biais/linéarité/stabilité; annotations de carte; acquisition instruments Bluetooth/USB; instructions de travail/étalons visuels; FAI EN9102; partage sécurisé PPAP et retour client. Ces exigences sont livrées après les M, sans retrait du périmètre final.

### V2 — intégrées à la cible

Détection automatique et suggestions IA; interface arabe; formation/quiz; détection des déclencheurs de nouvelle soumission PPAP. Ces exigences restent planifiées dans les incréments finaux.

### Hors périmètre

MES, paie et comptabilité. Le cahier des charges mentionne des interfaces possibles, mais leurs systèmes, contrats d'API et données ne sont pas spécifiés.

## 6. Parcours principal

1. Le chef de projet crée un projet et sélectionne un modèle automobile, aéronautique ou client.
2. Il définit les produits, opérations, étapes et caractéristiques; une caractéristique possède un identifiant stable et ses symboles client.
3. L'ingénieur méthodes/qualité relie les étapes du procédé aux fonctions, défaillances, causes, contrôles et actions PFMEA.
4. Les contrôles préventifs/détectifs alimentent les lignes du plan de surveillance; les instruments sont reliés à une MSA et à un étalonnage valide.
5. L'opérateur scanne poste/OF, reçoit les contrôles attendus et saisit ses mesures, en ligne ou hors ligne.
6. Le moteur SPC évalue les règles configurées; en cas de signal, il crée une alerte et guide la réaction sans effacer la mesure d'origine.
7. Les données alimentent le tableau de bord et les éléments du PPAP; les documents suivent le workflow d'approbation et sont versionnés.

## 7. Règles métier structurantes

- Une caractéristique est définie une fois dans le référentiel produit/process et référencée dans les modules.
- Toute propagation doit conserver la provenance (source, date/version et lien vers le document amont).
- Une modification affiche les objets/documentations impactés et ouvre une proposition de mise à jour; elle ne modifie pas silencieusement un document approuvé.
- Un document approuvé est immuable. Toute évolution crée une nouvelle version en état brouillon, qui repasse par vérification et approbation.
- Une mesure est associée au projet/site, poste, OF/lot si connu, caractéristique, moyen, utilisateur, horodatage et source (saisie/import/instrument).
- Une alerte hors contrôle déclenche une réaction tracée. Si l'appareil est hors réseau, la réaction et la notification sont mises en attente locale; les exigences de délai s'appliquent lorsque la connectivité permet la transmission.
- Un instrument expiré ou une MSA non acceptable ne doit pas servir à une nouvelle saisie SPC, sauf dérogation autorisée et auditée si le métier l'approuve.
- Toute proposition IA est clairement marquée comme proposition et exige une validation humaine.

## 8. Hypothèses et limites

- Première langue française; libellés et données prêtes à l'internationalisation français/anglais.
- Une caractéristique a une unité, une tolérance et une classification déterminées dans un contexte/version; champs exacts à confirmer.
- Les formules, limites de contrôle, seuils de capabilité, règles de normalité, grilles d'Action Priority et éléments PPAP doivent venir de références métier licenciées/validées. Ce document ne les reconstitue pas.
- La signature électronique est un événement applicatif avec identité, intention, document/version et horodatage. Sa valeur juridique et les exigences d'identification/conservation doivent être validées avant d'affirmer une conformité réglementaire.

## 9. Critères de succès produit

Les scénarios vérifiables figurent dans `CRITERES-ACCEPTATION.md`. La V1 n'est considérée comme prête que si les parcours critiques, permissions, cohérence, versionnement et synchronisation mobile répondent aux critères acceptés par le commanditaire. La cible complète est atteinte lorsque les 56 exigences M, S et V2 et les critères CA-01 à CA-10 sont vérifiés.
