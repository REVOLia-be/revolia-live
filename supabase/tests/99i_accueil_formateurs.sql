-- Invitation d'un formateur et page « Bien démarrer ». Noms fictifs. S'exécute après 99h_suivi_disponibilites.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

insert into auth.users (id, email, email_confirmed_at) values
  ('00000000-0000-0000-0000-0000000000b0', 'chef@exemple.be', now()),
  ('00000000-0000-0000-0000-0000000000b1', 'Noa.Nouveau@Exemple.be', now()),
  ('00000000-0000-0000-0000-0000000000b2', 'curieux@exemple.be', now()),
  ('00000000-0000-0000-0000-0000000000b3', 'pas.verifie@exemple.be', null);
insert into public.formateurs (id, email, est_admin) values ('00000000-0000-0000-0000-0000000000b0', 'chef@exemple.be', true);
insert into public.suivi_formateurs (notion_id, nom, email) values ('ac-1', 'Noa Nouveau', 'noa.nouveau@exemple.be'), ('ac-2', 'Sans Adresse', null);
create function test.ac_fiche(p text) returns uuid language sql security definer as $$ select id from public.suivi_formateurs where notion_id = p $$;
create function test.ac_etapes() returns text language sql as $$
  select coalesce(string_agg(key, ',' order by key), '') from jsonb_each_text(public.formateur_accueil()->'etapes') where value = 'true' $$;

-- ===== 1. Droits =====
set role anon;
select test.doit_echouer('select public.formateur_accepter_invitation()', 'permission');
select test.doit_echouer('select public.admin_accueil()', 'permission');
select test.doit_echouer('select public.formateur_afficher_accueil(false)', 'permission');
reset role;
select test.pf_qui('b2');
set role authenticated;
select test.doit_echouer('select public.admin_accueil()', 'administrateurs');
select test.doit_echouer('select public.admin_inviter_formateur(null, ''Moi'', ''curieux@exemple.be'', false)', 'administrateurs');
select test.doit_echouer('select public.admin_annuler_invitation(gen_random_uuid())', 'administrateurs');
select test.doit_echouer('select public.formateur_accueil()', 'formateurs');
select test.doit_echouer('select public.formateur_confirmer_profil(''X'')', 'formateurs');
select test.doit_echouer('select public.formateur_afficher_accueil(false)', 'formateurs');
select test.doit_echouer('select * from public.formateurs_invitations', 'permission');
select test.doit_echouer('select * from public.formateurs_accueil', 'permission');
select test.doit_echouer('select public.accueil_etapes(auth.uid())', 'permission');
select test.doit_echouer('select public.question_de_demonstration(''x'')', 'permission');
select test.verifier(not public.formateur_accepter_invitation(), 'sans invitation : pas formateur');

-- ===== 2. Inviter =====
select test.pf_qui('b0');
select test.verifier(public.admin_accueil()->'fiches' @> '[{"nom":"Noa Nouveau"},{"nom":"Sans Adresse"}]', 'fiches Notion sans compte proposées');
select test.doit_echouer('select public.admin_inviter_formateur(test.ac_fiche(''ac-2''), null, null, false)', 'adresse');
select test.doit_echouer('select public.admin_inviter_formateur(null, ''Chef'', ''CHEF@exemple.be'', false)', 'déjà formateur');
select test.doit_echouer('select public.admin_inviter_formateur(null, ''X'', ''pas une adresse'', false)', 'adresse');
select public.admin_inviter_formateur(test.ac_fiche('ac-1'), null, null, true);
select public.admin_inviter_formateur(test.ac_fiche('ac-1'), null, null, true);
select test.verifier(jsonb_array_length(public.admin_accueil()->'invitations') = 1 and public.admin_accueil()->'invitations'->0->>'nom' = 'Noa Nouveau', 'invité deux fois : une seule invitation');
select test.verifier(not public.admin_accueil()->'fiches' @> '[{"nom":"Noa Nouveau"}]', 'fiche invitée retirée du choix');
select public.admin_inviter_formateur(null, 'Pas Vérifié', 'Pas.Verifie@exemple.be', null);
select public.admin_inviter_formateur(null, 'Curieux', 'curieux@exemple.be', null);
select test.verifier((select string_agg(x->>'email' || '=' || (x->>'relie'), ',' order by x->>'email') from jsonb_array_elements(public.admin_accueil()->'invitations') x) = 'curieux@exemple.be=false,noa.nouveau@exemple.be=true,pas.verifie@exemple.be=false', 'invitation sans fiche signalée');
select public.admin_annuler_invitation((select (x->>'id')::uuid from jsonb_array_elements(public.admin_accueil()->'invitations') x where x->>'email' = 'curieux@exemple.be'));
reset role;
select test.verifier((select rappels from public.suivi_formateurs where notion_id = 'ac-1'), 'rappels activés');
set role authenticated;

