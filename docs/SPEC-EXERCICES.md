# Exercices : phrases à trous, relier, classer (lot 1)

Trois types de question en plus du QCM, du sondage, de l'échelle, du nuage et de la question ouverte. La personne manipule au lieu de choisir. Ils s'animent comme n'importe quelle question : même régie, même temps, même « Pourquoi ? ».

| Type | Ce que la personne fait | Limites |
|---|---|---|
| `trous` | place des mots dans un texte | texte 500 caractères, 1 à 5 trous, 0 à 2 mots en trop, 40 caractères par mot |
| `relier` | relie chaque élément de gauche à un élément de droite | 3 à 5 paires, 40 et 80 caractères |
| `classer` | range chaque carte dans une case | 2 ou 3 cases (30), 3 à 8 cartes (80) |

## Ce que le formateur écrit : `questions.exercice` (jsonb)

- `trous` : `{ "texte": "Un bon [prompt] donne du [contexte].", "intrus": ["virus"] }` : les mots à retrouver sont entre crochets ;
- `relier` : `{ "paires": [{ "gauche": "Prompt", "droite": "La consigne" }] }` ;
- `classer` : `{ "cases": ["Oui", "Non"], "cartes": [{ "texte": "Un prix public", "case": 0 }] }`.

Contrôlé par `exercice_valide` (base), et par les mêmes règles dans l'éditeur (`src/lib/exercices.ts`), le connecteur et la génération par IA (`exercices.ts`, copie identique dans les deux fonctions Edge). **Changer une limite, c'est la changer à ces quatre endroits.**

## Au lancement

`preparer_exercice` sépare l'exercice en deux et mélange, toujours dans un ordre différent de l'original :
- `questions_session.exercice` : ce que la salle reçoit (sans la réponse) ;
- `questions_session.solution` : le tableau des bons numéros, illisible par les participants avant la fermeture.

La réponse d'une personne a la même forme que la solution : un tableau de numéros, un par élément.

## Correction et note partielle

- `reponses.score` : part d'éléments bien placés, de 0 à 1. Quatre sur cinq donnent 0,8.
- La jauge de la salle avance de cette part. `est_correcte` n'est vrai que pour un sans-faute.
- Mode compétition : les points sont multipliés par cette part.
- Deux étiquettes au texte identique sont interchangeables.
- À la fin du temps, ce qui est déjà placé est envoyé, même incomplet : les cases vides comptent zéro.

## Écrans

- **Téléphone** : toucher puis toucher, ou glisser ; les deux marchent toujours, comme le clavier. Une réponse peut être déplacée ou retirée jusqu'à « Valider ». Rappel après fermeture : la bonne réponse et « Tu avais mis ». Jamais de rouge.
- **Projection** : l'énoncé mélangé pendant le temps, puis la solution avec la part de la salle qui a trouvé chaque élément. Animations d'entrée en fondu seulement (`entree-fondu`) : un déplacement fausserait la mesure de `ContenuAjuste`.
- **Couleurs des liens** : `--lien-1` à `--lien-5` dans `src/theme.css`, toujours doublées d'un numéro.

Composants : `src/composants/exercices/`. Tests de la base : `supabase/tests/97b_exercices.sql`.

## Mise en ligne

Dans cet ordre : les deux migrations `20261226…`, les fonctions Edge `mcp`, `generer-questions` et `rapport-email`, puis le site. L'ancien site ignore les nouvelles colonnes ; le nouveau en a besoin.

## Suite prévue

Lot 2 : chasse à l'erreur ; voter, discuter, revoter. Lot 3 : remettre dans l'ordre ; estimer.
