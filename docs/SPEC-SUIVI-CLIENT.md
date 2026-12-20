# Suivi client (organismes de formation) — jalon 1

Validé par JF le 20/12/2026 (plan « Suivi client — plan du jalon 1 »). Première porte d'entrée « suivi », à côté de la porte « quiz » ; les deux seront unifiées plus tard.

## Principe
- JF encode toujours dans Notion « Commandes » (une ligne = une séance). L'application en lit une **copie** toutes les 15 minutes (fonction Edge `synchro-notion`, lecture seule).
- Chaque organisme peut avoir une **page de suivi** ouverte par un lien secret, sans compte : `https://suivi.revolia.be/<lien>` (aussi servie sur `quiz.revolia.be/suivi/<lien>`). Toujours aux couleurs REVOLia, vouvoiement.
- La console d'administration a un onglet **« Suivi clients »** : dernière copie, bouton « Synchroniser maintenant », séances à corriger, un bloc par organisme (page client oui/non, lien, réglage des emails, séances à venir et ce qu'il manque).
- Jalon 2 (pas encore construit) : emails de confirmation et rappels J-7 / J-2 via Resend, réglables par organisme (Automatique / À valider / Jamais), « recevoir un nouveau lien », contacts ajoutés dans l'application recréés dans Notion.

## Règles décidées par JF
- Le client ne voit une séance qu'à partir de « Confirmé » (Facturé et Payé = « Confirmée », jamais le mot « facturé »). Pré-réservations invisibles. Une annulation n'est montrée que si la séance avait été confirmée.
- Jamais : montant, coût, facture, lien Zoom, nom de formateur.
- Participants : « participants prévus » ; « jusqu'à 15 » si le nombre n'est pas connu. « Inscriptions gérées par : Client / REVOLia » (bouton d'encodage des participants prévu plus tard).
- Organisme = relation « Organismes de formation » (plusieurs organismes reliés = à vérifier, rien n'est montré).
- Pas d'import du passé : une séance inconnue dont la date est passée est ignorée.
- Un organisme peut être réglé « pas de page client » (il gère tout lui-même) : ses séances restent visibles dans la console, aucun email ne part jamais.
- Conservation : 5 ans après la dernière séance (purge nocturne `suivi_purger`), puis les contacts orphelins. Mention RGPD en pied de page.

## Notion (créé le 20/12/2026 avec l'accord de JF)
- Base « Séquences » (titre commun), relation double sens « Séquence » dans « Commandes ».
- « Contact suivi » : relation de « Commandes » vers « Contacts » (nom + email du destinataire).
- « Inscriptions gérées par » : choix Client / REVOLia.

## Données (migration 29)
`suivi_organismes` (réglages : `suivi_client`, `mode_email`), `suivi_contacts`, `suivi_sequences`, `suivi_seances` (copie d'une ligne Notion), `suivi_liens` (jeton, un actif par organisme), `suivi_journal` (confirmee, modifiee, annulee, lien_cree, lien_revoque : base des emails du jalon 2), `suivi_synchros`. RLS activée, aucun accès direct : tout passe par les fonctions.
Pont pour l'unification : `sessions.seance_id` (vide par défaut).

## Fonctions
- `suivi_importer(jsonb)`, `suivi_noter_echec(text)` : service_role uniquement (fonction Edge).
- `suivi_par_jeton(uuid)` : anon + authenticated, page client.
- `suivi_admin_tableau()`, `suivi_admin_regler_organisme(uuid, bool, text)`, `suivi_admin_nouveau_lien(uuid)`, `suivi_admin_revoquer_lien(uuid)` : administrateurs.
- Tests : `supabase/tests/99_suivi_client.sql`, `scripts/test-synchro-notion.mjs`.

## Mise en production (à faire avec JF)
1. Appliquer la migration 29.
2. Créer l'intégration Notion en lecture seule, la connecter aux 4 bases, poser les secrets (`supabase/functions/synchro-notion/README.md`), déployer la fonction.
3. Exécuter `supabase/deploiement/planifier_synchro_notion.sql`.
4. Cloudflare : ajouter `suivi.revolia.be` comme domaine personnalisé du projet Pages `revolia-quiz-pages` (le DNS de revolia.be est chez Cloudflare).
5. Fusionner la PR (le site se republie).
