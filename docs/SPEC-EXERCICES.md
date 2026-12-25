# Exercices : phrases à trous, relier, classer, chasse à l'erreur, vote en deux temps

Quatre types de question en plus du QCM, du sondage, de l'échelle, du nuage et de la question ouverte. La personne manipule au lieu de choisir. Ils s'animent comme n'importe quelle question : même régie, même temps, même « Pourquoi ? ».

| Type | Ce que la personne fait | Limites |
|---|---|---|
| `trous` | place des mots dans un texte | texte 500 caractères, 1 à 5 trous, 0 à 2 mots en trop, 40 caractères par mot |
| `relier` | relie chaque élément de gauche à un élément de droite | 3 à 5 paires, 40 et 80 caractères |
| `classer` | range chaque carte dans une case | 2 ou 3 cases (30), 3 à 8 cartes (80) |
| `erreur` | marque les passages faux d'un texte | notes de départ 400 (facultatives), 3 à 8 passages (160), 1 à 4 erreurs, au moins un passage juste, correction 120 |

Et une option du QCM à une seule bonne réponse : **voter, discuter, revoter** (`questions.deux_tours`), décrite plus bas.

## Ce que le formateur écrit : `questions.exercice` (jsonb)

- `trous` : `{ "texte": "Un bon [prompt] donne du [contexte].", "intrus": ["virus"] }` : les mots à retrouver sont entre crochets ;
- `relier` : `{ "paires": [{ "gauche": "Prompt", "droite": "La consigne" }] }` ;
- `classer` : `{ "cases": ["Oui", "Non"], "cartes": [{ "texte": "Un prix public", "case": 0 }] }` ;
- `erreur` : `{ "source": "Réunion mardi", "passages": [{ "texte": "La réunion a lieu jeudi", "erreur": true, "correction": "mardi" }] }`.

Contrôlé par `exercice_valide` (base), et par les mêmes règles dans l'éditeur (`src/lib/exercices.ts`), le connecteur et la génération par IA (`exercices.ts`, copie identique dans les deux fonctions Edge). **Changer une limite, c'est la changer à ces quatre endroits.**

## Au lancement

`preparer_exercice` sépare l'exercice en deux et mélange, toujours dans un ordre différent de l'original :
- `questions_session.exercice` : ce que la salle reçoit (sans la réponse) ;
- `questions_session.solution` : le tableau des bons numéros, illisible par les participants avant la fermeture.

Chasse à l'erreur : un texte ne se mélange pas. La salle reçoit les notes, les passages et le **nombre** d'erreurs ; `questions_session.corrections` garde les corrections, illisibles avant la fermeture. L'ordre des passages marqués ne compte pas, et on ne peut pas en marquer plus que le nombre d'erreurs.

La réponse d'une personne a la même forme que la solution : un tableau de numéros, un par élément.

## Correction et note partielle

- `reponses.score` : part d'éléments bien placés, de 0 à 1. Quatre sur cinq donnent 0,8.
- La jauge de la salle avance de cette part. `est_correcte` n'est vrai que pour un sans-faute.
- Mode compétition : les points sont multipliés par cette part.
- Deux étiquettes au texte identique sont interchangeables.
- À la fin du temps, ce qui est déjà placé est envoyé, même incomplet : les cases vides comptent zéro.

## Voter, discuter, revoter (QCM, `deux_tours`)

Une seule question, trois phases dans `questions_session.phase` : `vote1`, `discussion`, `vote2`.

1. **Premier vote**, sans en parler. La certitude se donne en envoyant : « Je devine », « Je pense que oui », « Aucun doute » (`reponses.certitude`, 1 à 3).
2. À la fin du temps, **discussion** : la question reste ouverte et rien n'est révélé. Seul le formateur voit la répartition du premier vote et un conseil : sous 35 % de bonnes réponses, donner un indice ; de 35 à 70 %, laisser discuter ; au-delà, on peut passer. Le repère de 2 minutes ne ferme rien.
3. **Deuxième vote** (`relancer_vote`), avec un nouveau temps complet. Le premier choix passe dans `premier_vote` ; sans deuxième vote, il compte. La correction, la jauge et les points viennent du dernier vote.

« Montrer les résultats sans revoter » termine la question depuis la discussion. Le résultat projeté montre le vote final, et devant chaque pourcentage celui du premier vote (« 33 % → 75 % ») après la révélation. Le premier résultat n'est jamais envoyé aux téléphones ni projeté pendant la discussion : il influencerait la salle.

## Écrans

- **Téléphone** : toucher puis toucher, ou glisser ; les deux marchent toujours, comme le clavier. Une réponse peut être déplacée ou retirée jusqu'à « Valider ». Rappel après fermeture : la bonne réponse et « Tu avais mis ». Jamais de rouge.
- **Projection** : l'énoncé mélangé pendant le temps, puis la solution avec la part de la salle qui a trouvé chaque élément. Animations d'entrée en fondu seulement (`entree-fondu`) : un déplacement fausserait la mesure de `ContenuAjuste`.
- **Couleurs des liens** : `--lien-1` à `--lien-5` dans `src/theme.css`, toujours doublées d'un numéro.

Composants : `src/composants/exercices/`. Vote en deux temps : `VoteEnDeuxTemps.tsx` (téléphone) et `PremierVoteRegie.tsx`. Tests de la base : `supabase/tests/97b_exercices.sql` et `98b_erreur_deux_votes.sql`.

## Mise en ligne

Dans cet ordre : les migrations (`20261226…` pour le lot 1, `20261227…` pour le lot 2), les fonctions Edge `mcp`, `generer-questions` et `rapport-email`, puis le site. L'ancien site ignore les nouvelles colonnes ; le nouveau en a besoin.

## Suite prévue

Lot 3 : remettre dans l'ordre ; estimer.
