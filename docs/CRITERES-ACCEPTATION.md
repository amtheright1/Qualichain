# Critères d'acceptation et matrice de traçabilité

Les critères ci-dessous forment une base de recette. Les règles numériques de normes et calculs ne sont pas déterminées ici : obtenir les exemples de référence validés par le métier avant de déclarer ces calculs conformes.

## Scénarios d'acceptation prioritaires

### CA-01 — Cloisonnement multi-entreprise

Étant donné deux comptes d'entreprises différentes, lorsque l'un tente de consulter, modifier, exporter ou deviner l'identifiant d'un projet de l'autre, alors l'accès est refusé côté serveur et aucune donnée du second tenant n'est renvoyée.

### CA-02 — Chaîne de caractéristique sans ressaisie

Étant donné une caractéristique créée dans une révision de produit/projet, lorsqu'elle est reliée à une étape de procédé, alors AMDEC, plan de surveillance, saisie SPC et PPAP peuvent la référencer par le même identifiant; une modification affiche les objets impactés.

### CA-03 — Cohérence PFMEA / plan

Étant donné un contrôle de prévention/détection publié dans une PFMEA, lorsque le plan est soumis à publication, alors tout contrôle requis absent du plan est signalé avec sa source; aucune divergence n'est masquée.

### CA-04 — Workflow et immutabilité

Étant donné une révision approuvée, lorsqu'un utilisateur tente de l'éditer ou de la supprimer, alors l'API refuse; une nouvelle révision peut être créée et doit repasser par les étapes requises avec approbations liées à la bonne révision.

### CA-05 — Instrument non acceptable

Étant donné un instrument avec étalonnage échu ou MSA non acceptable, lorsqu'une mesure SPC est envoyée, alors le serveur refuse la mesure comme mesure valide de production ou applique seulement une dérogation explicitement autorisée et auditée.

### CA-06 — Mesure mobile hors ligne

Étant donné un plan publié téléchargé, lorsque le réseau disparaît et l'opérateur saisit une mesure, alors elle est conservée localement après confirmation; après redémarrage et reconnexion, elle est synchronisée une seule fois ou présente un conflit explicite sans perte.

### CA-07 — Signal et réaction

Étant donné une règle SPC active qui détecte un signal (jeu de référence métier), lorsque la mesure est évaluée, alors une alerte est créée, la réaction attendue est visible à l'opérateur et chaque étape est datée/attribuée; l'alerte reste ouverte si la réaction est incomplète.

### CA-08 — Dossier PPAP

Étant donné un projet et un niveau de soumission, lorsque le dossier est préparé, alors les éléments requis par le modèle client sélectionné apparaissent avec statut, provenance et pièces manquantes; le PSW pointe sur la bonne révision.

### CA-09 — Audit

Étant donné une modification ou décision sensible, lorsqu'elle est enregistrée, alors l'audit conserve acteur, action, date UTC, objet/révision, motif et résultat; l'utilisateur standard ne peut altérer l'historique.

### CA-10 — Permissions par portée

Étant donné un membre autorisé sur un site/projet, lorsque ce membre agit sur une ressource en dehors de sa portée, alors la mutation est refusée même si l'identifiant de ressource est connu.

## Matrice besoin → tests/recette

| Besoin | Exigences source | Critères associés |
|---|---|---|
| APQP et jalons | APQP-01 à 04 | Création modèle, 5 phases, revue signée, symboles caractéristique propagés |
| AMDEC reliée au procédé | AMD-01 à 07 | CA-02, CA-03, action avec responsable/échéance/preuve, export lisible |
| Plan généré et publié | PDS-01 à 05 | CA-03, toutes lignes requises, contrôle visible sur mobile |
| MSA et instruments | MSA-01 à 05 | CA-05, échéance affichée, étude/conclusion traçable |
| Saisie SPC | SPC-01 à 05, MOB-01 à 05 | CA-05, CA-06, CA-07; calculateurs vérifiés contre jeux métier |
| PPAP / FAI | PPAP-01 à 05 | CA-08, statut par élément, accès partagé révocable |
| Workflow / audit | TRA-03 à 05 | CA-04, CA-09 |
| SaaS / droits | Rôles, multi-tenant | CA-01, CA-10 |
| Application atelier | MOB-01 à 10 | CA-06, interface lisible, QR, alertes et pièces jointes |

## Types de vérification recommandés

- **Unitaire :** calculs, transitions de workflow, règles d'Action Priority configurées, validation de données.
- **Intégration :** tenant/RLS, génération de plan, publication, approbation, enregistrement mesure + outbox en transaction.
- **E2E :** parcours chef de projet → ingénieur qualité → opérateur → responsable atelier → PPAP.
- **Mobile :** avion mode, fermeture/réouverture, upload différé des médias, retry réseau, doublon, session expirée et update du plan.
- **Recette métier :** jeux de données numériques approuvés par la personne compétente et modèles clients disponibles avec droits d'usage.

## Garde-fous de mesure

- Pour le KPI « une seule saisie », compter création de la caractéristique source et réutilisations par référence; ne pas traiter les copies d'affichage comme des créations distinctes.
- Pour « 0 écart », définir les contrôles de cohérence exécutés et le jeu de données d'audit.
- Pour le délai d'alerte, mesurer temps réception serveur → prise en charge; rapporter séparément les périodes sans réseau.
- Pour réduction PPAP, mesurer un processus de référence initial comparable (même niveau, taille et règle client).
