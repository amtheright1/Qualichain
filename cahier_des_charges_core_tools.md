# Cahier des charges : Application web et mobile de digitalisation des Core Tools

* **Établissement :** ENSAK (École Nationale des Sciences Appliquées - Kénitra)
* **Auteur :** Abdelmajid El Ouadi
* **Année Universitaire :** 2026 – 2027
* **Filière :** Génie Industriel - S7
* **Commanditaire :** RAMAQS Consulting

---

## Introduction

**RAMAQS Consulting** souhaite développer une application web et mobile qui digitalise les six Core Tools (**APQP, AMDEC, plan de surveillance, MSA, SPC, PPAP**) dans une base de données unique, où chaque outil alimente automatiquement le suivant.

---

## 1. Contexte, enjeux et objectifs

Dans la plupart des PME industrielles, les Core Tools sont gérés dans des fichiers Excel séparés. Une même caractéristique est donc ressaisie quatre à six fois, et les écarts entre documents sont la première source de non-conformités en audit **IATF 16949** ou **EN9100**. L'application doit rendre ces outils cohérents par construction.

### Constats à l'origine du projet
* AMDEC, plan de surveillance et instructions de travail divergent après quelques mois ;
* Les données SPC sont saisies sur papier, puis ressaisies, ou jamais exploitées ;
* Les études MSA ne sont pas reliées aux moyens de mesure du plan de surveillance ;
* Le dossier PPAP est assemblé à la main en fin de projet, au prix de semaines de travail ;
* La traçabilité des modifications (qui, quand, pourquoi) est incomplète.

### Objectifs mesurables (à 12 mois après la mise en service chez un client pilote)

| Objectif | Indicateur | Cible |
| :--- | :--- | :--- |
| **Supprimer les ressaisies** | Nombre de saisies d'une même caractéristique | 1 seule |
| **Fiabiliser la cohérence** | Écarts AMDEC / plan de surveillance détectés en audit | 0 |
| **Accélérer le PPAP** | Temps de constitution d'un dossier de niveau 3 | -70% |
| **Exploiter la SPC** | Part des caractéristiques spéciales suivies en temps réel | 100% |
| **Réagir plus vite** | Délai entre un signal hors contrôle et la réaction tracée | < 15 minutes |

> **Modèle visé :** Une solution SaaS multi-entreprise.

---

## 2. Périmètre, utilisateurs et rôles

Le périmètre couvre **six modules métier**, une **couche transverse** et une **application mobile d'atelier**. 
*Sont hors périmètre : la gestion de production (MES), la paie et la comptabilité, qui sont seulement interfacées.*

### Modules métier

| Module | Rôle dans l'application | Référentiel |
| :--- | :--- | :--- |
| **APQP** | Projets, phases, jalons, livrables, caractéristiques spéciales | AIAG APQP 3e éd. ; AS9145 |
| **AMDEC** | DFMEA et PFMEA en 7 étapes, Action Priority | Manuel AIAG-VDA FMEA ; AS13100 |
| **Plan de surveillance** | Généré depuis la PFMEA ; prototype, pré-lancement, production, Safe Launch | AIAG Control Plan 1re éd. |
| **MSA** | Parc d'instruments, études R&R (ANOVA, moyenne-étendue), Kappa, biais, linéarité | AIAG MSA 4e éd. ; RM13003 |
| **SPC** | Saisie, cartes de contrôle, alertes, capabilité | AIAG SPC ; AIAG & VDA SPC ; RM13006 |
| **PPAP / FAI** | Dossier des 18 éléments, PSW, FAI EN9102 | AIAG PPAP 4e éd. ; EN9102 |

### Utilisateurs et droits
Chaque utilisateur reçoit un rôle par site et par projet.

| Rôle | Principaux droits |
| :--- | :--- |
| **Administrateur client** | Paramétrage de l'entreprise, des sites, des utilisateurs et des grilles de cotation |
| **Chef de projet** | Création des projets APQP, jalons, affectation des livrables |
| **Ingénieur qualité** | AMDEC, plan de surveillance, MSA, PPAP ; validation des documents |
| **Méthodes** | Logigramme, étapes, instructions de travail |
| **Opérateur / contrôleur** | Saisie SPC et contrôles sur mobile, déclaration des écarts |
| **Responsable atelier** | Réception des alertes, validation des réactions |
| **Auditeur / client (lecture)** | Consultation d'un projet ou d'un dossier PPAP partagé |
| **Consultant** | Accès multi-clients, modèles et bibliothèques |

