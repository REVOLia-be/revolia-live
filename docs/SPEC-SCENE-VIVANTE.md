# Scène vivante (animations de l'écran projeté)

Demande de JF du 25/12/2026. Une seule idée : **chaque participant est une lumière**. Elle part de son téléphone, rejoint l'écran, se pose quand il répond, puis va dans la réponse choisie.

## Ce que voit la salle

1. **Arrivée** : chaque personne qui rejoint apparaît avec son prénom autour du nombre de participants. Les places restent fixes (lisibilité) et la taille s'adapte, jusqu'à 60 personnes et plus.
2. **Décompte 3, 2, 1** avant l'ouverture de la question. Il se joue avant la commande au serveur : le temps de réponse reste entier.
3. **Question** : l'horloge s'égrène comme du sable, une place se remplit à chaque réponse. Rien d'autre ne bouge pendant la lecture.
4. **Révélation** (5 secondes environ) : les réponses tombent une par une, un silence, un cadre cherche, la bonne réponse s'allume. Un sondage s'arrête à la répartition. Les autres types (échelle, nuage, réponses libres, types futurs) ont une entrée simple.
5. **Téléphone** : « Regarde l'écran » jusqu'à la révélation, pour que la réponse n'y arrive pas avant l'écran.

## Règles

- Les lumières des **résultats** sont toutes identiques et tombent dans un ordre mélangé : personne n'est identifiable.
- Jamais de rouge. Texte projeté ≥ 7:1. Aucune couleur en dur : `--lumiere-1` à `--lumiere-5` dans `src/theme.css`. Charte partenaire : lumières à la couleur du partenaire.
- Tant que la réponse n'est pas révélée, rien dans la page ne la trahit (ni place, ni graisse, ni résumé), et la mise en page ne bouge pas quand elle apparaît.
- « Suivant » pendant une animation la termine, sans passer à la suite.
- Animations calmes : bouton dans la barre de la projection, mémorisé sur l'ordinateur ; par défaut si l'ordinateur demande moins d'animations. Son : coupé au départ, activable au même endroit.
- Aucune bibliothèque ajoutée : dessin sur canvas et sons fabriqués par le navigateur.

## Où c'est dans le code

| Fichier | Rôle |
|---|---|
| `src/composants/scene/moteurScene.ts` | Le moteur (lumières, grains, ondes). Baisse seul sa qualité si l'ordinateur peine, s'endort quand rien ne bouge |
| `src/composants/scene/Scene.tsx` | La scène posée sur la projection, le décompte |
| `src/composants/presentateur/useRevelation.ts` | Le déroulé de la révélation |
| `src/lib/revelation.ts` | Durées, signal de la projection vers les téléphones |
| `src/lib/constellation.ts` | Place des prénoms à l'arrivée |
| `src/lib/reglageScene.ts`, `src/lib/sons.ts` | Réglages mémorisés, sons |

Le signal (canal temps réel `revelation-<session>`) contient seulement l'identifiant de la question, jamais la réponse. S'il n'arrive pas, le téléphone se débloque seul après la durée prévue.

## Limites connues

- Une régie ouverte sur un autre ordinateur que la projection lance la question sans décompte.
- L'aperçu de la régie montre l'état final tout de suite, sans animation.