-- ===== 3. Première connexion =====
select test.pf_qui('b2');
select test.verifier(not public.formateur_accepter_invitation(), 'invitation annulée : pas formateur');
select test.pf_qui('b3');
select test.verifier(not public.formateur_accepter_invitation(), 'adresse non vérifiée : pas formateur');
select test.pf_qui('b1');
select test.verifier(public.formateur_accepter_invitation() and public.formateur_accepter_invitation(), 'invitée : formateur, même appelé deux fois');
select test.verifier(not public.est_admin(), 'jamais administrateur');
select test.verifier(public.formateur_accueil()->>'nom' = 'Noa Nouveau' and (public.formateur_accueil()->>'relie')::boolean and (public.formateur_accueil()->>'invite')::boolean, 'nom repris, planning relié');
select test.verifier(test.ac_etapes() = '', 'aucune étape faite');

-- ===== 4. Étapes =====
select test.doit_echouer('select public.formateur_confirmer_profil(''  '')', 'prénom');
select public.formateur_confirmer_profil(' Noa N. ');
select test.verifier(test.ac_etapes() = 'profil' and public.formateur_accueil()->>'nom' = 'Noa N.', 'profil');
insert into public.quiz (id, formateur_id, titre) values ('b0000000-0000-0000-0000-000000000001', auth.uid(), 'Démo renommée'), ('b0000000-0000-0000-0000-000000000002', auth.uid(), 'Le mien');
insert into public.questions (quiz_id, ordre, type, enonce) values
  ('b0000000-0000-0000-0000-000000000001', 1, 'ouverte', 'Que veut dire « IA » ?'),
  ('b0000000-0000-0000-0000-000000000001', 2, 'ouverte', 'Qu''est-ce qu''un « prompt » ?'),
  ('b0000000-0000-0000-0000-000000000001', 3, 'ouverte', 'Quelle bonne habitude avoir avec une réponse de l''IA ?'),
  ('b0000000-0000-0000-0000-000000000002', 1, 'ouverte', 'Un ?'), ('b0000000-0000-0000-0000-000000000002', 2, 'ouverte', 'Deux ?');