---

## 3. Exigences fonctionnelles par module

Chaque exigence porte un identifiant et une priorité :
* $M$ = Indispensable à la version 1
* $S$ = Souhaitée en version 1
* $V2$ = Version ultérieure

### 3.1 APQP

| ID | Exigence | Priorité |
| :--- | :--- | :---: |
| **APQP-01** | Créer un projet à partir d'un modèle (automobile AIAG, aéronautique AS9145, modèle client) | $M$ |
| **APQP-02** | Gérer les 5 phases, les livrables, les responsables et les échéances (vue Gantt) | $M$ |
| **APQP-03** | Conduire les revues de jalons avec check-list, décision (go / go sous réserve / stop) et signature | $M$ |
| **APQP-04** | Tenir la liste des caractéristiques spéciales (CC, SC, KC) avec symboles client, reprise dans tous les modules | $M$ |
| **APQP-05** | Suivre les risques projet et les métriques de programme | $S$ |
| **APQP-06** | Importer la nomenclature et les plans (PDF, DXF) liés au produit | $S$ |

### 3.2 AMDEC

| ID | Exigence | Priorité |
| :--- | :--- | :---: |
| **AMD-01** | Construire la DFMEA et la PFMEA selon les 7 étapes AIAG-VDA, avec les vues structure, fonctions et chaînes de défaillance | $M$ |
| **AMD-02** | Décomposer le process en étapes et éléments de travail 4M, synchronisés avec le logigramme | $M$ |
| **AMD-03** | Coter S, O et D avec des grilles paramétrables, et calculer automatiquement l'Action Priority ; RPN disponible en option | $M$ |
| **AMD-04** | Suivre les actions (responsable, échéance, preuve) et recoter après action | $M$ |
| **AMD-05** | Constituer des bibliothèques de modes et de causes réutilisables (AMDEC génériques par famille de process) | $M$ |
| **AMD-06** | Proposer une mise à jour de l'AMDEC à chaque non-conformité ou réclamation liée | $S$ |
| **AMD-07** | Exporter aux formats Excel et PDF du manuel, et aux templates imposés par le client | $M$ |

### 3.3 Plan de surveillance

| ID | Exigence | Priorité |
| :--- | :--- | :---: |
| **PDS-01** | Générer le plan depuis les contrôles de prévention et de détection de la PFMEA | $M$ |
| **PDS-02** | Gérer les plans prototype, pré-lancement, production et Safe Launch, avec critères de sortie | $M$ |
| **PDS-03** | Rendre obligatoires, pour chaque ligne, le moyen de mesure, l'échantillon, la fréquence et le plan de réaction | $M$ |
| **PDS-04** | Lier chaque moyen de mesure à son étude MSA et à son étalonnage | $M$ |
| **PDS-05** | Publier vers le mobile les contrôles à réaliser par poste | $M$ |

### 3.4 MSA

| ID | Exigence | Priorité |
| :--- | :--- | :---: |
| **MSA-01** | Gérer le parc d'instruments : identification, résolution, étalonnage, échéances, alertes | $M$ |
| **MSA-02** | Réaliser des études R&R aux variables (ANOVA et moyenne-étendue) : %R&R, ndc, graphiques | $M$ |
| **MSA-03** | Réaliser des études aux attributs (Kappa, accord avec la référence) | $M$ |
| **MSA-04** | Étudier biais, linéarité et stabilité | $S$ |
| **MSA-05** | Bloquer l'usage en SPC d'un instrument dont la MSA est inacceptable ou l'étalonnage échu | $M$ |

### 3.5 SPC

