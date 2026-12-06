# Logo de l'organisateur (co-marquage REVOLia × Organisateur) — spécification

Validé par JF le 6/12/2026. Migration : `supabase/migrations/20261206000025_logo_organisateur.sql` ; tests : `supabase/tests/95_logo_organisateur.sql`.

## Principe
- Dans l'éditeur d'un quiz, le formateur peut ajouter le logo de l'organisateur (facultatif). Affiché dans l'en-tête de l'écran projeté et des téléphones : « [logo REVOLia] × [logo organisateur] », hauteur visuelle équivalente.
- Uniquement avec la charte REVOLia (`quiz.charte_id` null). Avec une autre charte : bloc grisé dans l'éditeur avec l'explication « Le logo de l'organisateur s'affiche seulement avec la charte REVOLia. », et rien n'est affiché en salle.
- Rapport email / page rapport : non concernés.
- Un logo (pour fond clair) obligatoire si l'option est utilisée ; une version pour fond foncé facultative. Sur l'écran projeté (fond foncé) : version foncée si fournie, sinon le logo clair posé sur une pastille blanche. Sur téléphone (fond blanc) : logo clair.
- Curseur « Taille du logo » 75-250 % (défaut 100), même logique que les chartes.
- Figé au lancement de la session. Duplication du quiz : copie le logo (mêmes chemins). Connecteur MCP : ne gère pas ce logo. Les fichiers ne sont jamais supprimés du stockage.

## Données
- `quiz.logo_organisateur` text null, `quiz.logo_organisateur_fonce` text null (chemins dans le bucket `organisateurs` : `<uuid formateur>/<uuid>.(svg|png)`, contrôle de format), `quiz.taille_logo_organisateur` smallint not null default 100 (75-250). Contrainte : fonce non nul ⇒ clair non nul.
- Bucket PUBLIC `organisateurs` (2 Mo, svg + png) : lecture publique ; dépôt par un formateur actif uniquement dans son dossier `<auth.uid()>/` (même modèle que les politiques de `quiz-images`) ; aucune suppression par les clients.
- `sessions.organisateur` jsonb null : copie figée au lancement, `{logo_clair: <URL publique>, logo_fonce: <URL publique>|null, taille: n}` ; null si pas de logo OU si la session a une charte.
- `etat_session`, `infos_session`, `charte_par_code` : ajoutent `organisateur` (même forme ; pour charte_par_code quand aucune session en cours : construit depuis le quiz, null si charte).

## Interface
- Éditeur : bloc « Logo de l'organisateur » (près du bloc Charte graphique) : import logo (fond clair) + logo fond foncé facultatif, aperçu « REVOLia × logo » sur fond clair ET sur fond projeté, curseur Taille, bouton « Retirer » (vide les champs, ne supprime pas le fichier). Grisé si charte ≠ REVOLia.
- En-têtes (MiseEnPagePresentateur, MiseEnPageParticipant, EcranAtelierParticipant, écran d'attente du présentateur, EcranPasCommence) : quand pas de charte et `organisateur` présent : logo REVOLia + séparateur « × » discret (couleur atténuée) + logo organisateur, alignés au centre verticalement, hauteur de base = celle du logo REVOLia × taille/100, largeur max raisonnable (pas de débordement). Sans organisateur : rendu strictement identique à aujourd'hui.
