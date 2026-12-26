-- « + 30 secondes » : commandes ajouter_30_secondes et fermer_temps_ecoule de piloter_session.
-- S'appuie sur les aides de 80_precedente_competition.sql et de 98_regie.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set qz '98900000-0000-0000-0000-000000000001'

call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre) values (:'qz', auth.uid(), 'Du temps en plus');
insert into public.questions (quiz_id, ordre, type, enonce, duree_secondes) values (:'qz', 1, 'ouverte', 'Ton avis ?', 30);
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes, deux_tours) values
  (:'qz', 2, 'qcm', 'Deux votes', '{A,B}', 0, 30, true);
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.quiz where id = :'qz'), false);
call test.devenir(:'uA'); select from public.rejoindre_session(current_setting('test.code'), 'Alice');

reset role;
create or replace function test.reste(p uuid) returns int language sql security definer as
  $$ select round(extract(epoch from fin_reponses_le - now()))::int from public.sessions where id = p $$;
create or replace function test.finir(p uuid, p_retard interval) returns void language sql security definer as
  $$ update public.sessions set fin_reponses_le = now() - p_retard where id = p $$;

call test.devenir(:'uF');
select test.doit_echouer_code(format('select public.piloter_session(%L, %L, %L)', test.s(), 'ajouter_30_secondes', test.etape(test.s())), '55000');

-- Pendant la question : le temps s'ajoute à ce qui reste, la question ne change pas
select from public.ouvrir_question(test.s());
select set_config('test.e1', test.etape(test.s()), false);
select from public.piloter_session(test.s(), 'ajouter_30_secondes', current_setting('test.e1'));
select test.verifier(test.reste(test.s()) = 60, '30 secondes de plus');
select test.verifier(test.etape(test.s()) = current_setting('test.e1'), 'même étape');

-- La fermeture automatique d'un écran en retard ne ferme pas la question prolongée
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'fermer_temps_ecoule', current_setting('test.e1')));
select test.verifier((select etat = 'question' from public.sessions where id = test.s()), 'question toujours ouverte');

-- Temps fini depuis 5 secondes, pas encore fermée : 30 secondes entières, et les réponses passent à nouveau
reset role; select from test.finir(test.s(), interval '5 seconds');
call test.devenir(:'uA');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '"Trop tard"'), 'temps est écoulé');
call test.devenir(:'uF'); select from public.piloter_session(test.s(), 'ajouter_30_secondes', current_setting('test.e1'));
select test.verifier(test.reste(test.s()) = 30, 'temps fini : repart pour 30 secondes');
call test.devenir(:'uA'); select from public.repondre(test.qid(test.s(), 1), '"Une phrase entière"');

-- Un participant ne peut pas ajouter de temps
select test.doit_echouer_code(format('select public.piloter_session(%L, %L, null)', test.s(), 'ajouter_30_secondes'), '42501');

-- Fin normale : la fermeture automatique ferme ; ensuite, plus de temps à ajouter
reset role; select from test.finir(test.s(), interval '1 second');
call test.devenir(:'uF');
select from public.piloter_session(test.s(), 'fermer_temps_ecoule', current_setting('test.e1'));
select test.verifier((select etat = 'resultats' from public.sessions where id = test.s()), 'fermée à la fin du temps');
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'ajouter_30_secondes', current_setting('test.e1')));

-- Deux votes : possible pendant un vote, jamais pendant la discussion
select from public.ouvrir_question(test.s());
select from public.piloter_session(test.s(), 'ajouter_30_secondes', test.etape(test.s()));
select test.verifier(test.reste(test.s()) = 60, 'premier vote prolongé');
select from public.piloter_session(test.s(), 'fermer_question', test.etape(test.s()));
select test.doit_echouer_code(format('select public.piloter_session(%L, %L, %L)', test.s(), 'ajouter_30_secondes', test.etape(test.s())), '55000');
select from public.terminer_session(test.s());
reset role;
