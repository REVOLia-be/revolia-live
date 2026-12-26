# Scène vivante (animations de l'écran projeté)

Demande de JF du 25/12/2026. Une seule idée : **chaque participant est une lumière**. Elle part de son téléphone, rejoint l'écran, se pose quand il répond, puis va dans la réponse choisie.

## Ce que voit la salle

1. **Arrivée** : chaque personne qui rejoint apparaît avec son prénom autour du nombre de participants. Les places restent fixes (lisibilité) et la taille s'adapte, jusqu'à 60 personnes et plus.
2. **Décompte 3, 2, 1** avant l'ouverture de la question. Il se joue avant la commande au serveur : le temps de réponse reste entier.
3. **Question** : l'horloge s'égrène comme du sable, une place se remplit à chaque réponse. Rien d'autre ne bouge pendant la lecture.
4. **Révélation** (5 secondes environ) : les réponses tombent une par une, un silence, un cadre cherche, la bonne réponse s'allume. Un sondage s'arrête à la répartition. Les autres types (échelle, nuage, réponses libres, types futurs) ont une entrée simple.
5. **Téléphone** : « Regarde l'écran » jusqu'à la révélation, pour que la réponse n'y arrive pas avant l'écran.
6. **Podium** (mode compétition seulement) : 5e et 4e, 3e, 2e, puis la salle s'assombrit, un silence, et la première marche monte d'un seul élan. À égalité, même marche et même moment.
7. **Bilan** : les lumières remplissent la jauge une par une, les chiffres montent l'un après l'autre.
8. **Image finale** (dernière section du bilan) : les réponses de la séance forment leur nombre, puis le caméléon (le nom de l'organisme sous une charte partenaire), et chaque prénom s'allume autour.
9. **Carte des idées** (question ouverte, facultatif) : des réponses apparaissent en désordre, se changent en lumières, puis les lumières se rassemblent idée par idée. Voir plus bas.

## Règles

- Les lumières des **résultats** sont toutes identiques et tombent dans un ordre mélangé : personne n'est identifiable.
- Jamais de rouge. Texte projeté ≥ 7:1. Aucune couleur en dur : `--lumiere-1` à `--lumiere-5` dans `src/theme.css`. Charte partenaire : lumières à la couleur du partenaire.
- Tant que la réponse n'est pas révélée, rien dans la page ne la trahit (ni place, ni graisse, ni résumé), et la mise en page ne bouge pas quand elle apparaît.
- Chaque section du bilan se joue une seule fois : au retour en arrière ou après un rechargement, elle s'affiche complète.
- « Suivant » pendant une animation la termine, sans passer à la suite.
- Animations calmes : bouton dans la barre de la projection, mémorisé sur l'ordinateur ; par défaut si l'ordinateur demande moins d'animations. Son : coupé au départ, activable au même endroit.
- Aucune bibliothèque ajoutée : dessin sur canvas et sons fabriqués par le navigateur.

## Où c'est dans le code

| Fichier | Rôle |
|---|---|
| `src/composants/scene/moteurScene.ts` | Le moteur (lumières, grains, ondes). Baisse seul sa qualité si l'ordinateur peine, s'endort quand rien ne bouge |
| `src/composants/scene/Scene.tsx` | La scène posée sur la projection, le décompte |
| `src/composants/presentateur/useRevelation.ts` | Le déroulé de la révélation |
| `src/composants/presentateur/useDeroule.ts` | Le déroulé minuté d'une section du bilan (jouée une fois, abrégeable) |
| `src/composants/presentateur/Podium.tsx`, `Final.tsx`, `EcranBilan.tsx` | Podium, image finale, autres sections |
| `src/composants/presentateur/Constellation.tsx` | Prénoms et lumières autour d'un bloc central (arrivée et image finale) |
| `src/lib/revelation.ts` | Durées, signal de la projection vers les téléphones |
| `src/lib/constellation.ts` | Place des prénoms à l'arrivée |
| `src/lib/reglageScene.ts`, `src/lib/sons.ts` | Réglages mémorisés, sons |

Le signal (canal temps réel `revelation-<session>`) contient seulement l'identifiant de la question, jamais la réponse. S'il n'arrive pas, le téléphone se débloque seul après la durée prévue.

## Carte des idées

Pour une question ouverte, une fois les réponses à l'écran (au moins 4) :

1. **Ranger par idées** (régie, ou barre de la projection avec un seul écran) : la question et les réponses partent chez Claude Sonnet, qui propose 2 à 7 idées avec un titre. JF a choisi Claude plutôt qu'un modèle local le 25/12/2026, après comparaison (un petit modèle local confond des avis contraires, ou demande 3 Go sur l'ordinateur). Sous 4 réponses affichées, le bouton reste visible mais inactif, et dit pourquoi (essai de JF du 26/12/2026 : le bouton caché ne s'expliquait pas).
2. **Relire** : dans la régie, le formateur change un titre, déplace une réponse, crée ou réunit des idées. Rien n'est projeté avant son clic.
3. **Projeter la carte** : une île par idée, une lumière par réponse. Puis « Idée suivante » montre toutes les réponses d'une idée. « Revenir aux réponses » rend l'affichage habituel.

À savoir :

- **Confidentialité** : aucun pseudo ni identifiant n'est envoyé, seulement la question et les textes numérotés. Un participant peut toutefois avoir écrit un nom dans sa réponse. Les réponses masquées ne partent pas.
- **Coût** : environ 2 centimes pour 20 à 30 réponses, 7 centimes pour 100 réponses longues. 6 demandes au plus par question.
- **Panne** (Claude indisponible, délai dépassé, réponse illisible) : un message au formateur, et les réponses restent affichées comme d'habitude.
- Une réponse oubliée par Claude, ou démasquée ensuite, va dans « Autres idées » : personne ne disparaît. Une réponse masquée quitte la carte tout de suite.
- Le pied de la carte dit toujours « Idées regroupées avec l'aide de l'IA ».
- Animation jouée une seule fois, « Suivant » la termine. Version calme : points immobiles.

| Fichier | Rôle |
|---|---|
| `supabase/migrations/20261226120000_cartes_idees.sql` | Table `cartes_idees` (illisible en direct) et ses fonctions, réservées au formateur de la session |
| `supabase/functions/ranger-idees/` | L'appel à Claude (`index.ts`), la consigne et le contrôle du résultat (`idees.ts`) |
| `src/lib/idees.ts` | L'état de la carte, partagé par la régie et la projection |
| `src/composants/regie/CarteIdeesRegie.tsx` | La relecture |
| `src/composants/presentateur/CarteIdees.tsx` | L'affichage projeté et son animation |

Ordre de mise en ligne : la migration, la fonction Edge `ranger-idees` (`verify_jwt = true`, secret `ANTHROPIC_API_KEY` déjà posé pour `generer-questions`), puis le site.

## Limites connues

- Une régie ouverte sur un autre ordinateur que la projection lance la question sans décompte.
- L'aperçu de la régie montre l'état final tout de suite, sans animation : le formateur y voit donc le podium avant la salle.
