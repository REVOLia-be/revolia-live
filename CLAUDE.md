# REVOLia Live — contexte du projet

Lis ce fichier en entier, puis `docs/PLAN.md`, avant d'écrire du code.

## Le produit

Outil de quiz en direct pour les formations présentielles de REVOLia (débutants en IA : PME, indépendants, assistantes…).
Le formateur pilote depuis la **régie** (`/formateur/regie/:id`, sur son ordinateur) et projette la **projection** (`/presenter/:id`, sans aucune commande) ; les participants rejoignent sur **smartphone** (QR code ou code court, pseudo, aucun compte). Voir `docs/SPEC-REGIE.md`.

**L'outil est coopératif par défaut. Il n'y a JAMAIS de classement, de rang, de podium ni de comparaison entre personnes ou entre tables, SAUF dans le « mode compétition » optionnel, activé explicitement par le formateur quiz par quiz (décision de JF du 30/11/2026, voir `docs/SPEC-PRECEDENTE-COMPETITION.md` : cinq premières places projetées (trois sous dix participants, jamais un score de 0), rang personnel sur le téléphone uniquement, jamais la liste des derniers). Jamais de classement par tables.** La gamification coopérative reste toujours active :
- une **jauge collective** que toute la salle remplit ensemble (paliers célébrés) ;
- des **mentions individuelles** positives (« a répondu à tout », « plus belle progression », « réponse coup de cœur ») ;
- un **bilan de salle** final.

Personne ne doit se sentir humilié. Une mauvaise réponse n'est jamais affichée en rouge : on montre la bonne réponse avec un message encourageant.

## Qui décide

JF (formateur, propriétaire du produit). Il n'est pas développeur : explique les choix en français simple, n'ajoute pas de dépendance ou de complexité qu'il ne pourra pas maintenir.

## Stack

| | |
|---|---|
| Front | Vite + React + TypeScript + Tailwind CSS |
| Hébergement | Cloudflare Pages (projet `revolia-quiz-pages`), adresse https://quiz.revolia.be (CNAME chez one.com) |
| Données, temps réel, auth | Supabase, région Frankfurt |
| Formateur | Supabase Auth, lien magique |
| Participants | Supabase **anonymous sign-in** (identité invisible, permet la reconnexion) |
| Langue | Français partout : interface, commentaires, noms de tables et de variables métier |

## Règles d'architecture — ne pas les contourner

