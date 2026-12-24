# Participants d'une formation

Plan validé par JF le 24/12/2026, en trois étapes : 1. la liste (ce document) ; 2. le lien d'inscription et l'espace « Mes formations » ; 3. les emails aux participants.
Rien à voir avec la table `participants`, qui contient les pseudos des quiz en direct.

## Étape 1 : la liste

- **Réglage par organisme**, éteint par défaut : console « Suivi clients », fiche d'un organisme, « Inscriptions dans REVOLia Live ». Éteint : la liste est cachée partout, jamais effacée.
- **Formation** = toutes les séances d'un même parcours (même « Séquence » dans Notion, même organisme), ou une séance seule. On inscrit à toute la formation ; on peut retirer une personne d'un jour.
- **Trois rôles, une seule liste** :

| Qui | Où | Ce qu'il voit et modifie |
|---|---|---|
| Responsable de l'organisme | suivi.revolia.be, fiche d'une séance | les séances confirmées de ses organismes, jusqu'à la fin de la formation |
| Formateur | « Mon planning », fiche d'une séance | ses propres séances confirmées, même dans un parcours partagé |
| Administration | « Suivi clients », fiche d'une séance | toute séance pas annulée, même avant confirmation et après la fin |

- **Saisie** : grille Nom / Prénom / Email, copier-coller depuis un tableur, import CSV avec modèle. Rien n'est enregistré avant « Ajouter ». Un import ajoute, il ne supprime jamais.
- **Doublons** : même nom avec la même adresse (ou une adresse manquante d'un côté) = déjà inscrit. Une adresse partagée par deux personnes est acceptée et signalée.
- **Changer l'adresse** d'une personne crée une nouvelle inscription : ce qui sera attaché à l'ancienne adresse (étape 2) ne suivra jamais.
- **Places** : le nombre indiqué dans Notion, sinon 15. Au-delà : un avertissement, pas un blocage. 300 personnes maximum par formation.
- **Jours passés** : ils ne changent plus, sauf pour l'administration.
- **« Ma liste est complète »** : visible dans la console, et le rappel J-7 à l'organisme ne réclame plus la liste.
- Une séance rattachée après coup à un parcours reçoit les inscrits du parcours si elle n'en a pas ; une personne présente des deux côtés devient une seule ligne.

## Données et sécurité

- Tables `suivi_inscrits`, `suivi_inscriptions`, `suivi_listes_completes`, `suivi_inscrits_journal` : aucune lecture ni écriture directe. Deux portes d'entrée revérifient les droits à chaque demande : `suivi_participants_client` et `suivi_participants_equipe`.
- Une liste appartient à l'organisme : si une séance change d'organisme dans Notion, aucun nom ne suit.
- Seulement nom, prénom et email. Jamais envoyés à Notion. Le client ne voit jamais le nom d'un formateur (« REVOLia » à la place).
- Historique des ajouts, corrections et retraits : administration seulement.
- Tout est effacé 12 mois après la dernière séance (`suivi_purger_inscrits`, chaque nuit).
- L'organisme informe les personnes qu'il inscrit : texte à copier dans la fiche.

Tests : `supabase/tests/99j_suivi_participants.sql` et `scripts/test-participants.mjs`.
