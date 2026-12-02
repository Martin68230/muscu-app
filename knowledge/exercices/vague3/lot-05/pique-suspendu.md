---
id: pique-suspendu
nom: Pique suspendu
alias: [pike suspendu, relevé de jambes tendues en pique]
schema: gainage
type: gainage
niveau_min: avance
muscles_principaux: [abdominaux]
muscles_secondaires: [flechisseurs_hanche, deltoides_anterieurs]
famille_core: flexion
source_brouillon: []
statut: utilisable
---
## Variantes (installation + matériel, avec échelon de difficulté)
`echelon` : 1 = plus facile. Échelons et niveaux : règles du convertisseur (hasan-vers-fiches.mjs), NON SOURCÉ, relus par `coach`.

| id variante | nom | echelon | niveau | materiel_tags | installation |
|---|---|---|---|---|---|
| pique-suspendu-barre-traction | À la barre de traction | 1 | avance | barre_traction | Barre de traction solide, tapis dessous, prise un peu plus large que les épaules. |

## Consignes
1. Suspends-toi à la barre, bras tendus, prise un peu plus large que les épaules.
2. Serre le ventre et lève les jambes tendues devant toi.
3. Continue jusqu'à amener les pieds près de la barre, le corps en V serré.
4. Marque une pause, puis redescends lentement sans balancer.

## Points d'attention
- Commence par des relevés de jambes jusqu'à l'horizontale avant de viser la barre.
- Descends avec contrôle, sans te balancer.

## Erreurs fréquentes
- Balancer les jambes pour monter.
- Plier les bras pour tirer le corps.

## Progression / régression
- plus-facile : releve-de-jambes-tendues-suspendu-bassin-bascule
- plus-dur : aucun

## Repères de dosage
Aucune valeur sourcée. Proposition du convertisseur, NON SOURCÉ, à valider par `kine` : 2 séries de 8 à 15 répétitions contrôlées (jamais un maintien chronométré), réserve >= 2, repos 60 secondes.

## Sécurité et contre-indications
Repris par `kine` le 2026-11-15 d'après le geste réel (cases d'abord posées par règles, puis corrigées). Règles communes R1 à R10 et grossesse (G) : knowledge/regles-securite-communes.md. Rien ici n'est un diagnostic : l'app parle seulement de zone et de niveau de gêne. Tous les choix par zone et par niveau sont des choix prudents NON SOURCÉS.

**Contre-indications par zone** (1 = gêne légère, 2 = gêne nette, 3 = douleur). Une case = une seule action ; format dans knowledge/format-fiches.md §4. Zone non listée = garder. Plusieurs zones gênées : la plus prudente s'applique. Niveau 2 : aucune augmentation de charge ni de difficulté (R2). Niveau 3 : retirer (R3).

| Zone | Niveau 1 | Niveau 2 | Niveau 3 |
|---|---|---|---|
| Épaule | retirer | retirer | retirer |
| Dos | retirer | retirer | retirer |
| Coude | garder | retirer | retirer |
| Poignet | garder | retirer | retirer |
| Cou | adapter: amplitude:tete-alignee | retirer | retirer |
| Hanche | adapter: amplitude:reduite | retirer | retirer |

**Notes**
- epaule-n1 : retiré dès la moindre gêne (suspension et levier long) ; remplaçant : relevé de jambes tendues suspendu, bassin basculé, qui a ses propres règles.
- dos-n1 : retiré dès la moindre gêne (suspension et levier long) ; remplaçant : relevé de jambes tendues suspendu, bassin basculé, qui a ses propres règles.
- grossesse : retiré par prudence (NON SOURCÉ). Post-partum : mêmes règles ; reprise seulement après l'avis de la sage-femme ou du médecin (G7). Motif : suspension.
- general : douleur pendant l'exercice : arrête, pas de progression (R4).

**Grossesse** : retirer
**Version plus douce** : releve-de-jambes-tendues-suspendu-bassin-bascule

**Points d'attention (kine)**
- Exercice avancé : suspension, jambes tendues jusqu'à la barre, souplesse des ischios nécessaire ; seulement si le relevé de jambes tendues suspendu est maîtrisé.
- Montée et descente lentes, sans balancer ; pose les pieds si la prise ou le dos lâche.

**Signes qui doivent faire arrêter**
- Douleur lombaire (pas la simple brûlure des abdominaux) ou bas du dos qui se creuse et que tu ne contrôles plus : arrête (R4).
- Douleur cervicale ou dans le cou : arrête.
- Douleur dans l'épaule ou le coude, mains qui glissent ou prise qui lâche : lâche en contrôlant et arrête.
- Fourmillements ou engourdissement des mains : arrête.
- Bombement ou « dôme » du ventre vers l'avant pendant l'effort : arrête et reviens à une version plus douce.
- Vertige, tête qui tourne, malaise : arrête et reste allongé ou assis jusqu'à ce que cela passe.
- Douleur qui dure, gonflement, perte de force, engourdissement ou fourmillements : consulte un professionnel de santé (S1, S2).
- Signes généraux (R5) : douleur ou serrement dans la poitrine, malaise, essoufflement anormal : arrête la séance.

**Objets du quotidien**
- Barre de traction : fixée solidement (vissée au mur ou au plafond, ou cadre au sol stable) et testée en tirant dessus de tout ton poids avant la première série ; pas de barre à simple pression dans un cadre de porte non prévu pour cela (elle peut tomber) ; pas de poutre, de rambarde ou de meuble ; tapis dessous ; prise sèche.
- Tapis antidérapant sur sol sec et non glissant ; pas de support improvisé (R8).

## Photo
- gymvisual : 0473 : affichable : oui (image du jeu Gym visual importée localement par l’utilisateur ; aucun fichier dans le dépôt)

## Sources
| Affirmation | Source | Niveau de preuve | Lu le | Statut |
|---|---|---|---|---|
| Nom, muscles, matériel, consignes (traduction abrégée) | jeu hasaneyldrm/exercises-dataset, texte sous licence MIT (page crédits) ; lot 5 | description de l’exercice, sans étude | 2026-11-15 | NON SOURCÉ |
| Niveau, échelons, dosage, tableau par zone, grossesse, signes d’arrêt (repris par kine le 2026-11-15) | règles du convertisseur d’après les fiches existantes ; choix prudents ; aucune étude ne teste ces adaptations | avis d’expert (extrapolation) | 2026-11-15 | NON SOURCÉ |
| Règles communes R1 à R10 et règles G, S, U | knowledge/regles-securite-communes.md | voir ce fichier | 2026-11-15 | R1, R2, R3, R7, R8, R9 : NON SOURCÉ ; R4, R5, R6, R10 : PROVISOIRE |
