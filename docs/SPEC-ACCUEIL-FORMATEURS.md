# Accueil d'un nouveau formateur

Demande et accord de JF : 23/12/2026. But : qu'un formateur prenne REVOLia Live en main seul, sans tomber sur « Accès refusé ». La culture, la pédagogie et le contrat ne sont pas traités ici.

## 1. L'invitation (Administration → Formateurs)

- JF choisit une fiche « Formateurs » de Notion qui n'a pas encore de compte, ou « Une autre personne » (nom et adresse). Une fiche sans adresse ne peut pas être invitée : on la complète d'abord dans Notion.
- Avec une fiche, JF règle aussi les rappels J-7/J-2 (activés par défaut).
- **L'application n'envoie rien.** JF copie le lien et le met dans son propre message. Le lien préremplit l'adresse sur la page de connexion ; il ne donne aucun accès, il faut toujours ouvrir l'email de connexion reçu à cette adresse.
- À la première connexion avec cette adresse vérifiée, le compte formateur est créé et l'invitation disparaît. Une invitation en attente peut être annulée. Un compte désactivé ne se réactive jamais par invitation.
- Sans fiche Notion à son adresse, la personne utilise les quiz mais pas l'agenda ni « Mes jours ». JF en est prévenu avant d'inviter, dans les invitations en attente et dans la liste des formateurs ; la personne lit que ces étapes s'ouvriront plus tard, sans rien avoir à faire. Dès que la fiche existe, tout s'ouvre à la synchronisation suivante (15 minutes).
- La liste des formateurs montre où en sont les personnes invitées (« 2 étapes sur 3 · reste : répétition, agenda »).

## 2. « Bien démarrer » (`/formateur/bien-demarrer`)

Trois étapes mènent à la première session (plan validé par JF le 26/12/2026). Elles seules comptent dans la progression. Aucune n'est obligatoire. Elles se cochent d'après ce qui a vraiment été fait, et le restent :

| Étape | Faite quand |
|---|---|
| Voir ce que vit la salle | une session avec au moins un participant est allée jusqu'au bout |
| Préparer ta présentation | une présentation a un titre, et trois questions à soi ou des slides |
| La répéter une fois | une session de sa propre présentation, avec au moins un participant, est allée jusqu'au bout |

« Ton compte » est à part, hors progression : nom confirmé, agenda qui a lu l'adresse d'abonnement au moins une fois, au moins un jour indiqué dans « Mes jours ».

« Préparer » demande de quoi on part : un modèle de quatre questions (conseillé), ses slides, un document pour les propositions de l'IA, ou une page vide. La présentation est créée sans titre : tant qu'elle n'en a pas, l'étape propose « Continuer » au lieu d'en créer une autre. « Répéter » lance la dernière présentation modifiée qui a un titre et un contenu à soi.

« Pour aller plus loin », sans case à cocher : une deuxième démonstration (relier, classer, ordre, estimer) et l'aide-mémoire « Le jour de ta session ».

« Mes jours » fait foi pour les disponibilités. Ce qui mène à une autre page s'ouvre dans un nouvel onglet ; au retour sur « Bien démarrer », les étapes faites se cochent sans recharger. Contact affiché : Victorien pour la technique, JF pour le reste.

Un formateur invité arrive sur cette page à sa première connexion. Tant que tout n'est pas fait, le lien est en tête du menu et un rappel d'une ligne figure dans « Mes présentations ». Ensuite le lien passe en bas du menu. Les formateurs plus anciens ont la page, sans rappel.

Les démonstrations et la répétition s'ouvrent avec « Un seul écran » déjà coché, sans « Mode par table », et ne changent pas le réglage des vraies animations. L'adresse porte `?essai` : à la fin, la projection et la régie proposent « Revenir à Bien démarrer » au lieu de « Mes présentations » (`src/lib/essai.ts`).

Une fois les trois étapes faites, « Ne plus afficher » retire la page du menu et ramène à « Mes présentations ». Le choix est propre à chaque formateur et le suit d'un appareil à l'autre. « Préférences » (`/formateur/preferences`, bas du menu) permet de la remettre, ou de la masquer avant la fin (le rappel disparaît aussi). On y change aussi son nom. La page reste ouvrable par son adresse.

## 3. Technique

- Migration `20261223100000_accueil_formateurs.sql` : tables `formateurs_invitations` et `formateurs_accueil`, lues et écrites seulement par fonctions. `20261223120000_accueil_sans_fiche.sql` ajoute le signalement, `20261223140000_accueil_masquer.sql` « Ne plus afficher », `20261231120000_accueil_premiere_session.sql` la répétition et les nouvelles règles. Tests : `supabase/tests/99i_accueil_formateurs.sql`.
- Démonstrations et modèle : `src/lib/demonstrations.ts`. Les énoncés des deux démonstrations sont recopiés dans la fonction `question_de_demonstration` : les changer aux deux endroits.
- Mise en ligne : la migration **avant** le site.
