# Écart mesuré par muscle : ne pas baisser sans raison, ne jamais monter par un autre exercice (02/12/2026)
Brouillon `coach` (recherche web du 02/12/2026). Remplace la première version du jour (« démarrer plus haut grâce au muscle », abandonnée sur décision du chef de projet). **Tout ce fichier est PROVISOIRE ou NON SOURCÉ** : aucune source ne donne de rapport de charge entre exercices ni de seuil par muscle ; les règles sont des choix prudents. Touche les charges : avis `kine` et contrôle `relecteur` avant de coder.
Cas d'origine : on ne refait presque jamais le même exercice ; reprendre « plus léger » parce que cet exercice précis date de 3 semaines est faux si le muscle a été travaillé hier par un autre exercice.
Format : règle ; public ; source ; niveau de preuve ; vérifié le ; limites ; statut.

## 0. Sources (consultées le 02/12/2026 ; « résumé lu » = résumé ou synthèse web, pas le texte intégral)
- S1. Écart et perte de force : ecart-entre-seances.md, S1 à S5 (Bosquet 2013 : méta-analyse, perte significative après environ 3 semaines d'arrêt ; Mujika 2000/2001 : force bien conservée jusqu'à environ 4 semaines). Ces études mesurent l'arrêt de **tout** l'entraînement du muscle, pas d'un exercice. Argument pour mesurer l'écart au muscle : la force et la masse perdues viennent du muscle (et des tendons), pas de l'exercice. Transposition à l'appli : choix de conception.
- S2. Halperin I et al., Sports Med 2022 (résumé lu) et Russo et al., Phys Ther Rev 2025 (résumé lu) : la réserve est sous-estimée d'environ 1 répétition, imprécise loin de l'échec. Justifie de ne rien monter à partir de l'effort ressenti sur un autre exercice.
- S3. Charge de départ d'un exercice nouveau : **aucun rapport validé entre exercices trouvé** (recherche du 02/12/2026 ; la vitesse à un même % du max diffère selon l'exercice, étude PMC9180020, résumé lu). Helms 2018 (Front Physiol 9:247, résumé lu) : monter jusqu'à une réserve cible, principe sans ratio. D'où : un exercice nouveau reste en étalonnage.
- Non trouvé : aucune étude sur la perte propre à un exercice ni sur un transfert de « facilité » entre exercices du même muscle. Tout §1 est NON SOURCÉ.

