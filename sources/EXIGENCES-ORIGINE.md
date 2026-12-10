# Exigences du cahier des charges — inventaire source

**Projet :** Application web et mobile de digitalisation des Core Tools — RAMAQS Consulting, AU 2026–2027, Génie Industriel S7.  
**Priorités :** M = indispensable V1; S = souhaitée V1; V2 = version ultérieure. Cette transcription facilite l'indexation par un agent IA. Le PDF d'origine reste la référence.

## Contexte et objectifs cités

SaaS multi-entreprise pour digitaliser APQP, AMDEC, plan de surveillance, MSA, SPC, PPAP/FAI dans une base unique où chaque outil alimente le suivant. Les problèmes identifiés : divergences entre AMDEC/plan/instructions; saisie SPC sur papier; MSA non reliée aux instruments; assemblage manuel PPAP; traçabilité incomplète.

| Objectif mesurable à 12 mois du pilote | Cible |
|---|---|
| Ressaisie d'une même caractéristique | Une seule saisie |
| Écarts AMDEC / plan relevés en audit | 0 |
| Temps d'assemblage d'un PPAP niveau 3 | Réduction de 70 % |
| Caractéristiques spéciales suivies en temps réel | 100 % |
| Délai signal hors contrôle → réaction tracée | < 15 minutes |

## APQP

| ID | Exigence | Priorité |
|---|---|---|
| APQP-01 | Créer un projet depuis un modèle automobile AIAG, aéronautique AS9145 ou client | M |
| APQP-02 | Gérer les 5 phases, livrables, responsables, échéances et vue Gantt | M |
| APQP-03 | Revue de jalon avec checklist, décision go / go sous réserve / stop et signature | M |
| APQP-04 | Liste des caractéristiques spéciales CC, SC, KC et symboles client, reprise dans les modules | M |
| APQP-05 | Suivre risques projet et métriques de programme | S |
| APQP-06 | Importer nomenclature et plans PDF/DXF | S |

## AMDEC

| ID | Exigence | Priorité |
|---|---|---|
| AMD-01 | DFMEA/PFMEA selon les 7 étapes AIAG-VDA, vues structure/fonctions/chaînes de défaillance | M |
| AMD-02 | Décomposer procédé en étapes et éléments 4M synchronisés avec logigramme | M |
| AMD-03 | Coter S/O/D avec grilles paramétrables; calculer Action Priority; RPN optionnel | M |
| AMD-04 | Actions avec responsable, échéance, preuve et recotation après action | M |
| AMD-05 | Bibliothèques réutilisables de modes et causes, AMDEC génériques par famille de process | M |
| AMD-06 | Proposer une mise à jour après non-conformité ou réclamation liée | S |
| AMD-07 | Export Excel/PDF conforme au manuel et aux templates client | M |

## Plan de surveillance

| ID | Exigence | Priorité |
|---|---|---|
| PDS-01 | Générer le plan depuis les contrôles de prévention/détection de la PFMEA | M |
| PDS-02 | Gérer prototype, pré-lancement, production et Safe Launch avec critères de sortie | M |
| PDS-03 | Rendre moyen, échantillon, fréquence et plan de réaction obligatoires par ligne | M |
| PDS-04 | Relier moyen de mesure à son étude MSA et à son étalonnage | M |
| PDS-05 | Publier sur mobile les contrôles à réaliser par poste | M |

## MSA

| ID | Exigence | Priorité |
|---|---|---|
| MSA-01 | Parc instruments : identification, résolution, étalonnage, échéances et alertes | M |
| MSA-02 | Études R&R variables ANOVA et moyenne-étendue : %R&R, ndc, graphiques | M |
| MSA-03 | Études attributs : Kappa, accord avec référence | M |
| MSA-04 | Biais, linéarité, stabilité | S |
| MSA-05 | Bloquer l'usage en SPC si MSA inacceptable ou étalonnage échu | M |

## SPC

