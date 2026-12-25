# Connecteur d'administration (Claude, ChatGPT)

Plan validé par JF le 24/12/2026. Réservé à l'administrateur. Séparé du connecteur des quiz.
Étape 1 : consulter, ajouter et corriger des participants. Étape 2 : actions sensibles, préparées par l'IA et confirmées par un clic dans REVOLia Live.

## Adresse et code

- Adresse : `https://quiz.revolia.be/mcp-administration` (relais `functions/_middleware.js`, routes dans `public/_routes.json`).
- Fonction Edge `supabase/functions/mcp-administration`, déployée avec `verify_jwt = false` : la connexion est vérifiée dans le code.
- Base : migration `20261224200000_admin_ia.sql`, fonctions `admin_ia_*` ; étape 2 : `20261224220000_admin_ia_demandes.sql`. Tests : `supabase/tests/99n_admin_ia.sql` et `99o_admin_ia_demandes.sql`.

## Ce qui protège

1. **Compte** : tout compte qui n'est pas administrateur est refusé avant même la liste des outils.
2. **Application** : interrupteur « Administration » par application (Applications connectées, ou case non cochée à l'autorisation). Éteint au départ.
3. **Verrou en base** : `est_admin()` est faux pour toute application connectée. Le jeton du connecteur des quiz ou d'administration ne peut donc pas appeler les fonctions de l'écran. Les fonctions `admin_ia_*` revérifient compte et application à chaque appel. **Une nouvelle fonction d'administration doit utiliser `est_admin()`**, jamais `est_compte_admin()`.
4. **Organisme** : réglage « Participants accessibles à l'IA », éteint par défaut.
5. **Aperçu** : rien ne s'écrit sans un aperçu enregistré en base (15 minutes, une seule fois, refusé si la liste a changé entre-temps). `enregistrer_apercu` est le seul outil qui écrit dans une liste et il est annoncé comme tel. Les outils `demander_*` ne font que déposer une demande.
6. **Lecture** : une formation à la fois, sans adresses sauf demande, 20 listes par heure.
7. **Clic** : une demande ne s'exécute que depuis l'écran « À confirmer ». Le jeton d'une application est refusé par `admin_ia_confirmer_demande` et `admin_ia_clore_demande`.
8. **Historique** : « Actions de l'IA » (Suivi clients, Organismes), sans nom ni adresse, effacé après 12 mois.

Limite connue : l'accord est demandé par Claude ou ChatGPT. Si la personne y choisit « toujours autoriser » pour `enregistrer_apercu`, la base ne peut pas vérifier qu'elle a lu l'aperçu. C'est pour cela que les actions sensibles demandent un clic dans REVOLia Live.

## Outils : consulter, ajouter, corriger

`verifier_connexion`, `lister_formations`, `lister_organismes`, `lister_formateurs`, `lire_participants`, `preparer_ajout_participants`, `preparer_correction_participant`, `preparer_liste_complete`, `enregistrer_apercu`.

Organisme dont les emails aux participants sont en « Automatique » : l'ajout et la correction deviennent une demande à confirmer, parce qu'un email partirait seul.

## Outils : actions sensibles, « À confirmer »

| Outil | Au clic de JF |
|---|---|
| `demander_retrait_participant` | la personne sort de la liste |
| `demander_ajout_responsable` | écrit dans Notion (« Contacts », « Contact suivi ») |
| `demander_remplacement_responsable` | écrit dans Notion, puis coupe l'accès de l'ancien |
| `demander_acces_responsable` | coupe ou rend l'accès |
| `demander_invitation_formateur` | crée l'invitation ; JF copie le lien, aucun email |
| `demander_formateur_seance` | change le champ « Formateurs » dans Notion |
| `lister_demandes` | lecture : ce qui attend un clic |

- Écran : Suivi clients, onglet « À confirmer » (`/admin/suivi?vue=confirmer`), affiché quand il y a une demande. Le résumé et les effets sont écrits par la base, jamais par l'IA.
- Une demande s'efface après 2 jours ; 20 en attente au plus ; la même demande refaite remplace la précédente. Si la situation a changé entre-temps, le clic est refusé et rien ne bouge.
- Ce qui s'écrit dans Notion passe par le navigateur de JF et la fonction `suivi-contacts` déjà en place : le connecteur n'a aucun accès à Notion. Si Notion ne répond pas, la demande reste, et l'ancien responsable garde son accès.
- L'historique garde « confirmé par toi » ou « refusé par toi », sans nom ni adresse.

## Jamais par ce connecteur

Envoyer ou valider un email, donner des droits d'administrateur, désactiver un formateur, supprimer un organisme, une séance ou une liste, changer les réglages d'un organisme, créer ou déplacer une séance, sortir plusieurs listes d'un coup, donner un lien de réunion.

## Mise en ligne

Dans cet ordre : migration, fonction (`verify_jwt = false`), puis fusion. Ensuite JF ajoute l'adresse dans Claude ou ChatGPT, coche l'administration, et ouvre les organismes voulus.
