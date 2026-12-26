# Question précédente + mode compétition (points et classement) — spécification

Validé par JF le 30/11/2026. Contrat entre la base et l'interface.
Migration : `supabase/migrations/20261130000022_precedente_competition.sql` ; tests : `supabase/tests/80_precedente_competition.sql`.

## A. Revenir à la question précédente

But : le formateur est passé trop vite à la question suivante et veut revoir les résultats de la précédente. Personne ne peut répondre à nouveau à une question déjà fermée.

### RPC `revenir_question_precedente(p_session uuid) → etat_session` (formateur animateur ou admin)
- « Question de référence » = la question courante.
- Si `etat = 'question'` (la question courante est ouverte) : on **annule** cette question : ses réponses sont supprimées (et, pour un atelier, progression/rendus de cet atelier), `ouverte_le` et `fermee_le` remis à null (elle pourra être reposée plus tard normalement), `fin_reponses_le` null. Puis on affiche les résultats de la question posée juste avant (plus grand `ordre` < ordre de la question annulée, parmi celles dont `fermee_le` n'est pas null).
- Si `etat = 'resultats'` : on affiche les résultats de la question fermée précédente (plus grand `ordre` < ordre courant parmi les questions fermées).
- « Afficher les résultats » d'une question = `etat = 'resultats'`, `question_courante_id = <elle>`, `affichage = 'resultats'`, `rendu_projete_id = null`. Rien d'autre ne change (réponses, jauge, mentions, points intacts).
- Erreurs : pas de question précédente → « Il n'y a pas de question précédente. » ; `etat` ∈ {attente, bilan, terminee} → « Impossible de revenir en arrière maintenant. ».
- Les paliers de jauge déjà célébrés ne sont pas re-célébrés.

### Avancer ensuite : `ouvrir_question(p_session, null)` (modifiée)
- Si `etat = 'resultats'` et qu'il existe une question **déjà fermée** d'ordre supérieur à la question courante : on affiche les résultats de la première d'entre elles (pas de réouverture). Sinon comportement actuel (ouvrir la première question jamais ouverte).
- Ainsi « Suivante » après un retour en arrière ramène là où on en était.

### RPC `annuler_question` : non (couvert par revenir_question_precedente).

### Interface
- Écran présentateur : bouton « ← Question précédente » visible en `question` et `resultats` quand une question précédente fermée existe (`etat_session` expose `a_question_precedente: bool` côté formateur). Si la question ouverte a déjà des réponses : confirmation « N personnes ont déjà répondu à cette question. Revenir en arrière efface ces réponses ; tu pourras la reposer ensuite. Continuer ? ».
- Télécommande : la touche « précédent » (PageUp/←/↑) = question précédente, avec double pression (comme « arrêter ») quand une question est ouverte ; en résultats, une seule pression. Le défilement du mur paginé garde la priorité quand il existe.
- Téléphones : rien de spécial, ils suivent `etat_session` (résultats de la question affichée).

## B. Mode compétition (option par quiz, éteinte par défaut)

L'outil reste **coopératif par défaut**. Le mode compétition est un choix explicite du formateur, quiz par quiz. La jauge collective, les mentions et le bilan restent actifs dans les deux modes.

### Données
- `quiz.mode_competition boolean not null default false` (éditable par le propriétaire comme les autres champs du quiz) ; copié dans `sessions.mode_competition` au lancement (figé pour la session). Duplication de quiz : copié.
- `reponses.points integer not null default 0`, calculé par `repondre` au moment de la réponse (le serveur connaît la solution) — seulement si `sessions.mode_competition`.
- `sessions.affichage text not null default 'resultats'` ∈ {'resultats','classement'}.

### Barème
- QCM (une réponse) et QCM plusieurs réponses : bonne réponse (pour le multiple : exactement toutes les bonnes et aucune mauvaise) = `500 + round(500 × (1 − t / duree))`, borné entre 500 et 1000, où `t` = secondes entre `ouverte_le` et la réponse, `duree` = `duree_secondes` de la question. Mauvaise réponse = 0. Jamais de points négatifs.
- Échelle, nuage, question ouverte : 100 points de participation (une seule fois par question, sur la première réponse, rang 1).
- Atelier : 0.
- Questions annulées par « revenir en arrière » : leurs réponses (et leurs points) sont supprimées.
- Participants exclus : jamais classés.

### Classement
- Score = somme des points. Rang = `rank()` sur le score décroissant (ex æquo = même rang). Les participants à 0 point sont classés aussi.
- RPC `afficher_classement(p_session uuid, p_afficher boolean)` (formateur) : uniquement en mode compétition et en `etat = 'resultats'` ; met `affichage = 'classement'` ou `'resultats'`. Tout changement d'état (ouvrir_question, revenir…, passer_au_bilan) remet `affichage = 'resultats'`.
- `etat_session` (si `mode_competition`) ajoute `competition: { affichage, top: [{rang, pseudo, score}] (5 premières places au plus — top visible par tous, formateur et participants), nb_classes }` et, pour le participant, `mon_classement: { score, rang, nb_classes, points_derniere_question }` (`points_derniere_question` = points gagnés à la question courante, une fois fermée ; null pendant la question). Jamais la liste complète, jamais les derniers.
- **Petit groupe (24/12/2026, décision de JF)** : trois premières places sous dix participants, cinq à partir de dix, jamais un score de 0. Règle unique côté serveur, `classement_premiers`, pour l'écran, les téléphones et le podium. L'accueil annonce « Quiz avec points : les premiers pseudos seront affichés. » ; le téléphone dit « Ta place : 4 sur 23 ».
- Bilan (mode compétition) : `bilan.podium` = top 5 avec scores.
- Export CSV (formateur) : colonne `points` par réponse.

### Interface
- Éditeur du quiz : interrupteur « Mode compétition (points + classement) » avec l'explication : « Les participants gagnent des points (bonne réponse + rapidité). Le top 5 est projeté ; chacun voit son score et son rang sur son téléphone. Désactivé, le quiz reste 100 % coopératif. » Badge « Compétition » sur la carte du quiz dans Mes présentations.
- Écran projeté, en résultats : bouton « Classement » (et touche « suivant » : résultats → classement → question suivante, quand le mode est actif). Écran classement : top 5 animé (barres ou cartes, pseudo + score, 1re place mise en valeur), sans afficher les autres. Bilan : podium (3 premières places en marches, 4e et 5e en dessous) **puis** la jauge/mentions habituelles.
- Téléphone : en résultats, « +840 points » (ou « 0 point cette fois — la prochaine sera la bonne ! ») et « Ton score : 2 340 · Tu es 4e sur 23 ». Au bilan : score final et rang. Ton toujours bienveillant, aucune couleur rouge.
- Rapport par email : inchangé (pas de points).

## Hors périmètre
Classement par tables, points bonus de série, connecteur MCP (le réglage se fait dans l'éditeur).
