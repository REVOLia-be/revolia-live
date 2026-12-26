-- Carte des idées : réservée au formateur, sans pseudo, relue avant d'être projetée, nombre de demandes borné.
-- S'appuie sur les aides de 80_precedente_competition.sql (test.devenir, test.s, test.qid).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uB '00000000-0000-0000-0000-00000000000b'
\set qz '97c00000-0000-0000-0000-000000000001'

-- Identifiant de la n-ième réponse envoyée.
create or replace function test.ci(n int) returns text language sql stable as $$ select current_setting('test.i')::jsonb->'reponses'->n->>'id' $$;
grant execute on function test.ci(int) to authenticated;

call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre) values (:'qz', auth.uid(), 'Quiz carte des idées');
insert into public.questions (quiz_id, ordre, type, enonce, max_reponses, duree_secondes) values
  (:'qz', 1, 'ouverte', 'Que confierais-tu à l''IA ?', 5, 60),
  (:'qz', 2, 'nuage', 'Un mot ?', 1, 60);
select set_config('test.s', (public.lancer_session(:'qz')->>'session_id'), false);
select set_config('test.c', (select code from public.sessions where id = test.s()), false);
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.c'), 'Alice');
call test.devenir(:'uB'); select public.rejoindre_session(current_setting('test.c'), 'Bob');
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select public.repondre(test.qid(test.s(), 1), to_jsonb(t)) from unnest(array['Mes emails','Répondre aux mails','Traduire']) t;
call test.devenir(:'uF');
select test.doit_echouer(format('select public.idees_a_ranger(%L)', test.qid(test.s(), 1)), 'Attends la fin');
select public.fermer_question(test.s());
select test.doit_echouer(format('select public.idees_a_ranger(%L)', test.qid(test.s(), 1)), 'au moins 4');
reset role;
insert into public.reponses (question_id, session_id, participant_id, valeur, rang, temps_ms)
select test.qid(test.s(), 1), test.s(), p.id, to_jsonb(t.x), t.n, 1000
  from public.participants p, (values ('Résumer un rapport', 1), ('Un gros mot', 2)) t(x, n) where p.session_id = test.s() and p.pseudo = 'Bob';
update public.reponses set masquee = true where question_id = test.qid(test.s(), 1) and valeur = '"Un gros mot"';

-- ===== Ce qui part : l'énoncé et les textes visibles, rien d'autre =====
call test.devenir(:'uF');
select test.verifier(public.carte_idees(test.qid(test.s(), 1)) is null, 'pas de carte au départ');
select set_config('test.i', public.idees_a_ranger(test.qid(test.s(), 1))::text, false);
select test.verifier(jsonb_array_length(current_setting('test.i')::jsonb->'reponses') = 4 and current_setting('test.i') not like '%gros mot%', 'la réponse masquée ne part pas');
select test.verifier(current_setting('test.i') !~ 'Alice|Bob|participant', 'aucun pseudo ne part');
select test.verifier(public.carte_idees(test.qid(test.s(), 1)) is null, 'demande en cours : toujours pas de carte');
select test.doit_echouer(format('select public.projeter_carte_idees(%L, true)', test.qid(test.s(), 1)), 'pas encore prête');

-- ===== Enregistrer : une réponse une seule fois, jamais celle d'une autre question =====
select public.enregistrer_carte_idees(test.qid(test.s(), 1), jsonb_build_array(
  jsonb_build_object('titre', ' Les emails ', 'reponses', jsonb_build_array(test.ci(1), test.ci(0), test.ci(1))),
  jsonb_build_object('titre', 'Le reste', 'reponses', jsonb_build_array(test.ci(0), test.ci(2), gen_random_uuid(), 'n''importe quoi', test.ci(3)))));
