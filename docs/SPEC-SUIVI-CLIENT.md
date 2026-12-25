# Suivi client (organismes de formation) — jalons 1 à 3

Validé par JF le 20/12/2026 (plan « Suivi client — plan du jalon 1 »). Première porte d'entrée « suivi », à côté de la porte « quiz » ; les deux seront unifiées plus tard.

## Principe
- JF encode toujours dans Notion « Commandes » (une ligne = une séance). L'application en lit une **copie** toutes les 15 minutes (fonction Edge `synchro-notion`, qui ne fait que lire). Seules écritures dans Notion : les contacts suivi (jalon 3) et le formateur d'une séance, plus bas.
- **Accès par email validé** (décision de JF du 20/12/2026, remplace le lien permanent par organisme, jugé trop facile à transférer) : l'interlocuteur tape son adresse sur `https://suivi.revolia.be` (aussi `quiz.revolia.be/suivi`). Si elle est validée, il reçoit de suivi@revolia.be un lien `…/connexion#<jeton>` valable **15 minutes, une seule fois**, qui ouvre une connexion de **30 jours** sur l'appareil (gardée dans le navigateur ; le serveur n'en garde que l'empreinte SHA-256). Réponse identique que l'adresse soit connue ou non. Limites : 3 demandes par adresse et par heure, 60 en tout. Le lien n'est consommé qu'au clic sur « Ouvrir mon suivi » (les antivirus de messagerie qui visitent les liens ne le grillent pas). Pas de mot de passe, pas de compte Supabase.
- **Validé** = personne mise en « Contact suivi » d'une commande, avec un email dans Notion « Contacts », dont l'accès n'est pas coupé dans la console, pour un organisme avec page client. Elle voit toutes les séances confirmées de ses organismes. Toujours aux couleurs REVOLia, vouvoiement.
- Côté formateur, la console **« Suivi clients »** est une entrée du menu principal (`/admin/suivi`, administrateurs seulement) : voir « Tableaux de bord » plus bas.
- Jalon 2 (plan validé par JF le 21/12/2026) : emails aux interlocuteurs, voir la section « Emails » plus bas. Jalon 3 (validé le 22/12/2026) : contacts ajoutés depuis l'application. Reportés : encodage des participants par le client, documents.

