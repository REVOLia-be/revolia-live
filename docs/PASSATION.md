# Passation REVOLia Live — 06/12/2026

## Le produit
Quiz en direct pour les formations présentielles de REVOLia (quiz.revolia.be). Écran projeté + téléphones des participants (sans compte). Coopératif par défaut (jauge collective, mentions, bilan) ; mode compétition optionnel par quiz. Lire d'abord `CLAUDE.md`, puis `docs/PLAN.md` et les `docs/SPEC-*.md`.

## État au 06/12 : tout est en production et synchronisé
- Dépôt `REVOLia-be/revolia-live` : `main` = `claude/v1-fondations` (commit 563c9b0). Chaque push sur `main` republie le site (Cloudflare Pages, projet `revolia-quiz-pages`).
- Supabase `igwnzxyraxxyaprdkkvu` (Frankfurt, Pro) : migrations 1 à 25 appliquées (dernière : `20261206000025_logo_organisateur`). Base en ligne identique au dépôt (empreinte des fonctions vérifiée).
- Fonctions Edge : `mcp` v8 (connecteur 1.4.0, verify_jwt=false), `generer-questions` v6, `rapport-email` v1 (verify_jwt=true), `newsletter-confirmer` v1 (verify_jwt=false).
- Branches `claude/*-sauvegarde` : obsolètes (rien de perdu), à supprimer par JF sur GitHub.

