# Fourchette de répétitions adaptée à l'historique sur le muscle (02/12/2026)
Brouillon `coach` (recherche web du 02/12/2026). **Tout ce fichier est PROVISOIRE ou NON SOURCÉ** : les sources montrent que de larges zones de répétitions donnent un résultat proche à effort égal ; les bornes par objectif et niveau sont des choix prudents. Touche les répétitions et indirectement la charge : avis `kine` et contrôle `relecteur` avant de coder.
Principe : la fourchette affichée (« 5-10 », « 8-12 ») ne change jamais. Ce qui s'adapte est la **fourchette proposée** pour un exercice, dans des bornes, sur proposition acceptée par la personne.
Format : règle ; public ; source ; niveau de preuve ; vérifié le ; limites ; statut.

## 0. Sources (consultées le 02/12/2026 ; « résumé lu » = résumé ou synthèse web, pas le texte intégral)
- S1. Schoenfeld BJ, Grgic J, Van Every DW, Plotkin DL. Loading Recommendations for Muscle Strength, Hypertrophy, and Local Endurance: A Re-Examination of the Repetition Continuum. Sports 2021;9(2):32, https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7927075/ (revue narrative ; résumé lu). Force : 1-5 répétitions à 80-100 % (charges lourdes nécessaires) ; hypertrophie : 6-12 classique, mais possible de 5 à 30 et plus si l'on s'approche de l'échec ; endurance locale : 15+ à moins de 60 %, la zone légère aide aussi.
- S2. Schoenfeld BJ, Grgic J, Ogborn D, Krieger JW. Strength and hypertrophy adaptations between low- vs. high-load resistance training: a systematic review and meta-analysis. J Strength Cond Res 2017;31(12):3508-23 (méta-analyse ; résumé lu) : force meilleure avec charges lourdes (1-5 RM) ; hypertrophie comparable sur une large plage. Lasevicius 2018 : 20 % du max donne moins de muscle (cité dans intensification-au-sommet.md S10).
- S3. Halperin I et al., Sports Med 2022 (méta-analyse exploratoire, résumé lu) : réserve sous-estimée d'environ 1 rép. ; plus précise avec peu de répétitions et près de l'échec. Russo et al., Phys Ther Rev 2025 (revue, résumé lu) : l'exactitude baisse quand les répétitions augmentent. Justifie les plafonds et la limite de 15 pour les charges libres (repetitions-regles.md).
- S4. Double progression : ACSM position stand 2009 (Med Sci Sports Exerc 41(3):687-708, résumé lu) : progression de 2-10 % quand la personne dépasse la charge visée ; principe repris par load-calibration.md et la règle C4 [kine] en vigueur (adaptation-regles.md).
- Non trouvé : aucune étude chiffrant « de combien décaler la fourchette », ni de décalage maximal par séance. Tout §1 est NON SOURCÉ, choix prudent.