| ID | Exigence | Priorité |
| :--- | :--- | :---: |
| **SPC-01** | Saisir les mesures sur mobile, au clavier ou par instrument connecté | $M$ |
| **SPC-02** | Tracer les cartes $\bar{X}-R$, $\bar{X}-S$, $I-MR$, $p$, $np$, $c$ et $u$, avec calcul des limites | $M$ |
| **SPC-03** | Appliquer les règles de pilotage paramétrables (Western Electric / Nelson) | $M$ |
| **SPC-04** | Alerter en temps réel (mobile, e-mail) et imposer la saisie de la réaction | $M$ |
| **SPC-05** | Calculer $C_p$, $C_{pk}$, $P_p$, $P_{pk}$, avec test de normalité et histogramme | $M$ |
| **SPC-06** | Annoter la carte (changement d'outil, de lot, de réglage) | $S$ |

### 3.6 PPAP et FAI

| ID | Exigence | Priorité |
| :--- | :--- | :---: |
| **PPAP-01** | Assembler automatiquement les 18 éléments à partir des modules, avec statut par élément | $M$ |
| **PPAP-02** | Choisir le niveau de soumission (1 à 5) et appliquer les exigences spécifiques du client | $M$ |
| **PPAP-03** | Générer et signer le PSW | $M$ |
| **PPAP-04** | Produire les formulaires de FAI EN9102 (formulaires 1 à 3) | $S$ |
| **PPAP-05** | Partager le dossier avec le client sur un espace sécurisé, et suivre sa décision | $S$ |
| **PPAP-06** | Détecter les déclencheurs d'une nouvelle soumission (modification de process, de site, de fournisseur) | $V2$ |

---

## 4. Fonctions transverses

La valeur de l'application tient à la chaîne de données : une caractéristique créée dans l'APQP se propage à l'AMDEC, au plan de surveillance, à la SPC et au PPAP, sans ressaisie.

| ID | Exigence | Priorité |
| :--- | :--- | :---: |
| **TRA-01** | Référentiel unique : produits, process, étapes, caractéristiques, moyens, postes | $M$ |
| **TRA-02** | Moteur de cohérence : signaler en continu les écarts (contrôle de la PFMEA absent du plan, moyen sans MSA, CC sans $P_{pk}$) | $M$ |
| **TRA-03** | Analyse d'impact : toute modification affiche les documents touchés et propose leur mise à jour | $M$ |
| **TRA-04** | Workflow de rédaction, vérification et approbation, avec signature électronique | $M$ |
| **TRA-05** | Gestion des versions et piste d'audit complète (qui, quoi, quand, pourquoi) | $M$ |
| **TRA-06** | Lien avec les non-conformités et réclamations : import ou saisie, rattachement à une chaîne de défaillance | $S$ |
| **TRA-07** | Tableaux de bord : avancement APQP, actions AMDEC ouvertes, alertes SPC, $C_{pk}$ par caractéristique, statut PPAP | $M$ |
| **TRA-08** | Bibliothèque de modèles et de grilles paramétrables par client donneur d'ordres | $M$ |
| **TRA-09** | Interface en français et en anglais ; arabe en version 2 | $M$ |
| **TRA-10** | Assistant IA : suggestions de modes et de causes, détection d'incohérences, rédaction de synthèses ; toute proposition est validée par un humain | $V2$ |
| **TRA-11** | Module formation : quiz et cas fil rouge pour les sessions RAMAQS | $V2$ |

> **Règle de gestion clé :** Un document approuvé n'est plus modifiable : toute évolution crée une nouvelle version, qui repasse par le workflow.

---

## 5. Application mobile d'atelier

L'application mobile sert l'opérateur et le responsable d'atelier au poste de travail. Elle tourne sur **Android** (tablettes et smartphones durcis) et sur **iOS**, et doit fonctionner **sans réseau**.

| ID | Exigence | Priorité |
| :--- | :--- | :---: |
| **MOB-01** | Identifier le poste et l'ordre de fabrication par QR code ou code-barres | $M$ |
| **MOB-02** | Afficher les contrôles à réaliser, issus du plan de surveillance, avec fréquence et rappel | $M$ |
| **MOB-03** | Saisir les mesures SPC et les contrôles attributs ; voir la carte en direct | $M$ |
| **MOB-04** | Acquérir automatiquement les mesures des instruments connectés (Bluetooth, USB) | $S$ |
| **MOB-05** | Signaler un point hors contrôle et guider le plan de réaction pas à pas | $M$ |
| **MOB-06** | Déclarer une non-conformité avec photo, annotation et note vocale | $M$ |
| **MOB-07** | Consulter l'instruction de travail et les étalons visuels du poste | $S$ |
| **MOB-08** | Travailler hors ligne, puis synchroniser sans perte ni doublon | $M$ |
| **MOB-09** | Notifier le responsable d'atelier (push) en cas d'alerte | $M$ |
| **MOB-10** | Afficher l'interface en grands boutons, utilisable avec des gants | $M$ |