select test.verifier((public.carte_idees(test.qid(test.s(), 1))->'groupes') = jsonb_build_array(
  jsonb_build_object('titre', 'Les emails', 'reponses', jsonb_build_array(test.ci(1), test.ci(0))),
  jsonb_build_object('titre', 'Le reste', 'reponses', jsonb_build_array(test.ci(2), test.ci(3)))), 'doublons et inconnus retirés, ordre gardé');
select test.verifier(not (public.carte_idees(test.qid(test.s(), 1))->>'projetee')::boolean, 'enregistrée, mais pas projetée');
select test.doit_echouer(format('select public.enregistrer_carte_idees(%L, %L)', test.qid(test.s(), 1), '[]'), 'entre 1 et 8');
select test.doit_echouer(format('select public.enregistrer_carte_idees(%L, %L)', test.qid(test.s(), 1), '{}'), 'entre 1 et 8');
select test.doit_echouer(format('select public.enregistrer_carte_idees(%L, %L)', test.qid(test.s(), 1), '[{"titre":" ","reponses":[]}]'), '60 caractères');
select test.doit_echouer(format('select public.enregistrer_carte_idees(%L, %L)', test.qid(test.s(), 1), '[{"titre":"A"}]'), 'incomplète');
select test.doit_echouer(format('select public.enregistrer_carte_idees(%L, %L)', test.qid(test.s(), 1), '[3]'), 'incomplète');
select public.projeter_carte_idees(test.qid(test.s(), 1), true);
select test.verifier((public.carte_idees(test.qid(test.s(), 1))->>'projetee')::boolean, 'projetée à la demande du formateur');

-- ===== Personne d'autre =====
call test.devenir(:'uA');
select test.doit_echouer(format('select public.carte_idees(%L)', test.qid(test.s(), 1)), '');
select test.doit_echouer(format('select public.idees_a_ranger(%L)', test.qid(test.s(), 1)), '');
select test.doit_echouer(format('select public.projeter_carte_idees(%L, true)', test.qid(test.s(), 1)), '');
select test.doit_echouer(format('select public.enregistrer_carte_idees(%L, %L)', test.qid(test.s(), 1), '[{"titre":"A","reponses":[]}]'), '');
select test.doit_echouer(format('select public.question_a_ranger(%L)', test.qid(test.s(), 1)), 'permission denied');
select test.doit_echouer('select 1 from public.cartes_idees', 'permission denied');

-- ===== Nombre de demandes borné ; question reposée = on repart de zéro =====
call test.devenir(:'uF');
select public.idees_a_ranger(test.qid(test.s(), 1)) from generate_series(1, 5);
select test.doit_echouer(format('select public.idees_a_ranger(%L)', test.qid(test.s(), 1)), 'plusieurs fois');
reset role;
update public.cartes_idees set cree_le = cree_le - interval '1 day' where question_id = test.qid(test.s(), 1);
call test.devenir(:'uF');
select test.verifier(public.carte_idees(test.qid(test.s(), 1)) is null, 'question reposée : l''ancienne carte ne revient pas');
select test.doit_echouer(format('select public.enregistrer_carte_idees(%L, %L)', test.qid(test.s(), 1), '[{"titre":"A","reponses":[]}]'), 'Range d''abord');
select public.idees_a_ranger(test.qid(test.s(), 1));
reset role;
select test.verifier((select essais = 1 and not projetee and groupes = '[]' from public.cartes_idees where question_id = test.qid(test.s(), 1)), 'compteur et carte remis à zéro');

-- ===== Autres types refusés ; tout part avec la session =====
call test.devenir(:'uF'); select public.ouvrir_question(test.s()); select public.fermer_question(test.s());
select test.doit_echouer(format('select public.idees_a_ranger(%L)', test.qid(test.s(), 2)), 'question ouverte');
reset role;
delete from public.sessions where id = test.s();
select test.verifier(not exists (select 1 from public.cartes_idees), 'la carte est effacée avec la session');
drop function test.ci(int);
\echo ' Carte des idées : tests passés.'
