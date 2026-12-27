-- Après la session : exclusion des organismes et des formations, fiche, exercices, emails.
-- S'appuie sur les aides de 10_scenario.sql, 60_code_permanent… et 80_precedente_competition.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uB '00000000-0000-0000-0000-00000000000b'
\set qz '98a00000-0000-0000-0000-000000000001'
\set orgOui '98a00000-0000-0000-0000-0000000000a1'
\set orgNon '98a00000-0000-0000-0000-0000000000a2'
\set seOui '98a00000-0000-0000-0000-0000000000b1'
\set seNon '98a00000-0000-0000-0000-0000000000b2'

reset role;
update public.formateurs set est_admin = false where id = :'uF';
insert into auth.users (id, is_anonymous) values (:'uB', true) on conflict do nothing;
insert into public.suivi_organismes (id, notion_id, nom) values (:'orgOui', 'n-98a-oui', 'Centre Ouvert'), (:'orgNon', 'n-98a-non', 'Académie Close');
insert into public.suivi_seances (id, notion_id, organisme_id, titre, statut_notion, debut, fin) values
  (:'seOui', 'n-98a-s1', :'orgOui', 'IA au bureau', 'Confirmé', now() - interval '3 hours', now() + interval '10 minutes'),
  (:'seNon', 'n-98a-s2', :'orgNon', 'IA chez eux', 'Confirmé', now() - interval '60 days', now() - interval '60 days');

create or replace function test.refus(p uuid) returns text language sql security definer as $$ select public.apres_refus(p) $$;
create or replace function test.sql_admin(p text) returns void language plpgsql security definer as $$ begin execute p; end $$;
create or replace function test.fiche(p_col text) returns text language plpgsql security definer as $$
declare r text; begin execute format('select (%s)::text from public.apres_fiches where session_id = test.s() order by cree_le limit 1', p_col) into r; return r; end $$;
create or replace function test.envois(p_etat text) returns int language sql security definer as $$
  select count(*)::int from public.apres_envois e join public.apres_fiches f on f.id = e.fiche_id where f.session_id = test.s() and e.etat = p_etat $$;
create or replace function test.a_envoyer() returns jsonb language sql security definer as $$ select public.apres_a_envoyer() $$;
grant execute on all functions in schema test to authenticated;

-- Dates : jamais le week-end, deux jours d'écart au moins
select test.verifier(public.apres_dates('2027-01-19') = '{2027-01-20,2027-01-22,2027-01-26}', 'mardi : mercredi, vendredi, mardi');
select test.verifier(public.apres_dates('2027-01-29') = '{2027-02-01,2027-02-03,2027-02-05}', 'vendredi : lundi, mercredi, vendredi');
select test.verifier((select bool_and(extract(isodow from d) < 6 and (p is null or d - p >= 2))
  from generate_series(date '2027-01-01', '2027-02-28', interval '1 day') j,
       lateral (select d, lag(d) over (order by d) p from unnest(public.apres_dates(j::date)) d) x), 'aucun week-end, deux jours d''écart');

-- Contenu du formateur
call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre) values (:'qz', auth.uid(), 'Premiers pas');
insert into public.questions (quiz_id, ordre, type, enonce, duree_secondes) values (:'qz', 1, 'ouverte', 'Ton avis ?', 30);
\set contenu '{"actions":["Reformuler un email"],"essentiel":["Relis toujours."],"prompt":"Reformule cet email.","jour1":{"type":"classer","enonce":"Que donner à une IA ?","exercice":{"cases":["Oui","Non"],"cartes":[{"texte":"Un prix public","case":0},{"texte":"Un mot de passe","case":1},{"texte":"Un dossier médical","case":1}]},"explication":"Un accès ne se partage pas."},"jour3":{"titre":"Un vrai email","intro":"Prends un email à écrire.","prompt":"Reformule-le."}}'
select test.doit_echouer_code(format('select public.apres_enregistrer(%L, %L, true)', :'qz', '{"actions":[]}'), '22023');
select from public.apres_enregistrer(:'qz', '{"actions":[]}', false);   -- un brouillon incomplet s'enregistre
select from public.apres_enregistrer(:'qz', :'contenu', true);
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.quiz where id = :'qz'), false);
call test.devenir(:'uA'); select from public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uB'); select from public.rejoindre_session(current_setting('test.code'), 'Bob');
call test.devenir(:'uF');
select from public.ouvrir_question(test.s()); select from public.fermer_question(test.s()); select from public.passer_au_bilan(test.s());