## Règles décidées par JF
- Le client ne voit une séance qu'à partir de « Confirmé » (Facturé et Payé = « Confirmée », jamais le mot « facturé »). Pré-réservations invisibles. Une annulation n'est montrée que si la séance avait été confirmée.
- Jamais : montant, coût, facture, lien de réunion, nom de formateur. (Le lien de réunion va seulement aux participants inscrits : `docs/SPEC-PARTICIPANTS.md`.)
- Participants : « participants prévus » ; « jusqu'à 15 » si le nombre n'est pas connu. « Inscriptions gérées par : Client / REVOLia » (bouton d'encodage des participants prévu plus tard).
- Organisme = relation « Organismes de formation » (plusieurs organismes reliés = à vérifier, rien n'est montré).
- Pas d'import du passé : une séance inconnue dont la date est passée est ignorée.
- Un organisme peut être réglé « pas de page client » (il gère tout lui-même) : ses séances restent visibles dans la console, aucun email ne part jamais.
- Conservation : 5 ans après la dernière séance (purge nocturne `suivi_purger`), puis les contacts orphelins. Mention RGPD en pied de page.

## Tableaux de bord (refonte du 22/12/2026, sans changement de base ni de fonction)
Principe : une page montre l'essentiel et ce qui demande une action ; le détail s'ouvre dans une fenêtre. Jamais deux fenêtres l'une sur l'autre. Vue, filtre et fiche ouverte sont dans l'adresse (`src/composants/suivi/useParametres.ts`) : recharger ou faire « Retour » ne perd rien.
- **Page client** (`src/composants/suivi/TableauClient.tsx`) : prochaine formation, trois compteurs qui servent de filtres (À venir = confirmées, À confirmer, Passées ; une séance annulée reste visible mais n'est pas comptée à venir), planning en liste par mois ou en calendrier, recherche dans toutes les séances (au-delà de 5), fiche d'une séance avec les autres jours du parcours, export agenda (.ics), tableur (.csv) et impression. Le fichier agenda est une copie : la page fait foi, et le dit. Une adresse de réunion encodée à la place du lieu est affichée « En ligne ».
- **Console** (`src/pages/SuiviAdmin.tsx`, `src/composants/admin/suivi/`) : Accueil (quatre compteurs et ce qui attend une décision), Séances (filtres, liste ou calendrier), Organismes, Emails (À valider, Programmés, Historique). Séance et organisme s'ouvrent dans un volet à droite ; un email s'ouvre au centre, avec son aperçu réel, et le suivant s'enchaîne après la décision ; annulations et modifications passent en premier.
- « À compléter » = séance confirmée à qui il manque un horaire, un lieu ou un contact, ou séance sans organisme clair. Une pré-réservation incomplète n'alerte pas ; un organisme sans page client non plus.
- `VITE_SUIVI_CONTACT` (facultatif, Cloudflare Pages) : adresse affichée au client et bouton « Écrire à REVOLia ». Sans elle, la page invite à répondre à un email.
- Fenêtre partagée : `src/composants/Fenetre.tsx` (élément `<dialog>` du navigateur). Dates, calendrier et exports : `src/lib/suiviVues.ts`, testés par `node --experimental-strip-types scripts/test-suivi-vues.mjs`.

## Emails (jalon 2, migration `suivi_emails`, fonction Edge `suivi-emails`)
- Cinq emails, vouvoiement, couleurs REVOLia, sans lien secret (ils renvoient vers suivi.revolia.be) : **confirmation** (séance passée en « Confirmé » ; une séquence confirmée le même jour = un seul email), **rappel J-7** (rappel de la liste des participants si « Inscriptions gérées par : Client » et « Participants remplis? » non coché), **rappel J-2**, **modification** (date, horaire ou lieu changés après confirmation), **annulation**.
- Un email par « Contact suivi » (plusieurs possibles sur une commande, chacun son email). Gabarits : `supabase/functions/suivi-emails/gabarit.ts`, testés par `scripts/test-gabarit-suivi.mjs`.
- Ton (demande de JF, 25/12/2026) : chaleureux et sobre, sans humour. On dit ce qui se passe, on donne les informations pratiques, puis on invite à répondre. Une annulation ou un changement ne donne jamais de raison ni de responsable : l'outil ne les connaît pas.
- Mode par organisme : **À valider** (défaut : l'email attend dans « À envoyer » de la console), **Automatique** (confirmations et rappels partent seuls), **Jamais**. Modifications et annulations attendent **toujours** un clic.
- Rappels à 8 h (heure belge) en semaine : un rappel qui tombe un week-end part le vendredi. Envois automatiques entre 8 h et 19 h. « Envoyer » dans la console part tout de suite.
- Rien n'est préparé pour ce qui s'est passé avant la mise en ligne (`suivi_reglages.emails_depuis`). Pas de doublon avec le travail fait à la main dans Notion : « Email de confirmation » rempli = pas de confirmation ; « Rappel envoyé » coché = pas de rappel.
- Une confirmation pas encore partie rend inutile l'email de modification ; une séance annulée écarte ses confirmations et rappels en attente.
- Statut montré au client (24/12/2026) : `statutTexte` (`src/lib/suiviVues.ts`) donne les mêmes mots dans la page, les fichiers exportés et la console, par exemple « À confirmer (lieu manquant) ».
- « Jamais » est strict : aucun email au client, pas même une annulation ; la console le dit à côté du réglage.
- Jamais d'envoi (l'email reste dans « À envoyer » avec la raison) : contact sans email ou accès coupé, organisme sans page client ou « Jamais », séance plus confirmée ou passée, rappel avec horaire ou lieu à confirmer.
- Chaque email n'est préparé qu'une fois (clé unique) et pris une seule fois pour l'envoi ; Resend reçoit une clé d'idempotence. Réponses des clients (Reply-To), copie cachée et signature : réglées dans la console (table `suivi_reglages`), jamais dans le dépôt.
- **Email écarté par erreur (24/12/2026)** : « Remettre à valider » dans l'historique, tant qu'une séance est à venir (et pas annulée, sauf pour une annonce d'annulation). RPC `suivi_admin_reprendre_email` : l'email redevient « à valider », jamais programmé. Un email bloqué propose « Voir la séance » et « Ouvrir dans Notion ».
- Console : « À envoyer » (Voir l'email, Envoyer, Ne pas envoyer), « Derniers emails » (50 derniers, Renvoyer en cas d'erreur), « Réglages des emails » ; pour chaque personne : « Voir sa page » (`/admin/suivi/apercu/:id`, lecture seule, bandeau « Aperçu administrateur », aucune connexion ni visite comptée) et « Lui envoyer un lien de connexion ».
- Planification : `supabase/deploiement/planifier_emails_suivi.sql` (toutes les 15 minutes, décalé de 5 minutes sur la synchro). « Synchroniser maintenant » prépare aussi les emails.

## Contacts suivi depuis la console (jalon 3, fonction Edge `suivi-contacts`)
- Bloc d'un organisme, « Ajouter un contact » : chercher une fiche « Contacts » par nom ou email, ou en créer une (prénom, nom, email), puis cocher les séances (celles sans contact sont précochées). Ouvert depuis une séance, seule cette séance est cochée. « Mettre X » sous une séance sans contact : remet une personne déjà connue de l'organisme en un clic, jamais automatiquement. « Retirer X » : enlève la personne de cette séance, sa fiche reste.
- Pour les contacts, la fonction n'écrit que deux choses : une **nouvelle** fiche « Contacts » et le champ « Contact suivi ». Jamais de modification ni de suppression d'une fiche, ni d'un autre champ d'une commande. Les contacts déjà présents restent.
- Même email déjà dans « Contacts » : la fiche existante est proposée, pas de doublon. Une création n'est jamais rejouée après une panne de Notion.
- La base décide des commandes modifiables (`suivi_admin_contact_cibles`, jeton de l'administrateur, sans clé de service) : organisme avec page client, séances de cet organisme, pas d'ajout sur une séance annulée.
- Après l'écriture, la console lance la synchronisation et la préparation des emails. Réglage : l'intégration Notion « REVOLia Live suivi » doit avoir « Read », « Insert » et « Update content ». La base « Contacts » est trouvée à partir du champ « Contact suivi », sans secret de plus.
- Tests : `scripts/test-suivi-contacts.mjs` (faux Notion : `scripts/faux-notion.mjs`), `supabase/tests/99c_suivi_contacts.sql`.

## Le responsable change (demande de JF du 24/12/2026, migration `suivi_changement_responsable`)
- Fiche d'un organisme, « Personnes qui peuvent se connecter », menu « … » de la personne :
  - **« Couper l'accès »** : immédiat. Appareils connectés, liens pas encore utilisés, liste des participants et agendas ; ses emails en attente sont effacés. La console dit combien de séances à venir n'ont plus personne à prévenir.
  - **« Remplacer »** : choisir ou créer la personne qui prend la suite ; les séances à venir de l'ancien contact sont cochées. L'accès de l'ancien est coupé seulement quand le remplaçant est enregistré partout.
- **« Retirer » d'une séance n'est pas une coupure** : l'accès porte sur tout l'organisme, tant que la personne est « Contact suivi » d'une seule de ses séances, même passée.
- La coupure vise l'**adresse email** : toutes les fiches qui ont cette adresse, dans tous les organismes. Ni la synchronisation, ni une nouvelle fiche, ni la purge de la nuit ne rendent l'accès ; seul « Rendre l'accès » le fait. Une personne coupée et retirée de toutes ses séances est gardée 5 ans pour cela.
- **Adresse modifiée dans une fiche Notion** (la fiche de l'ancien réutilisée pour le nouveau) : dès que Notion est relu, les appareils, liens et agendas de cette fiche sont fermés ; la nouvelle adresse se connecte normalement.
- L'ancien contact reste écrit dans Notion, avec « accès coupé » dans la console. Une séance qui n'a plus que lui est « À compléter ».
- Les participants appartiennent à l'organisme : le remplaçant retrouve la liste, et leurs réponses vont au premier contact dont l'accès n'est pas coupé, sinon à l'adresse de réponse de l'administration.
- Pas touché : le lien d'inscription commun (à remplacer si besoin dans la fiche de la séance), et « Mes formations » si l'ancien responsable est aussi inscrit comme participant.
- Mise en production, dans cet ordre : migration ; fusion. Aucune fonction Edge.
- Tests : `supabase/tests/99m_suivi_changement_responsable.sql`.

## Formateur de chaque séance et ses rappels (demande de JF du 22/12/2026, migration `suivi_formateurs`)
- Source : champ « Formateurs » de « Commandes » (relation vers la base Notion « Formateurs » : Nom, Prénom, E-mail). Choix possible dans Notion ou sur la fiche d'une séance dans la console ; la console écrit dans ce champ (fonction `suivi-contacts`, action `formateur`) et ne modifie jamais une fiche formateur. Deux formateurs sur une même séance : à changer dans Notion. L'ancien champ à choix « Formateur » n'est ni lu ni écrit.
- Rappels : un email 7 jours et 2 jours avant (mêmes règles de jours et d'heures que les clients), au tutoiement, pour les séances **confirmées**. Ils partent seuls, quel que soit le mode de l'organisme : « Jamais » ne concerne que le client. Attribué tard, le formateur reçoit quand même son premier rappel tant que le second n'est pas dû.
- Interrupteur par formateur, **éteint par défaut** (`suivi_formateurs.rappels`) : fiche d'une séance ou « Réglages des emails ».
- Changement de formateur ou de date, annulation : le rappel pas encore parti est effacé et refait si besoin. « Rappel envoyé » dans Notion ne concerne que les clients.
- Copie cachée et adresse de réponse : les mêmes que pour les clients ; pas de copie si le formateur est aussi l'adresse de copie.
- Le client ne voit jamais le nom du formateur.
- Mise en production, dans cet ordre : migration ; fonctions `synchro-notion`, `suivi-emails`, `suivi-contacts` (sans vérification JWT) ; fusion ; dans Notion, ajouter la connexion « REVOLia Live suivi » à la base « Formateurs ». Sans cette connexion, tout le reste continue de fonctionner et la console dit quoi faire.
- **Annulation ou changement après un rappel** (demande de JF du 22/12/2026, migration `suivi_formateurs_changements`) : si le formateur a déjà reçu un email pour cette séance et qu'elle est ensuite annulée, ou que sa date, son horaire ou son lieu change, il reçoit un email au tutoiement (avant / maintenant). S'il n'a encore rien reçu, rien ne part : le prochain rappel sera juste.
  - Part seul, 30 minutes après la détection (entre 8 h et 19 h), visible d'ici là dans « Programmés » et écartable. Séance encore modifiée : l'email en attente est remplacé. Remise comme avant : il est effacé.
  - **Mention rouge** (demande de JF du 22/12/2026) : les emails d'annulation (client et formateur) montrent le mot « annulée » en rouge sur une étiquette blanche, dans le titre du bandeau vert (jamais rouge sur vert : illisible) ; dans la console et sur la page client, la pastille « Annulée » est rouge. Le mot est toujours écrit, la couleur ne suffit jamais. Aucun autre rouge.
  - Annulée puis confirmée à nouveau : « finalement maintenue ».
  - Un rappel ne répète pas un changement annoncé le jour même ou après sa date d'envoi. Annonce écartée ou en erreur : le rappel de la nouvelle date part normalement.
  - Chaque envoi garde ce qui a été annoncé (`suivi_emails.details.annonce`) ; la comparaison se fait avec ce dernier état connu.
  - Pas d'annonce : commande supprimée dans Notion, statut remis en pré-réservation, ou formateur remplacé (l'ancien n'est pas prévenu).
  - Mise en production : migration, fonction `suivi-emails` (sans vérification JWT), fusion.
- Tests : `supabase/tests/99d_suivi_formateurs.sql`, `supabase/tests/99e_suivi_formateurs_changements.sql`.

## Abonnement agenda (décision de JF du 22/12/2026, migration `suivi_agenda`, fonction Edge `suivi-agenda`)
- « Synchroniser mon agenda » sur la page client : la personne choisit Google Agenda, Outlook, Apple ou un autre, et reçoit une adresse `https://suivi.revolia.be/agenda/<jeton>.ics` à ajouter une seule fois. L'export .ics reste une copie du jour.
- **Exception limitée à la règle « pas de lien permanent »** : un agenda ne sait pas se connecter par email. L'adresse est personnelle, une par agenda (5 au plus), montrée une seule fois (la base ne garde que l'empreinte), et ne donne jamais accès à la page.
- Contenu : titre, date, horaire, lieu ou « En ligne ». Jamais de bon de commande, de nombre de participants, d'organisme, de montant, de lien de réunion, de nom ni d'email. Mêmes séances que la page (confirmées, ou annulées après confirmation), jusqu'à trois mois en arrière.
- Une annulation reste visible, titre « Annulée : … », sans bloquer la plage horaire (pas de `STATUS:CANCELLED`, que des agendas font disparaître). Horaire à confirmer : journée entière.
- Fin : par la personne, par la console (« Arrêter ses agendas synchronisés »), quand l'accès est coupé (définitif), ou après 90 jours sans lecture. L'adresse renvoie alors un planning **vide**, pour que l'agenda efface ses séances ; une panne renvoie une erreur, pour qu'il les garde. Ligne effacée 90 jours après la fin, l'adresse répond alors 404.
- L'agenda décide de sa fréquence de lecture : Outlook environ 3 heures, parfois plus de 24 ; Google ne publie rien (souvent un jour). La page de suivi et les emails font foi.
- Nom de l'agenda : le flux envoie « Formations REVOLia » (`NAME` et `X-WR-CALNAME`). Google affiche d'abord l'adresse, puis ce nom une fois le flux lu (nom relevé dans un vrai compte Google le 23/12/2026) ; il faut sans doute recharger la page. Les étapes affichées le disent, et expliquent comment renommer l'agenda à la main.
- Trajet : Cloudflare Pages (`functions/_middleware.js`, route `/agenda/*`) met le jeton dans un en-tête, puis la fonction `suivi-agenda` (sans vérification JWT) appelle `suivi_agenda_flux` (service_role).
- Mise en production, dans cet ordre : migration ; fonction `suivi-agenda` (sans vérification JWT) ; fusion.
- Tests : `supabase/tests/99f_suivi_agenda.sql`, `node --experimental-strip-types scripts/test-suivi-agenda.mjs`.

## « Mon planning » du formateur et son agenda (demande de JF du 22/12/2026, migration `suivi_agenda_formateurs`)
- Page `/formateur/planning` (`src/pages/MonPlanning.tsx`), entrée du menu pour chaque formateur : les séances **confirmées** (ou annulées après confirmation) qui lui sont attribuées, à venir, en calendrier ou passées. Tutoiement. Titre, organisme, date, horaire, lieu, participants si le nombre est connu ; jamais de montant, de bon de commande ni de lien de réunion.
- Le compte de l'application (`formateurs`) est relié à la fiche « Formateurs » de Notion (`suivi_formateurs`) par **l'adresse email**, majuscules ignorées. Pas de fiche à cette adresse : la page dit quoi demander. Aucun réglage à faire dans la console.
- « Synchroniser mon agenda » : même fenêtre, mêmes règles et même adresse `/agenda/<jeton>.ics` que pour les organismes (5 au plus, montrée une fois, 90 jours). L'agenda du formateur indique en plus l'organisme. Une séance donnée à quelqu'un d'autre en disparaît.
- Compte désactivé ou adresse qui ne correspond plus : planning vide. Compte réactivé : l'abonnement reprend.
- Mise en production, dans cet ordre : migration ; fonction `suivi-agenda` (sans vérification JWT) ; fusion.
- Tests : `supabase/tests/99g_suivi_agenda_formateurs.sql`.

## Notion (créé le 20/12/2026 avec l'accord de JF)
- Base « Séquences » (titre commun), relation double sens « Séquence » dans « Commandes ».
- « Contact suivi » : relation de « Commandes » vers « Contacts » (nom + email du destinataire).
- « Inscriptions gérées par » : choix Client / REVOLia.

## Données (migration 29)
`suivi_organismes` (réglages : `suivi_client`, `mode_email`), `suivi_contacts`, `suivi_sequences`, `suivi_seances` (copie d'une ligne Notion), `suivi_liens` (ancien lien permanent, tous désactivés par la migration 30, gardé pour l'historique), `suivi_demandes_lien` (lien par email : empreinte, 15 min, usage unique), `suivi_connexions` (empreinte, 30 jours, révocable), `suivi_contacts.acces_coupe`, `suivi_journal` (confirmee, modifiee, annulee, lien_cree, lien_revoque : base des emails du jalon 2), `suivi_synchros`. Jalon 2 : `suivi_seances.contact_ids` (tous les Contact suivi), `rappel_envoye_notion`, `confirmation_notion`, `suivi_emails` (file d'emails), `suivi_reglages` (une ligne). RLS activée, aucun accès direct : tout passe par les fonctions.
Pont pour l'unification : `sessions.seance_id` (vide par défaut).

## Fonctions
- `suivi_importer(jsonb)`, `suivi_noter_echec(text)` : service_role uniquement (fonction Edge).
- `suivi_demander_lien(text)` : service_role uniquement (fonction Edge `suivi-acces`, déployée sans vérification JWT, secrets `RESEND_API_KEY` et `SUIVI_EXPEDITEUR`, facultatif `SUIVI_SITE_URL`).
- `suivi_ouvrir_lien(text)`, `suivi_mon_suivi(text)`, `suivi_se_deconnecter(text)` : anon + authenticated, page client.
- `suivi_admin_tableau()`, `suivi_admin_regler_organisme(uuid, bool, text)`, `suivi_admin_regler_contact(uuid, bool)`, `suivi_admin_deconnecter(uuid)` : administrateurs.
- Emails : `suivi_preparer_emails()`, `suivi_email_donnees(uuid)`, `suivi_emails_reserver(uuid[])`, `suivi_email_resultat(...)` : service_role (fonction Edge `suivi-emails`, sans vérification JWT : appel planifié avec `x-synchro-secret`, ou administrateur connecté). `suivi_admin_emails()`, `suivi_admin_decider_email(uuid, bool)`, `suivi_admin_regler_emails(text, text, text)`, `suivi_admin_page_contact(uuid)` : administrateurs. `suivi_importer` du jalon 1 est renommé `suivi_importer_seances` et complété par le nouveau `suivi_importer` (même transaction).
- Tests : `supabase/tests/99_suivi_client.sql`, `supabase/tests/99b_suivi_emails.sql`, `scripts/test-synchro-notion.mjs`, `scripts/test-gabarit-suivi.mjs`, `scripts/test-suivi-vues.mjs`.

## Mise en production (à faire avec JF)
1. Appliquer la migration 29.
2. Créer l'intégration Notion en lecture seule, la connecter aux 4 bases, poser les secrets (`supabase/functions/synchro-notion/README.md`), déployer la fonction.
3. Exécuter `supabase/deploiement/planifier_synchro_notion.sql`.
4. Cloudflare : ajouter `suivi.revolia.be` comme domaine personnalisé du projet Pages `revolia-quiz-pages` (le DNS de revolia.be est chez Cloudflare).
5. Fusionner la PR (le site se republie).

## Mise en production du jalon 2
1. Appliquer la migration `20261221150000_suivi_emails.sql`.
2. Déployer la fonction `suivi-emails` sans vérification JWT (secrets déjà posés : `RESEND_API_KEY`, `SUIVI_EXPEDITEUR`, `SYNCHRO_SECRET`).
3. Exécuter `supabase/deploiement/planifier_emails_suivi.sql`.
4. Fusionner la PR, puis dans la console : régler l'adresse de réponse, la copie cachée et la signature ; vérifier le mode de chaque organisme (« Jamais » ou page client éteinte pour ceux qui gèrent tout eux-mêmes).

## Jours libres ou réservés des formateurs (demande de JF du 22/12/2026, migration `suivi_disponibilites`)
- « Mon planning », vue « Mes jours » (`src/composants/suivi/MesJours.tsx`) : le formateur choisit « Libre » ou « Réservé à REVOLia », puis touche ses jours. Enregistré jour par jour ; un second appui avec la même marque l'efface. D'aujourd'hui à deux ans.
- Un jour sans marque veut dire « pas indiqué », jamais « pas disponible ».
- Console, fiche d'une séance, choix du formateur : à côté de chaque nom, ce qu'il a indiqué pour ce jour et s'il donne déjà une autre séance (pré-réservations comprises, annulées exclues). **C'est une aide** : rien n'est attribué ni bloqué.
- Jamais visible par un client ni par un autre formateur, jamais écrit dans Notion. Effacé 90 jours après la date, ou avec le compte.
- Mise en production, dans cet ordre : migration ; fusion. Aucune fonction Edge.
- Tests : `supabase/tests/99h_suivi_disponibilites.sql`.
