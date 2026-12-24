# Participants d'une formation

Plan validé par JF le 24/12/2026, en trois étapes : 1. la liste ; 2. le lien d'inscription et l'espace « Mes formations » ; 3. les emails aux participants.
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
- **Changer l'adresse** d'une personne crée une nouvelle inscription : les séances de « Mes formations » restent à l'ancienne boîte mail, elles ne suivent jamais.
- **Places** : le nombre indiqué dans Notion, sinon 15. Au-delà : un avertissement, pas un blocage. 300 personnes maximum par formation.
- **Jours passés** : ils ne changent plus, sauf pour l'administration.
- **« Ma liste est complète »** : visible dans la console, et le rappel J-7 à l'organisme ne réclame plus la liste.
- Une séance rattachée après coup à un parcours reçoit les inscrits du parcours si elle n'en a pas ; une personne présente des deux côtés devient une seule ligne.

## Étape 2 : le lien d'inscription et « Mes formations »

**Lien commun par formation.** Le responsable, le formateur ou l'administration le crée dans la fiche d'une séance, puis le colle dans son propre message : l'application n'envoie pas ce lien elle-même. Il se remplace ou s'arrête à tout moment ; les demandes pas encore confirmées tombent avec lui.

1. `suivi.revolia.be/inscription/<jeton>` : titre, jours, horaires et organisme. Jamais de lieu, de lien de réunion ni de nom. La personne tape prénom, nom et email.
2. Elle reçoit un email « Confirmez votre inscription » (24 heures, une seule fois). Le nom tapé n'y figure pas : tant que la boîte n'est pas confirmée, n'importe qui a pu l'écrire.
3. `…/inscription/confirmer#<jeton>` : elle relit le nom, puis clique. C'est seulement là qu'elle est inscrite et connectée pour 30 jours.

- Le lien se ferme seul quand les places sont prises (nombre indiqué dans Notion, sinon 15), quand la liste est déclarée complète, quand la formation est finie ou annulée, ou quand les inscriptions sont éteintes pour l'organisme.
- Limites : 3 demandes par adresse et par heure (5 par jour), 60 par lien et par heure (200 par jour), 300 par heure en tout.

**« Mes formations »** (`suivi.revolia.be`, `src/composants/suivi/MesFormations.tsx`) : date, horaire, lieu, « En ligne » avec le lien de réunion (étape 3), « Annulée » le cas échéant. Une personne ajoutée à la main ou par fichier s'y connecte aussi, avec son adresse. Une adresse à la fois responsable et participante a les deux espaces.

**Personne ne récupère le profil d'un autre**
- Un profil appartient à une boîte mail : il n'y a ni compte ni mot de passe, seulement la preuve qu'on lit cette boîte.
- Boîte partagée : l'accès va à la première personne inscrite avec cette adresse. Les suivantes restent sur la liste, sans accès, et la fiche le signale.
- La réponse est la même, et part aussi vite, que l'adresse soit connue ou non (l'email part après la réponse).
- Le serveur ne garde que l'empreinte des jetons de confirmation et de connexion. Le lien commun est gardé en clair : il doit pouvoir être recopié, et il n'ouvre qu'un formulaire.

Mise en production, dans cet ordre : migration ; fonction `suivi-acces` (sans vérification JWT) ; fusion.

## Étape 3 : les emails aux participants

**Réglage par organisme**, éteint par défaut, que seule l'administration change : fiche d'un organisme, « Emails aux participants » (Jamais / À valider / Automatique). Indépendant de la page client. Il demande « Inscriptions dans REVOLia Live » ; éteindre les inscriptions l'éteint aussi, et il faudra le rallumer exprès.

| Email | Quand | En « Automatique » |
|---|---|---|
| Inscription | une heure après l'ajout (le temps de corriger), un seul email pour tout le parcours | part seul |
| Rappel J-7 | 8 h, en semaine ; pas aux personnes prévenues de leur inscription depuis moins de 2 jours | part seul |
| Rappel J-2 | 8 h, en semaine, avec le lien de réunion | part seul, sauf lien d'un service inconnu |
| Changement (date, horaire, lieu, ou lien déjà envoyé) | dès que Notion est relu | attend toujours la validation |
| Annulation | dès que Notion est relu | attend toujours la validation |

