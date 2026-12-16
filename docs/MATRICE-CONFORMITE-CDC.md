# Matrice de conformité du cahier des charges

État web du 16 décembre 2026, campagne sur `feature/web-finalization`. Les 56 identifiants et priorités proviennent du [cahier des charges](../cahier_des_charges_core_tools.md). Voir les [critères d’acceptation](CRITERES-ACCEPTATION.md) et le [rapport de campagne](CHANTIERS-02-08-RAPPORT-FINAL.md).

| Verdict | Obligatoire | Souhaitable | V2 | Total |
| --- | ---: | ---: | ---: | ---: |
| Opérationnel dans les limites précisées par ligne | 33 | 7 | 0 | 40 |
| Dépendance documentaire client | 1 | 1 | 0 | 2 |
| Publication sous verrou D-14 | 1 | 0 | 0 | 1 |
| Hors périmètre de cette clôture | 8 | 2 | 3 | 13 |
| Total | 43 | 10 | 3 | 56 |

TRA-07 est réintégré au web. Les 13 lignes hors campagne couvrent dix usages sur appareil et trois extensions V2. Les autres lignes combinent les preuves de la campagne 02–08 et la [recette web de décembre](WEB-FINALISATION-SUIVI.md). Le verdict porte sur le fonctionnement vérifié, y compris les mécanismes configurables éprouvés avec des données fictives. Il ne vaut ni homologation normative, ni qualification des résultats pour le site client. Les tests Edge couvrent des parcours représentatifs. La recette utilisateur des variantes reste à faire.

## APQP

| ID | Priorité | État | Reste à livrer ou valider | Acceptation | Preuve disponible |
| --- | --- | --- | --- | --- | --- |
| APQP-01 | M | Opérationnel sur le web | Charger et recetter les contenus client autorisés | Créer un projet depuis une version figée et conserver sa provenance | `apqp-services.test.ts`, création concurrente d’une version et projet conservant son modèle initial |
| APQP-02 | M | Opérationnel sur le web | Recetter les enchaînements avec les dates du projet | Afficher les phases et l’effet d’une échéance avec un chemin de dépendances valide | `apqp-services.test.ts`, `industrial-work.test.ts`, tâches rattachées au livrable et visibles dans le planning selon les droits, cycle et soumission prématurée refusés, Edge sur tâche liée avec prédécesseur |
| APQP-03 | M | Opérationnel sur le web | Recetter les réserves nominatives dans Mon travail | Décision signée et auditée avec checklist figée, blocage après Stop | CA-04/09, `apqp-services.test.ts`, checklist issue des livrables configurés dans le modèle, industrial-work.test.ts, rattachement exact au jalon conditionnel |
| APQP-04 | M | Opérationnel sur le web | Recetter les symboles autorisés du client | La même caractéristique exacte circule entre les modules | CA-02, `industrial-reference.test.ts`, vue APQP des classes, symboles et exigences versionnés, filtre par client lié à l’article, ToolReferences commun aux cinq consommateurs, versions de classement épinglées sur profils client |
| APQP-05 | S | Opérationnel | Valider les grilles de risque de l’entreprise | Risques et métriques du seul périmètre accessible | `apqp-risk-services.test.ts` |
| APQP-06 | S | Opérationnel pour les formats prévus | Valider les documents métier en recette | Relier nomenclature et plan à la révision exacte, avec accès protégé | `attachment-services.test.ts`, import XLSX/CSV et export multiniveau `industrial-bom.test.ts`, annotation PDF dans Edge en production |

## AMDEC