1. **Le serveur tranche.** Toute écriture sensible passe par une fonction Postgres (RPC) : `rejoindre_session`, `repondre`, et les fonctions de pilotage du formateur. Le client n'écrit jamais directement dans `reponses` ou `sessions`. La régie pilote via `piloter_session` (commande gardée par l'étape vue à l'écran : jamais de saut en double).
2. **La bonne réponse ne quitte jamais la base avant la fermeture de la question.** Elle vit dans `questions_session.solution`, colonne non lisible par les participants. Les résultats sont obtenus via RPC une fois la question fermée.
3. **Une seule horloge : celle du serveur.** Le compte à rebours se calcule à partir de `sessions.fin_reponses_le` et d'un décalage d'horloge mesuré au chargement.
4. **Reconnexion** : à chaque reconnexion (réseau, retour au premier plan), le client recharge l'état complet via `etat_session` puis se réabonne au temps réel. Ne jamais supposer qu'aucun événement n'a été manqué.
5. **Row Level Security sur toutes les tables.**
6. **Thème** : toutes les couleurs et polices viennent de `src/theme.css` (variables CSS) branchées dans Tailwind. Aucune couleur en dur dans les composants.
7. **RGPD** : aucun service tiers côté navigateur (pas d'analytics, pas de Google Fonts — les polices sont hébergées dans `public/fonts`). Les sessions sont supprimées automatiquement après `retention_jours` (90 par défaut).
8. **V2 anticipée** : `participants.profil_id` (nullable) servira à rattacher un participant à un profil durable. Ne pas le supprimer.

## Charte (refonte visuelle validée par JF le 12/12/2026)

Direction : scène projetée sur fond encre, interfaces claires sur téléphone et côté formateur, accents violet et lilas, typographie forte, mascotte caméléon verte. Les valeurs vivent dans `src/theme.css` ; les noms historiques des variables (`--couleur-vert`, `--couleur-vert-fonce`…) sont gardés pour ne pas casser les chartes partenaires, mais portent maintenant la couleur d'action (violet) et le texte (encre).

| Rôle | Valeur |
|---|---|
| Encre | `#111114` — texte sur clair, fond de la scène projetée |
| Violet | `#5b3fd1` — boutons (texte blanc dessus, 6,8:1), sélection |
| Violet profond | `#4a2fb8` — accent de l'écran projeté clair (≥ 7:1) |
| Lilas | `#c8b6ff` — accent et boutons sur fond encre, **jamais en texte sur clair** |
| Vert « réussite » | `#0e6b43` — bonne réponse (texte blanc dessus) ; distinct de la sélection (violet) |
| Vert mascotte | `#008c46` — logo et mascotte uniquement |
| Titres | Figtree 800/900 → repli Poppins |
| Texte | Instrument Sans → repli Poppins (polices dans `public/fonts`) |

Écran projeté :
- **REVOLia : scène encre par défaut** (fond encre, texte blanc, accent lilas) ; **charte partenaire : mode clair par défaut** (contrôlé à 7:1 par `src/lib/projection.ts`). Le bouton « Écran clair / Écran foncé » reste là ; le choix est mémorisé sur l'ordinateur et l'emporte ;
- **tout texte projeté ≥ 7:1** (niveau AAA). Les composants de l'écran projeté n'utilisent que les variables `--projete-*` (couleurs Tailwind `p…`).

Mascotte : composant `src/composants/Mascotte.tsx` (état + taille), fichiers `public/mascotte/` — **ASSETS PROVISOIRES** (voir `public/mascotte/LISEZMOI.md`). Jamais affichée sous une charte partenaire (CEFORA…), jamais pendant le temps de réponse d'une question projetée, toujours `aria-hidden`.

Suivi client, emails et pages (`.habillage-suivi` dans `src/theme.css`) : en-tête et bouton en vert REVOLia `#00824d` (texte blanc, logo blanc `public/marque/logo-email.png`), sans violet ni lilas (demande de JF, 21/12/2026). Mention « Annulée » en rouge `#b3261e` (emails d'annulation, pastilles, calendrier ; demande de JF, 22/12/2026) : seul rouge de l'application, toujours avec le mot écrit.

Téléphone : fond blanc, texte encre, gros boutons violets ; bonne réponse en vert réussite, sélection en violet doux, jamais de rouge.

## Scène vivante

Voir `docs/SPEC-SCENE-VIVANTE.md`. Animations de l'écran projeté : une lumière par participant (arrivée, décompte, question, révélation, podium, bilan, image finale). Lumières identiques dans les résultats, aucune bibliothèque, version calme et son réglables sur la projection. Les téléphones attendent le signal de l'écran avant de montrer la bonne réponse. Carte des idées (question ouverte) : la fonction Edge `ranger-idees` envoie les réponses, sans pseudo, à Claude pour les regrouper ; le formateur relit toujours avant de projeter.

## Vocabulaire à l'écran (choix de JF, 26/12/2026)

« Quiz » n'apparaît plus à l'écran : le produit réunit slides, questions, exercices et ateliers.
- **Présentation** : ce que le formateur prépare (« Mes présentations », onglet « Déroulé »).
- **Session** : un passage en direct devant un groupe (« Mes sessions »). C'est aussi le mot des participants (« Rejoins la session »).
- **Séance** : une date de formation du suivi client et du planning, jamais un passage en direct.
- Dans le déroulé : slide, question, exercice, atelier.

Dans le code, la base, les adresses et les outils du connecteur, le nom historique `quiz` reste : ne pas le renommer (liens, QR codes et usages existants).

## Archiver et effacer une session (demande de JF, 26/12/2026)

« Mes sessions », menu « … » d'une session **terminée** : « Archiver » (tout formateur, réversible, filtre « Archivées ») et « Effacer… » (administrateurs, définitif, leurs propres sessions). Fonctions `ranger_session` et `effacer_session` ; ne pas confondre avec `archiver_session`, nom historique de « Terminer la session ». Une session archivée reste effacée automatiquement après `retention_jours`. Les statistiques (`journal_usage`) survivent à l'effacement.

## Conventions

- Tutoiement, vocabulaire non technique, messages d'erreur qui disent ce qui s'est passé et quoi faire. Jamais de code d'erreur brut.
- Mobile-first pour l'écran participant : cibles tactiles ≥ 56 px, un seul point focal.
- Aucune clé dans le dépôt : voir `.env.example`.

## Exercices (phrases à trous, relier, classer, chasse à l'erreur, ordre, estimation, vote en deux temps)

Voir `docs/SPEC-EXERCICES.md`. Contenu dans `questions.exercice` ; mélange et solution faits par le serveur au lancement ; note partielle dans `reponses.score`. Les limites sont répétées à quatre endroits (base, `src/lib/exercices.ts`, fonctions Edge `mcp` et `generer-questions`) : les changer ensemble.

## Slides

Voir `docs/SPEC-SLIDES.md` (dont la copie de secours de la projection, rechargée sans connexion). Export HTML de Claude Design ajouté à un quiz : slides, questions et ateliers dans un seul déroulé. Le fichier n'est jamais exécuté (nettoyé, cadre isolé), le support n'est visible que par son auteur, la copie est figée au lancement. Une slide se montre par-dessus l'étape de la session et ne touche jamais une question ni une réponse.

## Après la session

Voir `docs/SPEC-APRES-SESSION.md`. En fin de session, le participant choisit une première action et garde une fiche ; s'il laisse son email, il reçoit trois exercices de 3 minutes (J+1, J+3, J+7, jamais le week-end). **Éteint par défaut : un réglage par organisme (« exclu » commande) puis un par formation** (décision de JF, 27/12/2026). Le refus est décidé par le serveur (`apres_refus`) à chaque affichage et avant chaque email ; dans le doute, rien n'est proposé. Aucune offre commerciale dans ces emails : les nouvelles de REVOLia demandent un second accord, séparé. Adresse effacée à l'arrêt, sinon 30 jours après le dernier exercice.

## Documentation (Notion)

La documentation de référence vit dans Notion, base « REVOLia — Documentation interne », propriété **Application = REVOLia Live** (fiche application, guide formateur, générateur, check-list, comptes et services, décisions, maintenance, journal des changements).
**Toute évolution du produit met aussi à jour la page Notion concernée et ajoute une ligne au « Journal des changements ».** Jamais de clé ni de mot de passe dans Notion : on indique seulement où se trouve le réglage.

## Connecteur MCP (Claude / ChatGPT)

- Adresse publique : `https://quiz.revolia.be/mcp` (relais Cloudflare Pages `functions/_middleware.js`, routes limitées par `public/_routes.json`) → fonction Edge `supabase/functions/mcp` (déployée avec `verify_jwt = false`, l'authentification OAuth est faite dans le code).
- Connexion : serveur OAuth 2.1 de Supabase Auth (Authorization Path `/oauth/consent`, page `src/pages/ConsentementOAuth.tsx`) ; retrait des accès : `src/pages/Connexions.tsx`.
- Règles : toujours le jeton de l'utilisateur (RLS), jamais de clé service_role ; formateur actif exigé ; aucun pseudo ne sort ; aucun outil ne supprime un quiz ni ne lance une session.

## Connecteur d'administration

Voir `docs/SPEC-CONNECTEUR-ADMINISTRATION.md`. Deuxième connecteur, réservé à JF : `https://quiz.revolia.be/mcp-administration` → fonction Edge `mcp-administration` (`verify_jwt = false`). Application autorisée une par une, participants ouverts organisme par organisme, aucune écriture sans aperçu puis accord. Actions sensibles (retrait, responsables, accès, formateurs) : l'IA dépose une demande, JF clique dans « À confirmer » (Suivi clients). `est_admin()` est faux pour une application connectée : toute fonction d'administration doit passer par elle.

## Suivi client (organismes de formation)

Deuxième porte d'entrée, à côté du quiz (unification prévue) : voir `docs/SPEC-SUIVI-CLIENT.md`. Notion « Commandes » reste la source ; la fonction Edge `synchro-notion` en lit une copie (lecture seule) ; seule écriture dans Notion : `suivi-contacts`, une nouvelle fiche Contacts, le champ « Contact suivi » ou le champ « Formateurs » d'une commande, jamais autre chose ; page client `suivi.revolia.be`, accès par email validé : lien de 15 minutes à usage unique puis connexion de 30 jours, jamais de lien permanent, sauf l'adresse d'abonnement agenda (lecture du planning seulement, arrêtable, voir la spec) (vouvoiement, REVOLia, séances confirmées seulement, jamais de montant, de lien Zoom ni de nom de formateur) ; console admin « Suivi clients » (`/admin/suivi`, entrée du menu). Emails aux interlocuteurs (jalon 2, fonction Edge `suivi-emails`) : confirmation, rappels J-7/J-2, modification, annulation ; mode par organisme À valider / Automatique / Jamais, modifications et annulations toujours validées par JF. Rappels J-7/J-2 au formateur de la séance (tutoiement, partent seuls, activés formateur par formateur, même si l'organisme est sur « Jamais » ; il est aussi prévenu si la séance change ou est annulée après un rappel). Page « Mon planning » de chaque formateur (`/formateur/planning`) : ses séances confirmées et la synchronisation de son agenda, compte relié à sa fiche Notion par l'adresse email ; il y indique ses jours libres ou réservés à REVOLia, montrés à JF quand il choisit le formateur d'une séance (une aide, rien d'automatique). Données conservées 5 ans. Le dépôt est public : aucune donnée client dans le code, les tests ou les PR.

## Participants des formations

Voir `docs/SPEC-PARTICIPANTS.md`. Liste Nom / Prénom / Email par formation, tenue par le responsable de l'organisme, le formateur (ses séances) et JF ; réglage par organisme, éteint par défaut ; noms jamais envoyés à Notion, effacés 12 mois après la dernière séance. Lien d'inscription commun par formation, confirmé depuis la boîte mail, et espace « Mes formations » du participant (`suivi.revolia.be`) : un profil appartient à une boîte mail, jamais de compte ni de mot de passe. Emails aux participants (inscription, rappels J-7/J-2, changement, annulation) : réglage par organisme, « Jamais » par défaut ; changements et annulations toujours validés par JF. Le lien de réunion ne va qu'aux personnes inscrites, jamais sur le lien commun ni la page de l'organisme.

## Accueil d'un nouveau formateur

Voir `docs/SPEC-ACCUEIL-FORMATEURS.md`. JF invite une adresse depuis Administration → Formateurs (l'application n'envoie rien, il copie le lien) ; le compte se crée à la première connexion. Page « Bien démarrer » (`/formateur/bien-demarrer`) : trois étapes jusqu'à la première session (voir la démonstration, préparer, répéter), cochées d'après les actions réelles, jamais bloquantes ; le compte (nom, agenda, jours) est à part.