select test.verifier(test.ac_etapes() = 'profil', 'ni la démonstration, ni deux questions, ne comptent');
begin;
insert into public.supports (quiz_id, nom, fichier, diapos) values ('b0000000-0000-0000-0000-000000000002', 'Support', auth.uid() || '/essai.html', '[{"cle":"a","titre":"Une","notes":"","empreinte":"x","masquee":false,"apres":null}]');
select test.verifier(test.ac_etapes() = 'profil,quiz', 'des slides suffisent');
rollback;
update public.quiz set titre = 'Sans titre' where id = 'b0000000-0000-0000-0000-000000000002';
insert into public.questions (quiz_id, ordre, type, enonce) values ('b0000000-0000-0000-0000-000000000002', 3, 'ouverte', 'Trois ?');
select test.verifier(test.ac_etapes() = 'profil', 'modèle ou brouillon sans titre : ne compte pas encore');
update public.quiz set titre = 'Le mien' where id = 'b0000000-0000-0000-0000-000000000002';
select test.verifier(test.ac_etapes() = 'profil,quiz', 'trois questions à soi et un titre');
create temp table ac_s as select (public.lancer_session('b0000000-0000-0000-0000-000000000001', false, null)->>'session_id')::uuid as id;
reset role;
update public.sessions set etat = 'terminee' where id = (select id from ac_s);
set role authenticated;
select test.verifier(test.ac_etapes() = 'profil,quiz', 'session sans participant : ne compte pas');
reset role;
insert into public.participants (session_id, utilisateur_id, pseudo) select id, '00000000-0000-0000-0000-00000000000a', 'Tel' from ac_s;
set role authenticated;
select test.verifier(test.ac_etapes() = 'essai,profil,quiz', 'démonstration terminée : essai, pas répétition');
create temp table ac_r as select (public.lancer_session('b0000000-0000-0000-0000-000000000002', false, null)->>'session_id')::uuid as id;
reset role;
insert into public.participants (session_id, utilisateur_id, pseudo) select id, '00000000-0000-0000-0000-00000000000a', 'Tel' from ac_r;
set role authenticated;
select test.verifier(test.ac_etapes() = 'essai,profil,quiz', 'répétition en cours : pas encore cochée');
reset role;
update public.sessions set etat = 'terminee' where id = (select id from ac_r);
set role authenticated;
select test.verifier(test.ac_etapes() = 'essai,profil,quiz,repetition', 'sa présentation menée au bout : répétition');
create temp table ac_j as select public.suivi_formateur_creer_agenda('google') as jeton;
select test.verifier((public.formateur_accueil()->>'agenda_en_attente')::boolean and test.ac_etapes() = 'essai,profil,quiz,repetition', 'agenda pas encore lu : en attente');
reset role;
select public.suivi_agenda_flux((select jeton from ac_j));
set role authenticated;
select test.verifier(test.ac_etapes() = 'agenda,essai,profil,quiz,repetition' and not (public.formateur_accueil()->>'agenda_en_attente')::boolean, 'agenda lu');
select public.suivi_marquer_jour(current_date + 10, 'libre');
select test.verifier(test.ac_etapes() = 'agenda,essai,jours,profil,quiz,repetition', 'tout est fait');
select public.suivi_marquer_jour(current_date + 10, null);
delete from public.quiz where formateur_id = auth.uid();
reset role;
delete from public.sessions where id in (select id from ac_s union select id from ac_r);
set role authenticated;
select test.verifier(test.ac_etapes() = 'agenda,essai,jours,profil,quiz,repetition', 'une étape faite le reste après effacement');

-- « Ne plus afficher », puis remettre : les étapes ne bougent pas.
select test.verifier(not (public.formateur_accueil()->>'masque')::boolean, 'affichée par défaut');
select public.formateur_afficher_accueil(false);
select test.verifier((public.formateur_accueil()->>'masque')::boolean and test.ac_etapes() = 'agenda,essai,jours,profil,quiz,repetition', 'masquée, étapes gardées');
select test.pf_qui('b0');
select test.verifier(not (public.formateur_accueil()->>'masque')::boolean, 'masquée pour elle seule');
select test.pf_qui('b1');
select public.formateur_afficher_accueil(true);
select test.verifier(not (public.formateur_accueil()->>'masque')::boolean, 'remise');

-- ===== 5. Suivi par l'administration, compte désactivé =====
select test.pf_qui('b0');
select test.verifier((public.admin_accueil()->'parcours'->'00000000-0000-0000-0000-0000000000b1'->>'essai')::boolean, 'avancement visible');
select test.verifier(public.admin_accueil()->'sans_fiche' = '[]', 'invitée avec fiche : rien à signaler');
reset role;
update public.suivi_formateurs set absent_de_notion = true where notion_id = 'ac-1';
set role authenticated;
select test.verifier(public.admin_accueil()->'sans_fiche' = '["00000000-0000-0000-0000-0000000000b1"]', 'invitée sans fiche : signalée, elle seule');
reset role;
update public.suivi_formateurs set absent_de_notion = false where notion_id = 'ac-1';
set role authenticated;
select test.verifier(not (public.formateur_accueil()->>'invite')::boolean, 'compte ancien : pas de rappel');
select public.admin_modifier_formateur('00000000-0000-0000-0000-0000000000b1', false, false);
select test.doit_echouer('select public.admin_inviter_formateur(test.ac_fiche(''ac-1''), null, null, false)', 'Réactive');
select test.pf_qui('b1');
select test.verifier(not public.formateur_accepter_invitation(), 'compte désactivé : le reste');
reset role;
select test.pf_qui('');