| ID | Priorité | État | Reste à livrer ou valider | Acceptation | Preuve disponible |
| --- | --- | --- | --- | --- | --- |
| AMD-01 | M | Opérationnel sur le web | Recette utilisateur avec les données de conception et de procédé du client | Relier structure, fonctions, défaillances et preuves en DFMEA et PFMEA | `fmea-services.test.ts`, chaîne et provenance, même scénario de chaîne et recotation effectué en DFMEA et PFMEA, Edge FR et EN sur les sept étapes de la PFMEA figée et de la DFMEA, saisie, recotation, soumission et approbation séparées |
| AMD-02 | M | Opérationnel sur gamme figée | Recette utilisateur sur les chaînes 4M du site | L’opération exacte du logigramme est réutilisée dans la PFMEA et le PDS du bon site | `fmea-services.test.ts`, `control-plan-services.test.ts`, héritage d’une opération par un nœud enfant |
| AMD-03 | M | Opérationnel sur le web | Valider le contenu client autorisé | Les cotations produisent l’AP selon la matrice versionnée et le RPN selon la configuration | `fmea-services.test.ts`, calcul et chevauchement de règles, jusqu’à 1 000 règles et affichage RPN optionnel par profil |
| AMD-04 | M | Opérationnel | Recette utilisateur | Attribuer une action, fournir sa preuve, recoter et retrouver l’historique | `fmea-services.test.ts` |
| AMD-05 | M | Opérationnel | Recetter les familles du client | Réutiliser un mode ou une cause de la bibliothèque autorisée dans une chaîne | `fmea-services.test.ts`, catalogue, 0053, famille différente refusée lors de la réutilisation |
| AMD-06 | S | Opérationnel sur saisie | Import de NC externes si requis | Une NC liée propose une évolution que valide un autre humain, avec nouveau brouillon | CA-04/09, `fmea-increment7.test.ts` |
| AMD-07 | M | Dépendance client | Obtenir et configurer les modèles autorisés | Export XLSX/PDF de la version approuvée conforme au modèle autorisé | CA-04/09, `fmea-increment7.test.ts`, exports génériques D-12 |

## Plan de surveillance

| ID | Priorité | État | Reste à livrer ou valider | Acceptation | Preuve disponible |
| --- | --- | --- | --- | --- | --- |
| PDS-01 | M | Opérationnel | Recette utilisateur | Contrôles explicites d’une PFMEA approuvée repris avec leurs identifiants | CA-03, `control-plan-services.test.ts` |
| PDS-02 | M | Opérationnel sur brouillon | Recette des critères client | Respecter les quatre phases et leur ordre configuré, avec preuve par critère | `control-plan-services.test.ts`, D-13 |
| PDS-03 | M | Opérationnel sur le web | Validation mobile D-14 séparée | Signaler l’incomplétude et l’empêcher à la transition applicable | CA-03, `control-plan-services.test.ts`, export PDF/XLSX de travail avec provenance et écarts, 0050, soumission, rejet, nouvelle soumission, acceptation et invalidation après échec étalonnage, Edge, critère puis soumission Méthodes EN, décision Qualité FR, paquet non publiable |
| PDS-04 | M | Opérationnel sur le web | Interprétation et seuils à valider par le client, capabilité exploratoire | Prouver MSA et étalonnage exacts et rendre la capabilité exploratoire à limites exactes | CA-05, `control-plan-services.test.ts`, industrial-reference.test.ts, même spécification dans deux projets avec mesures et études distinctes |
| PDS-05 | M | Verrou D-14 | Validation intégrée sur appareil | Publier les seuls contrôles validés au poste autorisé après contrôle de toutes les preuves | CA-06, `control-plan-services.test.ts`, paquet JSON de travail par poste et contrat de publication fermé |

## MSA

| ID | Priorité | État | Reste à livrer ou valider | Acceptation | Preuve disponible |
| --- | --- | --- | --- | --- | --- |
| MSA-01 | M | Opérationnel sur le web | Recetter les échéances et les certificats du client | Tracer la résolution, le certificat et l’échéance d’un instrument, puis signaler la date limite | CA-05/09, `msa-services.test.ts`, alertes d’échéance dans le parc |
| MSA-02 | M | Opérationnel sur le web | Valider le plan et les constantes client | Faire concorder ANOVA et moyenne-étendue avec des données de référence indépendantes | `msa-reference.test.ts`, `msa-services.test.ts`, rapport et graphique des composantes de variance, revue indépendante, assistant R&R équilibré, quatre tests grille et références indépendantes |
| MSA-03 | M | Opérationnel | Seuil client et recette utilisateur | Reproduire la matrice de confusion, l’accord et le kappa, y compris le cas indéfini | `msa-reference.test.ts` |
| MSA-04 | S | Opérationnel en exploration | Valider les données de référence client | Vérifier biais, pente et dérive sur résultats indépendants | `msa-reference.test.ts`, `msa-services.test.ts`, détail et rapports exploratoires |
| MSA-05 | M | Opérationnel | Valider règles et dérogations du client | Refuser l’ingestion SPC si un instrument échoue à la règle applicable | CA-05, `spc-services.test.ts` |

## SPC

