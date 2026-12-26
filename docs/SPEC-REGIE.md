# Régie formateur et projection séparées (lot 2, 12/12/2026)

Une seule session, deux vues.

| Vue | Adresse | Pour qui | Contenu |
|---|---|---|---|
| Régie | `/formateur/regie/:sessionId` | l'ordinateur du formateur | état, temps, commandes, déroulé, présence, carte des idées (questions ouvertes), modération, aperçu de la projection, écran noir, écran clair/foncé, export CSV (session terminée) |
| Projection | `/presenter/:sessionId` (adresse historique) | le projecteur | uniquement ce que voit la salle : accueil + QR, question, résultats, classement (compétition), atelier, bilan, fin |

## Parcours

0. Au lancement, le formateur choisit **J'anime avec : Un seul écran / Deux écrans** (mémorisé sur l'ordinateur, `src/lib/modeAnimation.ts`, « Deux écrans » par défaut). Un seul écran : le lancement ouvre directement la projection, et le bouton principal de reprise y renvoie aussi. Deux écrans : parcours ci-dessous.

1. Mes présentations → **Lancer** : `lancer_session` crée la session (une seule fois), puis ouvre la **régie**.
2. Régie → **Ouvrir la projection** : ouvre `/presenter/:id` dans une fenêtre séparée (au clic, donc autorisé par les navigateurs). Si le navigateur la bloque, la régie affiche un lien à ouvrir ou à copier. Consigne : « Déplace cette fenêtre sur le projecteur, puis passe en plein écran (touche F). »
3. Mes présentations (bandeau) et Mes sessions : pour une session en cours, **Reprendre la régie** et **Reprendre la projection** (les deux, la vue habituelle de l'ordinateur en premier, l'autre dans sa propre fenêtre), et **Terminer la session…** avec confirmation (RPC `archiver_session`). Pour une session terminée, **Consulter** (ouvre la page Résultats) et **Voir la projection**. Consulter une session terminée ne la relance jamais (aucune commande de déroulé n'est proposée).

## Règles

- **L'état vient toujours du serveur** (`etat_session` + temps réel), pour la régie, la projection et les téléphones (`useEtatSession`, inchangé).
- **La projection pilote aussi (16/12/2026, animation avec un seul écran)** : une barre de commandes discrète apparaît en bas à droite quand la souris bouge (action du moment, retour, Écran noir, Plein écran, « Ouvrir la régie » si aucune régie n'est ouverte, « Mes présentations » en fin de session) et disparaît après 3 s avec le curseur. La télécommande et le clavier y font la même chose que dans la régie, plus `F` (plein écran). Les commandes sont partagées (`src/lib/pilotageSession.ts`) et gardées par l'étape : régie et projection peuvent être ouvertes en même temps. L'aperçu, l'export, l'exclusion et le coup de cœur restent réservés à la régie.
- **Commandes gardées** : la régie passe par `piloter_session(p_session, p_commande, p_etape)` (migration 28). La fonction vérifie le formateur, verrouille la session, compare l'étape vue à l'écran (`etat:id_question`) à l'étape réelle, puis appelle la fonction métier habituelle (`ouvrir_question`, `fermer_question`, `passer_au_bilan`, `terminer_session`, `revenir_question_precedente`, `afficher_classement`). Commande dépassée (double clic, télécommande trop rapide, deuxième régie en retard) : refus sans effet, code `55000` + indice `etape_depassee` ; la régie affiche « La session avait déjà avancé… ». **Ne pas utiliser le code 40001** : PostgREST rejoue sans fin les transactions qui échouent avec ce code.
- **Fin du temps** : à 0 + 1,5 s, la régie ET la projection demandent la fermeture de la question (gardée par l'étape : la première passe, l'autre est refusée sans effet). La fin du temps ne dépend donc ni du nombre de fenêtres ni d'une fenêtre en arrière-plan.
- **Télécommande de présentation** : elle agit sur la fenêtre qui a le focus. Dans la régie : → / Page suivante = action principale, ← = retour (question précédente ou section précédente du bilan), `B` = écran noir, `N` / ← = pages du mur de réponses, ou idées de la carte. Arrêter une question avant la fin, terminer un atelier ou terminer le quiz demandent deux pressions. Les mêmes touches agissent sur la projection quand c'est elle qui a le focus.
- **Réglages d'affichage locaux** (comme avant, ils vivaient dans la page projetée) : écran noir, page du mur de réponses, section du bilan. Ils passent entre la régie et la projection (dans les deux sens) par un `BroadcastChannel` (`src/lib/canalProjection.ts`), donc seulement entre fenêtres du même navigateur, sur le même ordinateur. Écran clair/foncé : `localStorage` + évènement `storage` (`src/lib/projection.ts`).
- **Aperçu dans la régie** : la vraie page de projection en miniature (`/presenter/:id?apercu`, iframe 1920 × 1080 réduite), sans clavier, sans barre d'outils. Ce que montre l'aperçu est donc exactement ce que reçoit la projection.
- **Régie sur téléphone et tablette (24/12/2026)** : le bloc Pilotage reste collé en bas de l'écran, l'aperçu et le déroulé défilent au-dessus. Sur ordinateur (`lg`), les deux colonnes ne changent pas. L'aide sur la télécommande n'est affichée que sur ordinateur.
- **Suivi d'atelier sur téléphone (24/12/2026)** : une carte par participant, bouton « J'arrive » puis « Résolu » toujours visible ; tableau à partir de `md`.
- **Atelier en cours (24/12/2026)** : le bloc Pilotage dit combien de personnes ont demandé de l'aide (« 1 personne a besoin de toi ») et porte le bouton « Suivre les participants ».
- **Page Résultats (24/12/2026)** : `/formateur/resultats/:id` (`src/pages/Resultats.tsx`), ouverte par « Consulter » dans Sessions et proposée en fin de quiz (régie et barre de la projection). Lecture seule, mêmes chiffres que l'écran projeté (`resultats_question`, donc questions fermées seulement), plus les textes rendus pendant les ateliers, qui ne sont pas dans l'export CSV. Pas de classement ni de total par personne. Les pseudos sont masqués à l'ouverture (case « Afficher les pseudos »), car avec un seul écran la page peut s'ouvrir devant la salle. Une réponse ouverte masquée en régie n'y apparaît pas.
- **Accès** : régie et projection exigent un formateur connecté qui anime la session (`etat_session` et `verifier_animateur`, inchangés). Aucun nouveau lien public, aucun jeton de partage. L'exclusion et le ♡ n'existent que dans la régie.
- **Masquer depuis la projection (24/12/2026)** : sous la souris seulement, un bouton « Masquer » apparaît sur une réponse ouverte, un mot du nuage ou un pseudo (accueil, classement, podium, mentions) ; il disparaît avec le curseur et n'existe pas dans l'aperçu. Une réponse est masquée sur le serveur (`masquer_reponse`, comme dans la régie). Un pseudo ou un mot est masqué à l'écran seulement (`src/lib/masquage.ts`, `localStorage`, identifiant du participant et jamais son pseudo) : la personne reste dans la salle, son pseudo devient « Participant » au classement, et la régie propose « Réafficher ». Les résultats et l'export ne changent pas.

## Limites connues

- Régie et projection sur deux ordinateurs différents : la session fonctionne, mais l'écran noir, les pages du mur, les sections du bilan, les pseudos et les mots masqués ne suivent pas (ils passent par le navigateur).
- Projection ouverte seule (ancien favori `/presenter/...`) : elle affiche la session mais rien ne s'y pilote ; la barre « Ouvrir la régie » apparaît au chargement et au mouvement de la souris.
- L'aperçu de la régie charge une deuxième fois l'état de la session (une petite requête de plus toutes les 10 s).