- **Un clic par séance** : une ligne de `suivi_emails` = un envoi à un groupe (« 12 participants »). Chaque personne reçoit son propre email, avec son prénom et ses séances ; aucune autre adresse visible. Le résultat est noté personne par personne (`suivi_envois_participants`) : « Renvoyer » n'écrit qu'à celles qui manquent.
- **À l'activation**, rien d'ancien n'est annoncé : les personnes déjà inscrites reçoivent seulement les rappels et les changements à venir.
- **Réponses** : au premier contact suivi de la séance, sinon à l'adresse de réponse de l'administration. Pas de copie cachée (chaque destinataire compte dans le quota de Resend).
- **Adresse qui ne marche pas** : signalée dans la console et dans la liste de l'organisme, plus jamais utilisée tant qu'elle n'est pas corrigée.
- **Limite de Resend atteinte** : l'envoi s'arrête, les personnes restantes passent en « Pas parti ».
- L'organisme voit, dans la fiche d'une séance, quels emails sont partis, quand et à combien de personnes.

**Lien de réunion** (Zoom, Teams, Meet, Webex, Circle, autres). Dans Notion « Commandes », champ « url Zoom » pour tous les services ; sinon « url revolia campus » ; sinon une adresse dans « Lieu ». Le lien d'animateur de Zoom et les adresses d'images sont refusés.
- Il ne va qu'aux personnes inscrites : rappel J-2, inscription à partir du J-2, changement, et « Mes formations ». Jamais sur la page du lien commun, la page de l'organisme ni l'abonnement agenda.
- Service inconnu : le rappel attend la validation, et « Mes formations » ne montre le lien qu'après cet envoi.
- Séance en ligne sans lien : le rappel J-2 ne part pas, et la console dit pourquoi.

Code : `supabase/functions/suivi-emails/` (`participants.ts` envoie et lit les retours, `gabarit-participants.ts` écrit les emails). Envoi par 5, environ 7 par seconde (Resend en accepte 10), une clé d'idempotence par personne.

**Mise en production**, dans cet ordre :
1. migration `suivi_emails_participants` ;
2. fonctions `suivi-emails` et `synchro-notion` (sans vérification JWT) ;
3. fusion ;
4. dans Resend, « Webhooks » : adresse de la fonction `suivi-emails`, événements `email.bounced`, `email.complained`, `email.suppressed`, `email.failed` ; copier le secret dans Supabase, Edge Functions, Secrets, sous le nom `RESEND_WEBHOOK_SECRET`. Sans lui, tout part, mais une adresse refusée après coup n'est pas signalée.

Avant d'activer un premier organisme : formule Resend suffisante (gratuite : 100 emails par jour, tous emails confondus) et accord de l'organisme sur l'usage des adresses.

## Données et sécurité

- Tables `suivi_inscrits`, `suivi_inscriptions`, `suivi_listes_completes`, `suivi_inscrits_journal` : aucune lecture ni écriture directe. Deux portes d'entrée revérifient les droits à chaque demande : `suivi_participants_client` et `suivi_participants_equipe`.
- Une liste appartient à l'organisme : si une séance change d'organisme dans Notion, aucun nom ne suit.
- Seulement nom, prénom et email. Jamais envoyés à Notion. Le client ne voit jamais le nom d'un formateur (« REVOLia » à la place).
- Étape 2 : `suivi_liens_inscription`, `suivi_demandes_inscription`, `suivi_connexions_participant`, mêmes règles.
- Étape 3 : `suivi_envois_participants`, `suivi_annonces_participants`, mêmes règles. Les retours de Resend sont acceptés seulement avec une signature valable et récente.
- Historique des ajouts, corrections et retraits : administration seulement.
- Tout est effacé 12 mois après la dernière séance (`suivi_purger_inscrits`, chaque nuit).
- L'organisme informe les personnes qu'il inscrit : texte à copier dans la fiche.

Tests : `supabase/tests/99j_suivi_participants.sql`, `99k_suivi_lien_inscription.sql`, `99l_suivi_emails_participants.sql`, `scripts/test-participants.mjs` et `scripts/test-gabarit-participants.mjs`.