| ID | Priorité | État | Reste à livrer ou valider | Acceptation | Preuve disponible |
| --- | --- | --- | --- | --- | --- |
| SPC-01 | M | Opérationnel sur le web | Parcours appareil au chantier 09 | Conserver la valeur brute et assurer l’idempotence | CA-05/06, `spc-services.test.ts`, import atomique des CSV, rejet métrologique et isolation |
| SPC-02 | M | Opérationnel sur le web | Recette sur séries client représentatives | Reproduire les sept cartes avec limites, sous-groupes et cas limites | `spc-services.test.ts`, `spc-attributes.test.ts`, sept familles rendues par la page SPC |
| SPC-03 | M | Opérationnel sur le web | Valider les paramètres fournis par le client | Des paramètres versionnés produisent les signaux attendus | CA-07, `spc-services.test.ts`, règles de limites sur cartes de dispersion et sous-groupes sources exacts, fenêtres centrales et bilatérales configurables, sigma nul exclu |
| SPC-04 | M | Opérationnel sur le web | Confirmer le fournisseur réel et le push mobile ultérieur | Dédupliquer une alerte et tracer une réaction complète | CA-07/09, `spc-services.test.ts`, auteurs tracés, vérification obligatoire et clôture sérialisée, 0051, affectation, échec puis relance et déduplication vérifiés |
| SPC-05 | M | Opérationnel en exploration | Valider la stabilité du processus et les paramètres sur des mesures client | Vérifier les indices, le test de normalité et les résultats indéfinis | `spc-services.test.ts`, indices, Jarque-Bera, histogramme et rapports PDF/XLSX |
| SPC-06 | S | Opérationnel | Recette utilisateur | Relier une annotation à la mesure ou à l’horodatage en préservant la mesure | `spc-services.test.ts`, annotations immuables |

## PPAP

| ID | Priorité | État | Reste à livrer ou valider | Acceptation | Preuve disponible |
| --- | --- | --- | --- | --- | --- |
| PPAP-01 | M | Opérationnel pour le dossier applicatif | Recetter les profils et preuves autorisés du client | Les preuves automatiques et manuelles correspondent à la révision, au projet et au site | CA-08, `ppap-services.test.ts`, archive PDF/XLSX, manifeste et pièces binaires exactes, refus d’une MSA obligatoire sans revue |
| PPAP-02 | M | Opérationnel sur le web | Recetter les matrices fournies par le client | Un niveau applique exclusivement la matrice versionnée choisie | CA-08, `ppap-services.test.ts`, exigence et classifications figées sur le profil, recontrôle à l’assemblage et au PSW, manifeste ZIP |
| PPAP-03 | M | Opérationnel dans l’application | Modèle d’export client autorisé | Signer un dossier complet et figer le PSW et ses preuves | CA-04/08/09, `ppap-services.test.ts` |
| PPAP-04 | S | Dépendance client | Obtenir les modèles EN9102 autorisés | Produire les trois formulaires avec la bonne caractéristique | `ppap-increment16.test.ts`, FAI générique |
| PPAP-05 | S | Opérationnel sur le web | Configurer le fournisseur réel et HTTPS pour la diffusion externe | Autoriser le seul destinataire, tracer la décision et refuser après révocation | CA-10, `ppap-increment16.test.ts`, partage nominatif aux membres, 0052, PPAP externe testé avec archive binaire, code non rejouable, refus croisé, décision unique et révocation, Edge sur messagerie locale, invitation nominative FR et EN, ZIP, décision, sortie et révocation |
| PPAP-06 | V2 | Hors clôture V1 | Exécuter les règles client versionnées et valider le déclenchement | Décision humaine indépendante avant resoumission | `v2-proposal-services.test.ts`, évènements manuels |

## Fonctions transverses

