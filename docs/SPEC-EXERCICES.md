# Exercices : phrases à trous, relier, classer, chasse à l'erreur, ordre, estimation, vote en deux temps

Six types de question en plus du QCM, du sondage, de l'échelle, du nuage et de la question ouverte. La personne manipule au lieu de choisir. Ils s'animent comme n'importe quelle question : même régie, même temps, même « Pourquoi ? ».

| Type | Ce que la personne fait | Limites |
|---|---|---|
| `trous` | place des mots dans un texte | texte 500 caractères, 1 à 5 trous, 0 à 2 mots en trop, 40 caractères par mot |
| `relier` | relie chaque élément de gauche à un élément de droite | 3 à 5 paires, 40 et 80 caractères |
| `classer` | range chaque carte dans une case | 2 ou 3 cases (30), 3 à 8 cartes (80) |
| `erreur` | marque les passages faux d'un texte | notes de départ 400 (facultatives), 3 à 8 passages (160), 1 à 4 erreurs, au moins un passage juste, correction 120 |
| `ordre` | remet des étapes dans le bon ordre | 3 à 6 étapes, 80 caractères |
| `estimer` | choisit un nombre avec un curseur | nombres entiers jusqu'à 1 milliard, échelle d'au moins 5, marge au plus un quart de l'échelle, unité 30 (facultative) |

Et une option du QCM à une seule bonne réponse : **voter, discuter, revoter** (`questions.deux_tours`), décrite plus bas.

## Ce que le formateur écrit : `questions.exercice` (jsonb)

- `trous` : `{ "texte": "Un bon [prompt] donne du [contexte].", "intrus": ["virus"] }` : les mots à retrouver sont entre crochets ;
- `relier` : `{ "paires": [{ "gauche": "Prompt", "droite": "La consigne" }] }` ;
- `classer` : `{ "cases": ["Oui", "Non"], "cartes": [{ "texte": "Un prix public", "case": 0 }] }` ;
- `erreur` : `{ "source": "Réunion mardi", "passages": [{ "texte": "La réunion a lieu jeudi", "erreur": true, "correction": "mardi" }] }` ;
- `ordre` : `{ "etapes": ["Demander l'accord", "Enregistrer", "Relire"] }`, dans le bon ordre ;
- `estimer` : `{ "valeur": 50, "min": 0, "max": 100, "unite": "entreprises sur 100", "marge": 5 }`.

Contrôlé par `exercice_valide` (base), et par les mêmes règles dans l'éditeur (`src/lib/exercices.ts`), le connecteur et la génération par IA (`exercices.ts`, copie identique dans les deux fonctions Edge). **Changer une limite, c'est la changer à ces quatre endroits.**

## Au lancement

`preparer_exercice` sépare l'exercice en deux et mélange, toujours dans un ordre différent de l'original :
- `questions_session.exercice` : ce que la salle reçoit (sans la réponse) ;
- `questions_session.solution` : le tableau des bons numéros, illisible par les participants avant la fermeture.

Chasse à l'erreur : un texte ne se mélange pas. La salle reçoit les notes, les passages et le **nombre** d'erreurs ; `questions_session.corrections` garde les corrections, illisibles avant la fermeture. L'ordre des passages marqués ne compte pas, et on ne peut pas en marquer plus que le nombre d'erreurs.

Estimation : rien à mélanger. La salle reçoit l'échelle, l'unité, la marge et le pas du curseur (`pas_estimation` : un nombre rond, 200 crans au plus) ; `solution` contient la bonne valeur. Si l'échelle est grande, la marge couvre au moins l'écart entre deux crans.

La réponse d'une personne a la même forme que la solution : un tableau de numéros, un par élément. Ordre : toutes les étapes, toujours. Estimation : `[nombre]`.

## Correction et note partielle

- `reponses.score` : part d'éléments bien placés, de 0 à 1. Quatre sur cinq donnent 0,8.
- Ordre : une étape est juste quand elle est à sa place exacte.
- Estimation : à moins de `marge`, tout compte (`est_correcte`). Au-delà, la note descend avec la distance, jusqu'à 0 à une demi-échelle.
- La jauge de la salle avance de cette part. `est_correcte` n'est vrai que pour un sans-faute.
- Mode compétition : les points sont multipliés par cette part.
- Deux étiquettes au texte identique sont interchangeables.
- À la fin du temps, ce qui est déjà placé est envoyé, même incomplet : les cases vides comptent zéro. Une liste à remettre dans l'ordre ne part seule que si la personne y a touché.

## Voter, discuter, revoter (QCM, `deux_tours`)

Une seule question, trois phases dans `questions_session.phase` : `vote1`, `discussion`, `vote2`.

1. **Premier vote**, sans en parler. La certitude se donne en envoyant : « Je devine », « Je pense que oui », « Aucun doute » (`reponses.certitude`, 1 à 3).
2. À la fin du temps, **discussion** : la question reste ouverte et rien n'est révélé. Seul le formateur voit la répartition du premier vote et un conseil : sous 35 % de bonnes réponses, donner un indice ; de 35 à 70 %, laisser discuter ; au-delà, on peut passer. Le repère de 2 minutes ne ferme rien.
3. **Deuxième vote** (`relancer_vote`), avec un nouveau temps complet. Le premier choix passe dans `premier_vote` ; sans deuxième vote, il compte. La correction, la jauge et les points viennent du dernier vote.

« Montrer les résultats sans revoter » termine la question depuis la discussion. Le résultat projeté montre le vote final, et devant chaque pourcentage celui du premier vote (« 33 % → 75 % ») après la révélation. Le premier résultat n'est jamais envoyé aux téléphones ni projeté pendant la discussion : il influencerait la salle.

## Écrans

- **Téléphone** : toucher puis toucher, ou glisser ; les deux marchent toujours, comme le clavier. Une réponse peut être déplacée ou retirée jusqu'à « Valider ». Rappel après fermeture : la bonne réponse et « Tu avais mis ». Jamais de rouge.
- **Projection** : l'énoncé mélangé pendant le temps, puis la solution avec la part de la salle qui a trouvé chaque élément. Animations d'entrée en fondu seulement (`entree-fondu`) : un déplacement fausserait la mesure de `ContenuAjuste`.
- **Ordre** : seule la poignée se glisse (la page défile avec le reste de la ligne) ; les flèches font la même chose, au doigt et au clavier. Sur l'écran projeté, la liste mélangée n'a pas de numéros.
- **Estimation** : le téléphone n'affiche aucun nombre avant le premier geste, pour ne pas influencer. Après la fermeture, une lumière par estimation, toutes identiques, puis la bonne valeur. `resultats_question` renvoie `estimations` (triées, sans nom) et `mediane`.
- **Couleurs des liens** : `--lien-1` à `--lien-5` dans `src/theme.css`, toujours doublées d'un numéro.

Composants : `src/composants/exercices/`. Vote en deux temps : `VoteEnDeuxTemps.tsx` (téléphone) et `PremierVoteRegie.tsx`. Tests de la base : `supabase/tests/97b_exercices.sql`, `98b_erreur_deux_votes.sql` et `98c_ordre_estimer.sql`.

## Mise en ligne

Dans cet ordre : les migrations (`20261226…` pour le lot 1, `20261227…` pour le lot 2, `20261228…` pour le lot 3), les fonctions Edge `mcp`, `generer-questions` et `rapport-email`, puis le site. L'ancien site ignore les nouvelles colonnes ; le nouveau en a besoin.