## 1. Règles
Définitions : **muscle principal** = muscle marqué principal sur la fiche. **Écart muscle** M = jours entre aujourd'hui et la dernière série de travail faite (hors échauffement) sur **n'importe quel exercice** dont ce muscle est principal. **Écart exercice** N = jours depuis la dernière série de travail de **cet exercice** (ECART du fichier ecart-entre-seances.md).
- **MUS-1 Baisser ou reprendre plus léger : l'écart se mesure par muscle.** Pour les paliers ECART-3 (moyen), ECART-4 (long) et ECART-5 (très long), on utilise **M** et non N. Seuils inchangés : débutant moyen 11, long 22, très long 43 ; intermédiaire / avancé moyen 15, long 29, très long 57. M inférieur au seuil moyen (débutant 10 jours ou moins, intermédiaire 14 jours ou moins) : **palier normal, aucune baisse**, même si N est grand. PROVISOIRE.
- **MUS-2 Exercice dont le muscle est resté sans travail** : si M atteint un palier, les règles ECART-3 à 5 s'appliquent à l'exercice du jour avec le texte de ecart-entre-seances.md (« N jours » devient le nombre de jours depuis le dernier travail du **muscle**). Un exercice sans historique est déjà en étalonnage (MUS-4) : l'écart ne change rien de plus.
- **MUS-3 Monter : uniquement avec le MÊME exercice.** Toute montée (charge, cran, échelon, répétitions, fourchette, voir fourchette-adaptee.md) exige que les séries qui la déclenchent viennent de l'**historique du même exercice** (même fiche, même variante, même classe de matériel). **Aucun transfert de niveau** d'un exercice à un autre pour monter, ni de kg, ni de crans, ni de « réserve 4+ ». Raison : S2, S3, aucun ratio entre exercices. NON SOURCÉ.
- **MUS-4 Exercice nouveau ou rarement fait** : étalonnage prudent et charge de départ normale (load-calibration.md), première série à réserve cible ; jamais « plus haut » à cause d'un autre exercice. Un exercice dont l'historique est périmé (N très long selon ECART-5) repasse en étalonnage seulement si **M** atteint aussi le palier très long ; sinon l'historique de l'exercice reste la base, avec **aucune montée** à cette séance si N atteint le palier moyen ou plus (prudence : l'exercice lui-même n'a pas été refait, sa technique et sa charge ne sont plus vérifiées). NON SOURCÉ.
- **MUS-4 bis (02/12/2026)** : ECART-11 lève MUS-4 quand la dernière séance du MÊME exercice était très facile (2 séries au moins, réserve 4+, sans douleur, hors geste technique / à impact, écart <= 90 j) : on monte les répétitions, la charge suit la règle normale (prudent : identique).
- **MUS-5 Jamais de montée par le muscle** : M ne sert qu'à **empêcher une baisse** ou à confirmer un palier ; il n'autorise jamais un cran, un échelon ou une répétition de plus.
- **MUS-6 Plafonds** : tous les plafonds existants (+20 % techniques, +50 % autres, étalonnage un cran par série) restent ; MUS ne les relâche pas.
- **MUS-7 Débutant** : mêmes règles (MUS-1 avec seuil 10 jours) ; jamais de montée au retour (ECART-6) ; règle 23 : aucun exercice technique pour débutant.
- **MUS-8 Cas qui prennent le dessus** : douleur ou gêne sur la zone, gel, symptôme, grossesse / post-partum (aucun changement automatique de charge, ECART-9a), reprise douce, plafond (`capped`), superset, case de sécurité : aucune règle MUS ne s'applique ; ECART-7 à 10 inchangés. Palier le plus prudent entre MUS et une règle déjà en vigueur ; jamais plus d'un cran de baisse cumulé (sauf étalonnage très long).
- **MUS-9 Secondes (maintiens)** : M mesuré sur le muscle principal du maintien (gainage : abdominaux) ; ECART-9b inchangé (aucune montée seulement).
- **MUS-10 Seuil de sécurité tendons** : pour les exercices à impact, balistiques ou très étirés (ecart-entre-seances.md §5 point 3), on garde N (écart exact) : la tolérance des tendons dépend du geste, pas seulement du muscle. Si N atteint un palier, ECART-4 ou 5 s'applique avec N. NON SOURCÉ (avis kine à confirmer).

## 2. Textes (français, tutoiement)
- M normal, N long : « Tu as travaillé ce muscle il y a N jours avec un autre exercice : on garde ta charge, mais commence par une série d'essai. »
- M moyen : « Ça fait M jours que tu n'as pas travaillé ce muscle : on garde la même charge. »
- M long : « Ça fait M jours que tu n'as pas travaillé ce muscle : on reprend un peu plus léger. »
- M très long : « Ça fait M jours que tu n'as pas travaillé ce muscle : on reprend en douceur, comme au début. »

## 3. Limites
- Aucune donnée ne compare la perte propre à l'exercice et celle du muscle ; un exercice rare peut perdre en technique (S1 ne l'étudie pas). C'est pourquoi MUS-4 interdit toute montée tant que N est au moins moyen. À valider `coach` (principe), `kine` (MUS-4, MUS-10), puis `relecteur` (touche la charge).

## 4. Constantes chiffrées exactes
MUS-CONST | mesure_ecart_baisse=muscle_principal
MUS-CONST | mesure_montee=meme_exercice
MUS-CONST | seuil_moyen_jours_debutant=11
MUS-CONST | seuil_long_jours_debutant=22
MUS-CONST | seuil_tres_long_jours_debutant=43
MUS-CONST | seuil_moyen_jours_inter_avance=15
MUS-CONST | seuil_long_jours_inter_avance=29
MUS-CONST | seuil_tres_long_jours_inter_avance=57
MUS-CONST | transfert_de_montee_entre_exercices=0
MUS-CONST | montee_si_ecart_exercice_au_moins_moyen=0 (sauf ECART-11 : dernière série très facile, voir ecart-entre-seances.md §7)
