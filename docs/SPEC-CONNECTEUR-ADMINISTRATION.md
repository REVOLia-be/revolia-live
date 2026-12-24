# Connecteur d'administration (Claude, ChatGPT)

Plan validé par JF le 24/12/2026. Réservé à l'administrateur. Séparé du connecteur des quiz.
Étape 1 : consulter, ajouter et corriger des participants. Étape 2 (à venir) : actions sensibles, avec un clic dans REVOLia Live.

## Adresse et code

- Adresse : `https://quiz.revolia.be/mcp-administration` (relais `functions/_middleware.js`, routes dans `public/_routes.json`).
- Fonction Edge `supabase/functions/mcp-administration`, déployée avec `verify_jwt = false` : la connexion est vérifiée dans le code.
- Base : migration `20261224200000_admin_ia.sql`, fonctions `admin_ia_*`. Tests : `supabase/tests/99n_admin_ia.sql`.

## Ce qui protège

1. **Compte** : tout compte qui n'est pas administrateur est refusé avant même la liste des outils.
2. **Application** : interrupteur « Administration » par application (Applications connectées, ou case non cochée à l'autorisation). Éteint au départ.
3. **Verrou en base** : `est_admin()` est faux pour toute application connectée. Le jeton du connecteur des quiz ou d'administration ne peut donc pas appeler les fonctions de l'écran. Les fonctions `admin_ia_*` revérifient compte et application à chaque appel. **Une nouvelle fonction d'administration doit utiliser `est_admin()`**, jamais `est_compte_admin()`.
4. **Organisme** : réglage « Participants accessibles à l'IA », éteint par défaut.
5. **Aperçu** : rien ne s'écrit sans un aperçu enregistré en base (15 minutes, une seule fois, refusé si la liste a changé entre-temps). `enregistrer_apercu` est le seul outil qui écrit et il est annoncé comme tel.
6. **Lecture** : une formation à la fois, sans adresses sauf demande, 20 listes par heure.
7. **Historique** : « Actions de l'IA » (Suivi clients, Organismes), sans nom ni adresse, effacé après 12 mois.

Limite connue : l'accord est demandé par Claude ou ChatGPT. Si la personne y choisit « toujours autoriser » pour `enregistrer_apercu`, la base ne peut pas vérifier qu'elle a lu l'aperçu. C'est pour cela que les actions sensibles de l'étape 2 demanderont un clic dans REVOLia Live.

## Outils de l'étape 1

`verifier_connexion`, `lister_formations`, `lister_organismes`, `lister_formateurs`, `lire_participants`, `preparer_ajout_participants`, `preparer_correction_participant`, `preparer_liste_complete`, `enregistrer_apercu`.

Organisme dont les emails aux participants sont en « Automatique » : ajout et correction refusés, à faire dans REVOLia Live.

## Jamais par ce connecteur

Envoyer ou valider un email, donner des droits d'administrateur, désactiver un formateur, supprimer un organisme, une séance ou une liste, changer les réglages d'un organisme, créer ou déplacer une séance, sortir plusieurs listes d'un coup, donner un lien de réunion.

## Mise en ligne

Dans cet ordre : migration, fonction (`verify_jwt = false`), puis fusion. Ensuite JF ajoute l'adresse dans Claude ou ChatGPT, coche l'administration, et ouvre les organismes voulus.
