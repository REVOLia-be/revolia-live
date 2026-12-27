# Slides et questions dans un seul déroulé

But : ne plus passer d'un diaporama à REVOLia Live. Les slides sont créées dans Claude Design ; REVOLia Live les projette, avec les questions et les ateliers entre elles. L'application n'est pas un éditeur de slides.

## Étape 1 : animer

1. **Déposer** l'export HTML de Claude (Export › More formats › HTML) dans l'éditeur du quiz. Les slides apparaissent en vignettes dans le déroulé, avec leurs notes.
2. **Placer** : les questions se glissent entre les slides. Quand une slide annonce une question « REVOLia Live », l'application propose de mettre la vraie question à sa place (la slide est masquée, pas supprimée). Rien n'est appliqué sans accord.
3. **Projeter** : fondus et apparitions d'origine, au clavier, à la télécommande ou depuis la régie.
4. **Régie** : notes de la slide (en premier sur un téléphone, dont l'écran reste allumé), ce qui vient ensuite, saut direct dans le déroulé.
5. **Remplacer** par une version corrigée : un écran montre les slides nouvelles, modifiées et disparues, et les questions dont la place est à vérifier. Masquages et notes corrigées sont gardés.

Dans l'application, on peut réordonner et masquer les slides et corriger les notes. Le contenu se modifie dans Claude Design. Fichier de 40 Mo et 500 slides au plus.

## Ce que voit la salle

- Avant une question, quand on vient de l'accueil ou d'une slide : « Prêts ? ». Une deuxième pression lance le décompte, puis la question.
- Deux questions qui se suivent : pas de « Prêts ? », la salle a déjà son téléphone en main. Une slide masquée ne compte pas. « Annoncer cette question », dans le déroulé de la régie, montre toujours l'écran.
- Après les résultats (et le classement, en mode compétition), la slide suivante.
- Revenir sur une question déjà posée montre ses résultats et n'efface rien.
- Petit code dans un coin des slides, masquable ; un clic l'agrandit en grand QR, un autre clic revient à la slide.
- Téléphones : « Regarde l'écran » pendant les slides.
- Sans aucune question, la séance se termine par « Merci à tous ! ».
- Les slides gardent leur propre style ; la charte du quiz ne s'y applique pas.

## Sécurité : le fichier n'est jamais exécuté

`src/lib/diapos/lireExport.ts` retire les scripts, les gestionnaires d'événements et les adresses extérieures, puis la page est montrée dans un cadre isolé (`sandbox`, sans script). Les fondus et les apparitions sont décrits dans l'export (`#deck-motion`) ; c'est l'application qui les joue. Les animations d'arrivée propres au lecteur de Claude ne sont pas reprises.

Le format de cet export n'est pas documenté par Claude et peut changer. S'il n'est pas reconnu, l'éditeur refuse le fichier et l'explique ; un support déjà déposé n'est pas touché.

## Données

- `supports` : un support par quiz, visible par son auteur seulement (pas par un administrateur). `diapos[].apres` = identifiant de la question qui précède la slide : une question déplacée emmène les slides qui la suivent.
- `supports_session` : copie figée au lancement. Remplacer ou retirer le support ne change pas une session lancée.
- `sessions.sur_diapos` : vrai pendant les slides.
- Stockage privé `supports`. Un fichier reste jusqu'à ce que son auteur le retire ; `supports_inutiles` ne propose que ceux dont plus aucun quiz ni aucune session en cours ne se sert.

## Position : une slide se pose par-dessus la session

Les étapes d'une session (attente, question, résultats, bilan) ne changent pas. Une slide se montre par-dessus l'attente ou les résultats (`montrer_diapo`), sans toucher aux questions ni aux réponses.

- L'écran change d'abord, l'envoi au serveur suit : sans connexion, les slides continuent. Lancer une question demande le réseau.
- `numero` augmente à chaque changement : un message en retard est ignoré.
- `etape` accompagne la position : quand la session avance, la slide disparaît d'elle-même.
- Page rechargée sans réseau : la projection revient à la même slide, et on peut continuer à avancer (voir ci-dessous).

## Projection rechargée sans connexion (« Animer sans accroc », 26/12/2026)

Dès que la projection est ouverte avec du réseau, elle garde sur l'ordinateur de quoi revenir toute seule. Si le serveur ne répond pas en 3 secondes (tout de suite si l'ordinateur se sait hors ligne), la copie s'affiche. Dès que le réseau revient, le serveur fait foi, et une position de slide qu'il n'avait pas reçue lui est renvoyée.

- **La page elle-même** : `public/projection-hors-ligne.js` (service worker limité aux adresses `/presenter/`) et `src/lib/pageHorsLigne.ts`. Il n'intercepte jamais Supabase ni les autres pages. Pour l'arrêter un jour : remplacer le contenu de ce fichier par `self.registration.unregister()`, sans supprimer le fichier.
- **La session** (état, slides, notes, charte) : `src/lib/secours.ts`. Contenu privé : effacé à la fin de la session, à la déconnexion, au changement de compte et après 7 jours.
- Limites : lancer une question demande toujours le réseau ; la régie, elle, ne se recharge pas sans connexion ; un rechargement forcé (Ctrl + F5) contourne la copie ; les logos d'une charte partenaire peuvent manquer. Il faut avoir ouvert la projection au moins quelques secondes avec du réseau.

## Code et tests

- Règles sans interface : `src/lib/diapos/modele.ts` (ordre, placement, remplacement) et `deroule.ts` (suivant, précédent).
- `node --experimental-strip-types scripts/test-diapos.mjs` et `supabase/tests/98d_diapos.sql`.
- Tests et exemples : support inventé seulement, jamais celui d'un client (dépôt public).

## Étapes suivantes

2. Fait le 26/12/2026 : réseau coupé même après un rechargement, notes en premier sur le téléphone. Reporté par JF : rejouer une question. 3. Minuteurs, support pour les participants, slides sur leur téléphone en option. 4. Placement par Claude, partage entre formateurs, PDF.