| ID | Exigence | Priorité |
|---|---|---|
| SPC-01 | Saisir mesures mobile, clavier ou instrument connecté | M |
| SPC-02 | Cartes X̄-R, X̄-S, I-MR, p, np, c, u et calcul des limites | M |
| SPC-03 | Règles de pilotage configurables Western Electric / Nelson | M |
| SPC-04 | Alertes temps réel mobile/e-mail et saisie obligatoire de réaction | M |
| SPC-05 | Cp, Cpk, Pp, Ppk, test de normalité et histogramme | M |
| SPC-06 | Annoter carte : outil, lot, réglage | S |

## PPAP et FAI

| ID | Exigence | Priorité |
|---|---|---|
| PPAP-01 | Assembler automatiquement les 18 éléments depuis les modules avec statut par élément | M |
| PPAP-02 | Choisir niveau de soumission 1 à 5 et appliquer les exigences client | M |
| PPAP-03 | Générer et signer PSW | M |
| PPAP-04 | Formulaires FAI EN9102 1 à 3 | S |
| PPAP-05 | Partager dossier avec client en espace sécurisé et suivre sa décision | S |
| PPAP-06 | Détecter déclencheurs de nouvelle soumission (process, site, fournisseur) | V2 |

## Transverse

| ID | Exigence | Priorité |
|---|---|---|
| TRA-01 | Référentiel unique : produits, process, étapes, caractéristiques, moyens, postes | M |
| TRA-02 | Cohérence continue : contrôle PFMEA absent du plan, moyen sans MSA, CC sans Ppk | M |
| TRA-03 | Toute modification affiche documents touchés et propose mise à jour | M |
| TRA-04 | Workflow rédaction/vérification/approbation, signature électronique | M |
| TRA-05 | Versions et piste d'audit complète : qui, quoi, quand, pourquoi | M |
| TRA-06 | Lien non-conformités/réclamations avec chaîne de défaillance | S |
| TRA-07 | Dashboards avancement APQP, actions AMDEC, alertes SPC, Cpk, statut PPAP | M |
| TRA-08 | Bibliothèque de modèles et grilles paramétrables par client donneur d'ordres | M |
| TRA-09 | Interface français/anglais; arabe V2 | M |
| TRA-10 | Assistant IA : suggestions modes/causes, incohérences, synthèses; validation humaine; V2 | V2 |
| TRA-11 | Formation, quiz et cas fil rouge pour sessions RAMAQS | V2 |

## Application mobile atelier

| ID | Exigence | Priorité |
|---|---|---|
| MOB-01 | Identifier poste et OF par QR code ou code-barres | M |
| MOB-02 | Afficher contrôles à réaliser issus du plan, fréquence et rappels | M |
| MOB-03 | Saisir mesures SPC et contrôles attributs; voir carte en direct | M |
| MOB-04 | Acquérir mesures Bluetooth/USB | S |
| MOB-05 | Signaler un point hors contrôle et guider le plan de réaction pas à pas | M |
| MOB-06 | Déclarer NC avec photo, annotation et note vocale | M |
| MOB-07 | Consulter instruction de travail et étalons visuels du poste | S |
| MOB-08 | Fonctionner hors ligne puis synchroniser sans perte ni doublon | M |
| MOB-09 | Notifier responsable atelier par push lors d'une alerte | M |
| MOB-10 | Grands boutons utilisables avec des gants | M |

## Règle de gestion clé

Un document approuvé n'est plus modifiable. Toute évolution crée une nouvelle version qui repasse par le workflow.

## Référentiels cités par le cahier des charges

AIAG APQP 3e éd.; AS9145; AIAG-VDA FMEA; AS13100; AIAG Control Plan 1re éd.; AIAG MSA 4e éd.; RM13003; AIAG SPC / AIAG & VDA SPC / RM13006; AIAG PPAP 4e éd.; EN9102. Cette liste indique les sources à consulter par des personnes autorisées; elle n'autorise pas la reproduction de contenu protégé et ne fournit pas les seuils/formules exacts.