## Fonctionnalités (spécifications dans docs/)
- Quiz : QCM simple/multiple, nuage, ouverte (plusieurs réponses), échelle, photos, « Pourquoi ? », célébrations, ateliers à son rythme (`SPEC-ATELIERS.md`), code/QR permanent par quiz (`SPEC-CODE-PERMANENT-REPONSES-MULTIPLES.md`).
- Question précédente + mode compétition (points calculés à la fermeture, top 5, rang perso) : `SPEC-PRECEDENTE-COMPETITION.md`.
- Rapport par email + newsletter Circle : construit, ÉTEINT (`SPEC-RAPPORT-EMAIL.md`).
- Chartes graphiques par quiz (couleurs, logos, polices, tu/vous, taille du logo, adaptation automatique sur l'écran projeté) : `SPEC-CHARTES.md`. Charte CEFORA créée par JF.
- Logo de l'organisateur « REVOLia × Organisateur » (charte REVOLia seulement) : `SPEC-LOGO-ORGANISATEUR.md`. Testé en vrai par JF.
- Console d'administration : formateurs, tous les quiz, rapport & suivi, chartes.
- Régie formateur séparée de la projection (12/12/2026, migration 28 `piloter_session`) : `SPEC-REGIE.md`.
- Horloge ronde du décompte (13/12/2026) : composant `src/composants/HorlogeRonde.tsx` (téléphone, projection, régie), calculs dans `src/lib/horloge.ts` (durée réelle = fin − ouverture fixées par le serveur), tests `node --experimental-strip-types scripts/test-horloge.mjs`. Aucune horloge propre : même source de temps que la fermeture automatique.
- Suivi client des organismes (20/12/2026, migration 29, copie de Notion « Commandes », page suivi.revolia.be, onglet admin « Suivi clients » ; migration 30 : accès par email validé, fonction Edge `suivi-acces` ; jalon 2 du 21/12/2026 : emails aux interlocuteurs, fonction Edge `suivi-emails`, aperçu admin de la page d'une personne) : `SPEC-SUIVI-CLIENT.md`.
- Connecteur MCP (Claude + ChatGPT) : `https://quiz.revolia.be/mcp`, 16 outils (6 lecture, 10 écriture), OAuth Supabase, aucun outil ne supprime un quiz ni ne lance une session.

## Pièges connus (à ne pas redécouvrir)
- ChatGPT Business : laisser « Outils dynamiques » DÉSACTIVÉ dans la console ChatGPT (bug OpenAI : sinon aucun outil en conversation). Le « 1.0.0 » de la fiche ChatGPT est la version du plugin, pas du serveur.
- Connecteur : SDK v2 `@modelcontextprotocol/server` 2.4.0 + zod 4.6.7, `createMcpHandler` (protocole 2026-07-28 + repli 2025). Liste d'outils en cache public 5 min (`cacheHints`). Journal de diagnostic dans les logs de la fonction (lignes `mcp {...}`).
- Tests SQL locaux : `sudo pg_ctlcluster 16 main start` puis `sudo -u postgres bash supabase/tests/lancer_tests.sh` (tous les fichiers 00 à 99 doivent passer).
- Vérifier une migration en prod : comparer l'empreinte `select md5(string_agg(proname||':'||md5(prosrc), ',' order by proname, md5(prosrc))) from pg_proc p where pronamespace='public'::regnamespace and not exists (select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')` entre la prod et la base de test locale.
- Ordre de déploiement : migration d'abord (rétrocompatible), puis push sur `main`. Après un déploiement de fonction Edge, comparer les md5 des fichiers déployés avec le dépôt.
- Fichiers de stockage (chartes, organisateurs) jamais supprimés : les sessions figées y pointent.
- Variables de thème : `src/theme.css` (les variables dérivées sont redéclarées sur `.habillage-charte`). Couleurs `surVert`, `survol`, `principale` pour l'adaptation des chartes. Textes participants/salle via `useTexte()` (`src/lib/adresse.tsx`).
- Rôle « admin » : `est_admin()` en base ; JF est admin.
- Saisie à protéger (éditeur, chartes, rapport) : `src/lib/useGardeSortie.ts`, une seule fois par page. Il a besoin du routeur `createBrowserRouter` de `src/main.tsx` : revenir à `BrowserRouter` ferait planter ces pages.

## Méthode de travail avec JF
- JF n'est pas développeur : français simple, tutoiement. Avant de construire : poser les questions nécessaires, proposer des maquettes pour les écrans nouveaux, attendre sa validation. Montrer des captures avant mise en ligne, demander son feu vert pour déployer.
- Économie : déléguer aux sous-agents (Sonnet pour le code, Haiku/Sonnet pour les déploiements mécaniques), Opus pour spécifications, sécurité, vérification.
- Toute évolution : mettre à jour la page Notion concernée + une ligne au « Journal des changements » (base « REVOLia — Documentation interne », Application = REVOLia Live). Jamais de clé dans Notion ni dans le dépôt.

## En attente côté JF
1. Emails de connexion aux couleurs REVOLia : coller `supabase/templates/lien-magique.html` (Magic Link, sujet « Ton lien de connexion à REVOLia Live ») et `confirmation-inscription.html` (Confirm signup, sujet « Bienvenue sur REVOLia Live ») dans Supabase → Authentication → Emails → Templates ; activer le SMTP Resend (smtp.resend.com, port 465, utilisateur `resend`, mot de passe = clé API, expéditeur `REVOLia <quiz@revolia.be>`).
2. Rapport par email : secrets `RESEND_API_KEY` et `RAPPORT_EXPEDITEUR` (= `REVOLia <quiz@revolia.be>`) dans Supabase → Edge Functions → Secrets (non vérifiables par Claude ; contrôle possible dans la console admin, onglet « Rapport & suivi ») ; puis lien de politique de confidentialité, liens « Prochaines étapes » (REVOLia Campus, réduction UPV), allumer l'interrupteur.
3. Newsletter : `CIRCLE_API_TOKEN` (+ `CIRCLE_TAG_NEWSLETTER_ID` facultatif). Les chemins Circle (`/community_leads`, `/tagged_members`) sont à tester avec le vrai jeton.
4. ChatGPT : installation par défaut pour tout l'espace (refusée jusqu'ici ; à réessayer, capturer le message si refus).
5. Nettoyages (avec l'accord de JF) : quiz « TEST ATELIER (à supprimer) », doublon de page privée dans Notion, branches `claude/*-sauvegarde`.

## À surveiller
- Ajustement automatique du texte projeté : tolérance passée à 20 % de la taille de police (correctif Rubik) ; surveiller les très longues questions en REVOLia.
- Écran d'attente avec un logo de charte très agrandi (non vérifié en capture).