## 1. Règles
Seules les fiches chargeables (charge guidée ou libre) sont concernées ; poids du corps, secondes, FIXED_DOSE, D4, tractions (TRACTION_RULE 5-10) : aucune adaptation (échelle d'échelons). La largeur de la fourchette (haut moins bas) reste la même ; on la décale.
- **FOU-1 Décalage vers le haut** : si la charge **ne peut plus monter** (aucun cran au-dessus permis, dernière paire de haltères, plafond +20 % / +50 % atteint) ET toutes les séries sont au haut de la fourchette proposée avec réserve >= 3, sans douleur, sur **2 séances de suite du MÊME exercice** (l'historique d'un autre exercice du muscle ne compte jamais pour monter, progression-par-muscle.md MUS-3), alors on propose **+2 répétitions** (bas et haut). Si la charge peut monter, la montée normale prime : pas de décalage. PROVISOIRE.
- **FOU-2 Décalage vers le bas (force seulement)** : objectif force, la charge vient de monter (hausse faite sur 2 séances de suite) et la personne finit au haut de la fourchette avec réserve >= 3 : on propose **-2 répétitions** (bas et haut) pour rester dans la zone lourde ; jamais sous la borne basse du tableau. Autres objectifs : pas de décalage vers le bas. Raison : la force suit surtout des charges lourdes (S1, S2). PROVISOIRE.
- **FOU-3 Endurance** : le décalage vers le haut (FOU-1) est le levier normal ; borne haute du tableau. Même déclencheur ; la charge n'est pas montée à la place tant que le haut du tableau n'est pas atteint si la montée ferait tomber sous 12 répétitions. NON SOURCÉ.
- **FOU-4 Bornes (tableau §2)** : la fourchette proposée reste entre la borne basse et la borne haute ; elle ne dépasse **jamais** `repsCeilingOf` (src/session/intensity.ts) : `FREE_WEIGHT_MAX_REPS = 15` (charges libres), `TECHNICAL_MAX_REPS = 12` (squat, soulevés, rowing barre, hip thrust barre ; `TECHNICAL_CAP_FICHES`), plafonds de `REPS_TABLE` (src/generator/config.ts) par rôle / objectif / niveau (endurance accessoire et isolation : 20 ou 25), `REPS_FLOOR` (technique 6, débutant 6, unilatéral 6, unilatéral chargé débutant 8). On prend le plus bas des plafonds et le plus haut des planchers.
- **FOU-5 Pas plus de 2 répétitions par séance** (existant : `INTENSITY.repsStep = 2`, `repsRaise`) ; **décalage cumulé** au plus +/- 4 par rapport à la fourchette affichée. NON SOURCÉ.
- **FOU-6 Technique et lourd** : exercices à barre technique, squat, soulevé : bornes 6-10 (jamais au-dessus de 10 ni sous 6 ; soulevés : jamais <= 5, `TECHNICAL_NO_LOW_FICHES`) ; pas de décalage vers le bas. [kine] à confirmer.
- **FOU-7 Débutant** : jamais de décalage vers le bas, borne basse >= 8 en muscle et force (6 est le plancher technique ; 8 car la technique n'est pas stable, table force débutant 8-10), décalage vers le haut seulement avec 3 séances de suite au sommet (C3 : 2 séances, on exige 1 de plus par prudence), jamais sur exercice technique. NON SOURCÉ.
- **FOU-8 Douleur et gels** : aucune proposition ni application si douleur, gêne sur la zone, symptôme, gel, grossesse / post-partum, reprise douce, plafond (`capped`), superset, case de sécurité. Un décalage déjà accepté est **annulé** par une douleur, ou si le bas de la fourchette n'est plus atteint à 2 séances de suite (retour à la fourchette affichée).
- **FOU-9 Écart** : l'écart **par muscle** M (progression-par-muscle.md MUS-1) >= palier moyen (11 débutant / 15 intermédiaire) annule le décalage (retour à la fourchette affichée) ; si M est normal (muscle travaillé récemment par un autre exercice), le décalage n'est **pas** annulé (on ne redescend pas), mais aucun nouveau décalage vers le haut n'est proposé tant que l'écart exact N de l'exercice est au moins moyen. L'historique du muscle sert seulement à ne pas redescendre, jamais à monter. ECART-6 à 10 inchangés.
- **FOU-10 Proposition expliquée, jamais imposée** : « Ta fourchette passe à 10-14 parce que tu dépasses la précédente. » La personne accepte ou garde la fourchette d'origine ; une seule proposition par exercice et par séance ; ignorée = pas redemandée avant la séance suivante. La double progression compare des séries comparables : le critère de montée utilise la fourchette proposée.

## 2. Bornes par objectif et niveau (chargeable ; borne basse - borne haute ; plafonds FOU-4 en plus)
| Objectif | Débutant | Intermédiaire | Avancé |
|---|---|---|---|
| muscle | 8-12 | 6-15 | 5-15 |
| perte_gras / santé | 10-15 | 8-15 | 8-15 |
| force | 8-10 | 4-8 | 3-6 |
| sport | 8-12 | 5-12 | 3-8 |
| endurance | 12-15 | 12-20 | 12-20 (isolation 25) |
| technique (barre) | 6-10 | 6-10 | 6-10 |
Les bornes hautes de force, sport et muscle de l'intermédiaire / avancé sont NON SOURCÉES ; 6-15 en muscle suit la plage S1 / S2 sans dépasser 15 (S3).

## 3. Limites
- Les sources parlent de zones sur plusieurs semaines, pas d'un décalage séance par séance. Au-delà de 12 répétitions la réserve est mal estimée (S3) : à partir de 13, ne compter que sur des séries stoppées avant la dégradation de la technique. À valider `coach` (tableau), `kine` (débutant, technique, douleur), puis `relecteur` (touche les répétitions et la charge).

## 4. Constantes chiffrées exactes
FOU-CONST | decalage_max_par_seance=2
FOU-CONST | decalage_cumule_max=4
FOU-CONST | seances_au_sommet=2
FOU-CONST | seances_au_sommet_debutant=3
FOU-CONST | reserve_min_decalage=3
FOU-CONST | propositions_max_par_exercice_et_seance=1
FOU-CONST | borne_haute_charge_libre=15
FOU-CONST | borne_haute_technique=10
FOU-CONST | borne_basse_technique=6
FOU-CONST | borne_basse_debutant_muscle_force=8
FOU-CONST | seances_sous_le_bas_annulation=2
FOU-CONST | ecart_annulation_jours_debutant=11
FOU-CONST | ecart_annulation_jours_inter_avance=15

## 5. État du code (02/12/2026)
- Le mécanisme existe déjà : séance « trop facile » -> proposition `repsProposal` (src/session/intensity.ts `repsRaise`, plafond `repsCeilingOf`, 2 séances au sommet, acceptation en un appui, jamais appliquée seule). Ajouté : texte expliqué « Ta fourchette passe à X-Y parce que tu dépasses la précédente. » (messages.ts `repsMoreText`) ; la décision utilise l'historique du MÊME exercice seulement.
- **Pas encore codé** (écarts avec ce fichier) : décalage vers le bas pour la force (FOU-2), bornes par objectif du §2 (seuls les plafonds de `repsCeilingOf` s'appliquent), décalage cumulé de 4 au plus (FOU-5), débutant sur 3 séances (FOU-7 : 2 séances aujourd'hui), annulation du décalage après un écart (FOU-9).