-- EXCLUSION : rien sans groupe, rien si l'organisme est exclu, rien si la formation est éteinte
select test.verifier(test.refus(test.s()) = 'sans_groupe', 'sans groupe : rien');
select test.verifier(public.apres_rattacher(test.s(), :'seOui') = 'organisme_exclu', 'organisme exclu par défaut');
select test.doit_echouer_code(format('select public.apres_rattacher(%L, %L)', test.s(), :'seNon'), '22023'); -- pas ce jour-là
select test.doit_echouer_code(format('select public.apres_admin_regler_organisme(%L, true)', :'orgOui'), '42501'); -- un formateur ne peut pas autoriser
select test.doit_echouer_code(format('select public.apres_admin_regler_seance(%L, true)', :'seOui'), '42501');
call test.devenir(:'uA');
select test.verifier(public.apres_etat(test.s()) is null, 'participant d''un organisme exclu : rien à l''écran');
select test.doit_echouer_code(format('select public.apres_creer_fiche(%L, %L)', test.s(), 'x'), '55000');

-- L'administration : l'organisme commande, puis la formation
reset role;
update public.formateurs set est_admin = true where id = :'uF';
call test.devenir(:'uF');
select test.doit_echouer_code(format('select public.apres_admin_regler_seance(%L, true)', :'seOui'), '22023');
select from public.apres_admin_regler_organisme(:'orgOui', true);
select test.verifier(test.refus(test.s()) = 'formation_eteinte', 'organisme autorisé, formation encore éteinte');
select from public.apres_admin_regler_seance(:'seOui', true);
select test.verifier(test.refus(test.s()) is null, 'organisme autorisé et formation activée');
select test.verifier((public.apres_groupes(:'qz') #>> '{actif}')::boolean, 'groupes proposés au lancement');

-- Mauvais rattachement : nom d'un organisme exclu dans le titre, autre jour, autre groupe au même moment
select test.sql_admin($$update public.sessions set titre = 'ACADEMIE close : premiers pas' where id = test.s()$$);
select test.verifier(test.refus(test.s()) = 'nom_exclu', 'nom d''un organisme exclu dans le titre');
select test.sql_admin($$update public.sessions set titre = 'Premiers pas', charte = '{"nom":"Academie Close"}' where id = test.s()$$);
select test.verifier(test.refus(test.s()) = 'nom_exclu', 'charte d''un organisme exclu');
select test.sql_admin($$update public.sessions set charte = null, cree_le = cree_le - interval '2 days' where id = test.s()$$);
select test.verifier(test.refus(test.s()) = 'autre_jour', 'session d''un autre jour');
select test.sql_admin($$update public.sessions set cree_le = cree_le + interval '2 days' where id = test.s()$$);
select test.sql_admin(format('update public.suivi_seances set debut = now() - interval ''1 hour'', fin = now() + interval ''10 minutes'' where id = %L', :'seNon'));
select test.verifier(test.refus(test.s()) = 'seance_exclue_en_meme_temps', 'séance d''un organisme exclu au même moment');
select test.sql_admin(format('update public.suivi_seances set debut = now() - interval ''60 days'', fin = now() - interval ''60 days'' where id = %L', :'seNon'));
select test.sql_admin(format('update public.suivi_seances set statut_notion = ''Annulé'' where id = %L', :'seOui'));
select test.verifier(test.refus(test.s()) = 'seance_non_confirmee', 'séance annulée');
select test.sql_admin(format('update public.suivi_seances set statut_notion = ''Confirmé'' where id = %L', :'seOui'));
select test.verifier(test.refus(test.s()) is null, 'tout est de nouveau en ordre');

-- Fiche
select test.sql_admin($$update public.parametres_generaux set url_confidentialite = null where id = 1$$);
call test.devenir(:'uA');
select test.verifier(public.apres_etat(test.s()) -> 'actions' ->> 0 = 'Reformuler un email', 'première action proposée');
select set_config('test.j', public.apres_creer_fiche(test.s(), 'Reformuler un email')::text, false);
select test.verifier(public.apres_creer_fiche(test.s(), 'Autre') = current_setting('test.j')::uuid, 'une seule fiche par personne');
select test.verifier(public.apres_fiche(current_setting('test.j')::uuid) -> 'jour1' = 'null'::jsonb, 'exercice pas encore ouvert');
select test.verifier(public.apres_fiche(current_setting('test.j')::uuid)::text not like '%solution%', 'aucune solution dans la fiche');
select test.doit_echouer_code(format('select public.apres_repondre(%L, 1, %L)', current_setting('test.j'), '[0,0,0]'), '55000');
select test.doit_echouer_code(format('select public.apres_inscrire(%L, %L)', current_setting('test.j'), 'alice@exemple.be'), '55000'); -- sans politique de confidentialité
select test.sql_admin($$update public.parametres_generaux set url_confidentialite = 'https://exemple.be/vie-privee', newsletter_active = true where id = 1$$);
select test.doit_echouer_code(format('select public.apres_inscrire(%L, %L)', current_setting('test.j'), 'alice@'), '22023');
select from public.apres_inscrire(current_setting('test.j')::uuid, ' Alice@Exemple.be ');
select from public.apres_inscrire(current_setting('test.j')::uuid, 'alice@exemple.be');
select test.verifier(test.envois('programme') = 4, 'la fiche et trois exercices programmés, une seule fois');
select test.verifier(public.apres_fiche(current_setting('test.j')::uuid) -> 'nouvelles' = 'null'::jsonb, 'nouvelles : pas depuis la salle');
select test.doit_echouer_code('select public.apres_a_envoyer()', '42501');
select test.doit_echouer_code('select * from public.apres_fiches', '42501');

-- Envoi : seulement ce qui est dû
select set_config('test.lot', test.a_envoyer()::text, false);
select test.verifier(jsonb_array_length(current_setting('test.lot')::jsonb) = 1 and current_setting('test.lot')::jsonb #>> '{0,numero}' = '0', 'seule la fiche part tout de suite');
select test.verifier(jsonb_array_length(test.a_envoyer()) = 0, 'jamais deux fois');
select test.sql_admin(format('select public.apres_noter_envoi(%L, true)', current_setting('test.lot')::jsonb #>> '{0,id}'));
select set_config('test.je', test.fiche('jeton_email'), false);

-- J+1 : réponse corrigée par le serveur
select test.sql_admin($$update public.apres_fiches set dates = array[current_date - 6, current_date - 4, current_date - 1] where session_id = test.s()$$);
select test.doit_echouer_code(format('select public.apres_repondre(%L, 1, %L)', current_setting('test.j'), '[0,null,0]'), '22023');
select set_config('test.r', public.apres_repondre(current_setting('test.j')::uuid, 1, test.fiche('solution')::jsonb)::text, false);
select test.verifier(current_setting('test.r')::jsonb #>> '{jour1,explication}' = 'Un accès ne se partage pas.' and test.fiche('score')::numeric = 1, 'J+1 corrigé');
select from public.apres_repondre(current_setting('test.j')::uuid, 2);
select from public.apres_repondre(current_setting('test.j')::uuid, 3, '"essaye"');
select test.verifier(public.apres_fiche(current_setting('test.je')::uuid) #>> '{nouvelles,inscrit}' = 'false', 'nouvelles proposées depuis le lien reçu par email');
reset role;
select test.verifier(public.newsletter_confirmer(current_setting('test.je')::uuid) ->> 'email' = 'alice@exemple.be', 'nouvelles : acceptées');
select test.doit_echouer(format('select public.newsletter_confirmer(%L)', current_setting('test.j')), 'plus valide');

-- Bilan du formateur : des totaux seulement
call test.devenir(:'uF');
select test.verifier(public.apres_bilan(test.s()) @> '{"inscrits":1,"faits":[1,1,1],"au_moins_un":1,"essaye":1,"nouvelles":1}', 'totaux');
select test.verifier(public.apres_bilan(test.s())::text not like '%lice%', 'aucun nom, aucune adresse');

-- Arrêt en un clic : adresse effacée, plus rien ne part
call test.devenir(:'uB');
select set_config('test.jb', public.apres_creer_fiche(test.s(), 'Lire un document')::text, false);
select from public.apres_inscrire(current_setting('test.jb')::uuid, 'bob@exemple.be');
select from public.apres_arreter(current_setting('test.jb')::uuid);
reset role;
select test.verifier((select email is null and arretee_le is not null from public.apres_fiches where jeton = current_setting('test.jb')::uuid), 'adresse effacée à l''arrêt');
select test.verifier(not exists (select 1 from public.apres_envois e join public.apres_fiches f on f.id = e.fiche_id where f.jeton = current_setting('test.jb')::uuid and e.etat = 'programme'), 'plus rien de programmé');

-- Exclure l'organisme APRÈS l'inscription : tout s'arrête, même un email déjà dû
call test.devenir(:'uB');
select from public.apres_inscrire(current_setting('test.jb')::uuid, 'bob@exemple.be');
call test.devenir(:'uF');
select from public.apres_admin_regler_organisme(:'orgOui', false);
select test.verifier(jsonb_array_length(test.a_envoyer()) = 0, 'organisme exclu : aucun email ne part');
select test.verifier(test.envois('programme') = 0, 'organisme exclu : plus rien de programmé');
reset role;
select test.verifier(not exists (select 1 from public.apres_fiches where session_id = test.s() and email is not null), 'organisme exclu : adresses effacées');
select test.verifier((select not exercices_actifs from public.suivi_seances where id = :'seOui'), 'organisme exclu : ses formations sont éteintes');
set role anon;
select test.doit_echouer(format('select public.apres_fiche(%L)', current_setting('test.jb')), 'plus disponible');
reset role;

-- Changement d'organisme dans Notion : le garde-fou rejoue avant l'envoi, sans passer par l'administration
update public.suivi_organismes set exercices_autorises = true where id = :'orgOui';
update public.suivi_seances set exercices_actifs = true where id = :'seOui';
call test.devenir(:'uB');
select from public.apres_inscrire(current_setting('test.jb')::uuid, 'bob@exemple.be');
reset role;
update public.suivi_seances set organisme_id = :'orgNon' where id = :'seOui';
select test.verifier(jsonb_array_length(public.apres_a_envoyer()) = 0, 'séance passée chez un organisme exclu : rien ne part');
select test.verifier(not exists (select 1 from public.apres_fiches where session_id = test.s() and email is not null), 'et l''adresse est effacée');

-- Conservation : 30 jours après le dernier exercice
update public.apres_fiches set email = 'vieux@exemple.be', dates = array[current_date - 40, current_date - 38, current_date - 32] where session_id = test.s();
select test.verifier(public.apres_purger() >= 2, 'purge quotidienne');
select test.verifier(not exists (select 1 from public.apres_fiches where email is not null and session_id = test.s()), 'adresses effacées après 30 jours');

update public.parametres_generaux set url_confidentialite = null, newsletter_active = false where id = 1;
delete from public.quiz where id = :'qz';
delete from public.sessions where id = test.s();
delete from public.suivi_seances where notion_id like 'n-98a%';
delete from public.suivi_organismes where notion_id like 'n-98a%';
