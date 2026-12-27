# Après la session : une fiche et trois exercices

But : ancrer ce qui a été appris, et garder un lien utile avec REVOLia pendant la semaine qui suit.

## Le parcours du participant

1. **Fin de session, sur le téléphone** : « Que vas-tu essayer en premier ? ». Une action au choix, ou la sienne. Aucun email demandé.
2. **La fiche** (`/fiche/:jeton`, sans compte) : première action, l'essentiel, le prompt du jour. Elle vit aussi longtemps que la session (90 jours).
3. **S'il le veut**, il laisse son email, ou ajoute les trois dates à son agenda sans donner d'adresse.
4. **J+1 « Se souvenir »** : un exercice corrigé. **J+3 « Essayer »** : un prompt à utiliser sur son vrai travail. **J+7 « Faire le point »** : a-t-il essayé sa première action ? Jamais le week-end, 8h30, deux jours d'écart au moins (`apres_dates`).
5. **Après J+7 seulement**, et seulement depuis le lien reçu par email : un second accord, séparé, pour les nouvelles de REVOLia.

Quand la fiche est proposée, elle remplace le rapport par email : une seule adresse demandée.

## Qui y a droit : deux réglages, éteints par défaut

- **Par organisme** (Suivi clients, fiche de l'organisme) : exclu ou autorisé. L'organisme commande : tant qu'il est exclu, aucune de ses formations ne peut être activée.
- **Par formation** (fiche de la séance) : activée ou non. Sur plusieurs jours, activer seulement le dernier.

Le choix de chaque organisme vit dans l'application, jamais dans ce dépôt public.

`apres_refus(session)` rend la raison du refus, ou rien si tout est en ordre. Elle est rejouée à l'affichage, à l'inscription, à chaque réponse **et avant chaque email**. Dans le doute, elle refuse : pas de groupe choisi, séance non confirmée ou d'un autre jour, nom d'un organisme exclu dans le titre ou la charte, séance d'un organisme exclu au même moment. Exclure un organisme en cours de route annule les envois prévus, efface les adresses et ferme les fiches.

## Le formateur

- **Préparer** : `/formateur/quiz/:id/apres`, lien dans l'onglet « Accès ». Écrit une fois par présentation, rien n'est proposé tant que ce n'est pas validé. La copie est figée quand le participant ouvre sa fiche.
- **Lancer** : il indique quel groupe est dans la salle. Toutes les séances du jour sont montrées, y compris celles des organismes exclus, pour choisir le vrai groupe. Un oubli se corrige dans les résultats.
- **Résultats** : des totaux seulement, jamais un nom ni une adresse.

## Données et sécurité

- Deux jetons : celui de la salle et celui de l'email. Le second change avec l'adresse, ne s'affiche jamais dans la salle, et lui seul permet d'accepter les nouvelles.
- Inscription impossible sans adresse de politique de confidentialité (Administration, Rapport & suivi).
- Trois changements d'adresse au plus par fiche. Un texte libre qui ressemble à une adresse web n'est jamais repris dans un email.
- Arrêt en un clic, depuis l'email ou la messagerie (`List-Unsubscribe`) : adresse effacée tout de suite. Sinon, effacée 30 jours après le dernier exercice (`apres_purger`, chaque nuit).
- La solution de l'exercice n'est rendue qu'une fois la réponse donnée.

## Mise en ligne

1. Migration `apres_session`.
2. Fonction Edge `apres-session` (`verify_jwt = false`). Secrets déjà en place : `RESEND_API_KEY`, `RAPPORT_EXPEDITEUR`, `SYNCHRO_SECRET`, `SITE_URL`.
3. Planification : `supabase/deploiement/planifier_emails_apres.sql`.

Tests : `supabase/tests/98h_apres_session.sql` et `node --experimental-strip-types scripts/test-gabarit-apres.mjs`.