| ID | Priorité | État | Reste à livrer ou valider | Acceptation | Preuve disponible |
| --- | --- | --- | --- | --- | --- |
| TRA-01 | M | Opérationnel sur le web | Recetter les fichiers du client | Partager chaque identité canonique et contrôler ses usages | CA-01/02, `industrial-technical-exchange.test.ts`, import et export des opérations, transitions et spécifications versionnées sur révision article, éditeur PDF vérifié dans Edge en production, rattachement de spécification sur opération, version processus indépendante, rejet d’une mauvaise révision et relecture XLSX |
| TRA-02 | M | Opérationnel sur le web | Recetter les périodes et limites réelles | Signaler un écart avant libération et recontrôler après correction | CA-03/05, `control-plan-services.test.ts`, contrôle opération, version applicable, projet et limites exactes, tests industrial-reference et control-plan-services |
| TRA-03 | M | Opérationnel sur le web | Recetter les décisions sur les documents client | Identifier les documents exacts impactés et préserver l’historique | CA-02/04, `industrial-reference.test.ts`, industrial-impact.ts, comparatif étendu aux symboles et sources, usages et preuves par projet |
| TRA-04 | M | Opérationnel sur le web | Décisions applicatives, sans signature juridique | Séparer rédacteur et approbateur, geler la version et auditer | CA-04/09, `product-revision-workflow.test.ts`, `fmea-increment7.test.ts`, `industrial-work.test.ts`, revue PDS sur instantané immuable avec séparation des acteurs, ppap-services.test.ts, PSW et décision client unique sur archive immuable, refus du doublon et de la réutilisation |
| TRA-05 | M | Opérationnel sur le web | Recetter les motifs et la conservation selon la politique client | Retrouver la version, l’auteur et le motif sans mutation historique | CA-04/09, migrations et suites de workflow, ppap-services.test.ts, journal rattaché à l’invitation nominative, acteur interne, motif, dossier, téléchargement, décision, fermeture et révocation sans secret, industrial-reference-migration.test.ts, comparaison complète des données historiques restaurées jusqu’à 0055 |
| TRA-06 | S | Opérationnel en saisie | Connecteur externe selon contrat de source si demandé | Relier une NC identifiée à une chaîne et à sa proposition | `fmea-increment7.test.ts`, le CDC autorise import ou saisie, formulaire NC et réclamation par chaîne avec référence externe et décision indépendante |
| TRA-07 | M | Opérationnel sur le web | Progression des livrables par projet, actions AMDEC, alertes SPC et Cpk par caractéristique et projet, PSW signés. Valeurs calculées selon le périmètre actif | Vérifier les droits SPC et les dossiers non admissibles indépendamment de la signature | `dashboard-services.test.ts`, Edge NEXA sur les trois taux APQP, deux actions AMDEC ouvertes, profils qualité et administration, export PPAP contrôlé |
| TRA-08 | M | Opérationnel sur le web | Fournir les référentiels normatifs autorisés | Une règle applicable pointe sur la version exacte autorisée | CA-02/09, `industrial-reference.test.ts`, modèles APQP versionnés et consultation des classifications client rattachées, 0054 et industrial-reference.test.ts, profil immuable et refus de contexte étranger |
| TRA-09 | M | Opérationnel sur le web | Recette utilisateur des variantes et contenus client | Réaliser les parcours des chantiers 02 à 08 dans les deux langues | Edge en production, téléchargements PPAP FR et EN, Edge FR/EN sur les sept modules, soumission EN et approbation FR en AMDEC et PDS, portail client en développement dans les deux langues, `dictionaries.test.ts` |
| TRA-10 | V2 | Hors clôture V1 | Couverture future des suggestions et validation humaine | Conserver l’acceptation explicite et attribuée | `v2-proposal-services.test.ts` |
| TRA-11 | V2 | Hors clôture V1 | Formation et cas fil rouge en V2 | Attribuer et isoler les tentatives | `v2-training-services.test.ts` |

## Chantier mobile reporté

| ID | Priorité | État | Reste à livrer ou valider | Acceptation | Preuve disponible |
| --- | --- | --- | --- | --- | --- |
| MOB-01 | M | Hors périmètre | Identification poste et OF sur appareil | Scanner dans le bon périmètre | Jeu serveur de poste |
| MOB-02 | M | Hors périmètre | Publication, réception et rappels | Recevoir un paquet autorisé sur appareil | Contrat mobile de démonstration |
| MOB-03 | M | Hors périmètre | Saisie attributaire et carte sur appareil | Synchroniser une mesure idempotente | CA-06, `mobile-sync-http.test.ts` |
| MOB-04 | S | Hors périmètre | Acquisition réelle Bluetooth/USB | Conserver la mesure brute et l’identifiant de l’instrument | `instrument.test.ts`, adaptateur simulé |
| MOB-05 | M | Hors périmètre | Guidage de la réaction sur appareil | Traiter le signal avant clôture | CA-07, réactions web SPC |
| MOB-06 | M | Hors périmètre | NC avec photo, annotation et audio | Vérifier l’accès à la NC et aux médias | Saisie NC AMDEC existante |
| MOB-07 | S | Hors périmètre | Publication et téléchargement des instructions au poste | Lire la seule version approuvée du poste | `document-cache.test.ts`, contrat |
| MOB-08 | M | Hors périmètre | Validation réelle sur appareil | Synchroniser après coupure sans doublon ni perte | CA-06, `mobile-sync-http.test.ts` et outbox |
| MOB-09 | M | Hors périmètre | Service push réel | Notifier le responsable du poste sans diffusion hors périmètre | Boîte d’envoi existante |
| MOB-10 | M | Hors périmètre | Vérification sur terminal avec gants | Saisir et corriger une mesure sur le terrain | Interface Expo de démonstration |
