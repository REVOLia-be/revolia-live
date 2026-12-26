-- Remettre dans l'ordre (type `ordre`) et estimer un nombre (type `estimer`).
-- S'appuie sur les aides de 80_precedente_competition.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uB '00000000-0000-0000-0000-00000000000b'
\set uC '00000000-0000-0000-0000-00000000000c'
\set qz '98c00000-0000-0000-0000-000000000001'

-- ===== Édition =====
call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre, mode_competition) values (:'qz', auth.uid(), 'Quiz ordre et estimation', true);
insert into public.questions (quiz_id, ordre, type, enonce, exercice, duree_secondes) values
  (:'qz', 1, 'ordre',   'Dans quel ordre ?', '{"etapes":["Demander l''accord"," Enregistrer ","Transcrire","Relire"]}', 90),
  (:'qz', 2, 'estimer', 'Combien d''entreprises sur 100 ?', '{"valeur":50,"min":0,"max":100,"unite":" entreprises sur 100 ","marge":5}', 45),
  (:'qz', 3, 'estimer', 'Combien d''habitants ?', '{"valeur":12345,"min":-10,"max":20000,"unite":"","marge":0}', 45),
  (:'qz', 4, 'ordre',   'Personne ne répond', '{"etapes":["a","b","c"]}', 30);
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce) values (%L, 9, 'ordre', 'X')$$, :'qz'), 'exercice_coherent');

reset role;
create or replace function test.exercice_refuse(p_type text, p_exercice text) returns text language plpgsql as $$
begin
  if public.exercice_valide(p_type, p_exercice::jsonb) is distinct from false then
    raise exception 'ÉCHEC : exercice accepté à tort : % %', p_type, p_exercice;
  end if;
  return 'ok refusé : ' || p_type;
end $$;
select test.exercice_refuse('ordre', '{"etapes":["a","b"]}');
select test.exercice_refuse('ordre', '{"etapes":["a","b","c","d","e","f","g"]}');
select test.exercice_refuse('ordre', '{"etapes":["a","b","A "]}');
select test.exercice_refuse('ordre', '{"etapes":["a","b"," "]}');
select test.exercice_refuse('ordre', '{"etapes":["a","b",3]}');
select test.exercice_refuse('ordre', format('{"etapes":["a","b","%s"]}', repeat('x', 81)));
select test.exercice_refuse('ordre', '{"etapes":"abc"}');
select test.exercice_refuse('ordre', '{}');
select test.exercice_refuse('estimer', '{"valeur":101,"min":0,"max":100,"unite":"","marge":5}');  -- hors de l'échelle
select test.exercice_refuse('estimer', '{"valeur":2,"min":0,"max":4,"unite":"","marge":0}');      -- échelle trop courte
select test.exercice_refuse('estimer', '{"valeur":50,"min":100,"max":0,"unite":"","marge":5}');   -- à l'envers
select test.exercice_refuse('estimer', '{"valeur":50,"min":0,"max":100,"unite":"","marge":26}');  -- marge trop large
select test.exercice_refuse('estimer', '{"valeur":50,"min":0,"max":100,"unite":"","marge":-1}');
select test.exercice_refuse('estimer', '{"valeur":50.3,"min":0,"max":100,"unite":"","marge":5}'); -- nombres entiers
select test.exercice_refuse('estimer', '{"valeur":"50","min":0,"max":100,"unite":"","marge":5}');
select test.exercice_refuse('estimer', '{"valeur":null,"min":0,"max":100,"unite":"","marge":5}');
select test.exercice_refuse('estimer', '{"valeur":50,"min":0,"max":100,"marge":5}');
select test.exercice_refuse('estimer', '{"valeur":5,"min":0,"max":2000000000,"unite":"","marge":5}');
select test.exercice_refuse('estimer', '{"valeur":99999999999,"min":0,"max":99999999999,"unite":"","marge":5}');
select test.verifier(array(select public.pas_estimation(0, m) from unnest(array[5, 200, 201, 500, 1000, 1001, 100000, 2000000000]::bigint[]) m)
                     = array[1, 1, 2, 5, 5, 10, 500, 10000000]::bigint[], 'pas du curseur : un nombre rond, 200 crans au plus');

-- ===== Session (mode compétition) =====
call test.devenir(:'uF');
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.quiz where id = :'qz'), false);
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uB'); select public.rejoindre_session(current_setting('test.code'), 'Bob');
call test.devenir(:'uC'); select public.rejoindre_session(current_setting('test.code'), 'Chloé');
reset role;
select set_config('test.bon', (select solution::text from public.questions_session where id = test.qid(test.s(), 1)), false);
select test.verifier((select array(select exercice -> 'etapes' ->> i::int from jsonb_array_elements_text(solution) with ordinality t(i, o) order by o)
                             = array['Demander l''accord', 'Enregistrer', 'Transcrire', 'Relire']
                             and solution <> '[0,1,2,3]'::jsonb
                      from public.questions_session where id = test.qid(test.s(), 1)), 'étapes mélangées, la solution redonne le bon ordre');
select test.verifier((select solution = '[50]'::jsonb and exercice = '{"min":0,"max":100,"pas":1,"unite":"entreprises sur 100","marge":5}'::jsonb
                      from public.questions_session where id = test.qid(test.s(), 2)), 'estimation : la réponse reste dans la solution');
select test.verifier((select exercice = '{"min":-10,"max":20000,"pas":200,"unite":"","marge":100}'::jsonb
                      from public.questions_session where id = test.qid(test.s(), 3)), 'grande échelle : la marge couvre l''écart entre deux crans');

-- ----- Q1 : ordre -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select test.verifier(jsonb_array_length(public.etat_session(test.s())->'question'->'exercice'->'etapes') = 4
                     and public.etat_session(test.s())::text not like '%solution%', 'la salle reçoit les étapes, pas la solution');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2,null]'), 'Range toutes les étapes');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2,2]'), 'une seule fois');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2,4]'), 'Réponse invalide');
select public.repondre(test.qid(test.s(), 1), current_setting('test.bon')::jsonb);
-- Bob échange les deux dernières étapes : deux sur quatre à leur place
call test.devenir(:'uB');
select public.repondre(test.qid(test.s(), 1), jsonb_build_array(b->0, b->1, b->3, b->2)) from (select current_setting('test.bon')::jsonb b) x;
call test.devenir(:'uF'); select public.fermer_question(test.s());
select test.verifier(r->'solution' = current_setting('test.bon')::jsonb and r->'reussite' = '[100,100,50,50]'::jsonb
                     and (r->>'taux_reussite')::int = 75 and (r->>'nb_parfaits')::int = 1 and not (r ? 'estimations'), 'résultats de l''ordre, position par position')
  from (select public.resultats_question(test.qid(test.s(), 1)) r) x;
call test.devenir(:'uB');
select test.verifier(r->'mon_detail' = '[true,true,false,false]'::jsonb and r->'presque' = 'true'::jsonb and (r->>'ma_contribution')::numeric = 1.5, 'Bob : 2 sur 4')
  from (select public.resultats_question(test.qid(test.s(), 1)) r) x;

-- ----- Q2 : estimation -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select test.verifier(not (public.etat_session(test.s())->'question'->'exercice' ? 'valeur'), 'la bonne valeur ne sort pas avant la fermeture');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '101'), 'Choisis un nombre');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[101]'), 'entre 0 et 100');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[-1]'), 'entre 0 et 100');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[null]'), 'Choisis un nombre');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[12.5]'), 'Choisis un nombre');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[]'), 'Choisis un nombre');
select public.repondre(test.qid(test.s(), 2), '[55]');                                   -- dans la marge : juste
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 2), '[20]');          -- 25 au-delà de la marge, sur 50
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 2), '[0]');           -- 45 au-delà de la marge
call test.devenir(:'uF'); select public.fermer_question(test.s());
select test.verifier(r->'solution' = '[50]'::jsonb and r->'estimations' = '[0,20,55]'::jsonb and r->'mediane' = '20'::jsonb
                     and r->'reussite' = '[33]'::jsonb and (r->>'nb_parfaits')::int = 1 and (r->>'taux_reussite')::int = 53, 'estimations triées, sans nom, et celle du milieu')
  from (select public.resultats_question(test.qid(test.s(), 2)) r) x;
reset role;
select test.verifier(array(select score from public.reponses where question_id = test.qid(test.s(), 2) order by score) = array[0.1, 0.5, 1]
                     and (select count(*) = 1 from public.reponses where question_id = test.qid(test.s(), 2) and est_correcte), 'la note descend avec la distance');
select test.verifier(public.score_exercice('estimer', '{"min":0,"max":1000000000,"marge":0}', '[500000000]', '[500000001]') = 0.9999,
  'jamais « juste » par arrondi');
select test.verifier(public.score_exercice('estimer', '{"min":0,"max":100,"marge":5}', '[100]', '[0]') = 0, 'jamais de note négative');
call test.devenir(:'uC');
select test.verifier(public.resultats_question(test.qid(test.s(), 2))->'ma_reponse' = '[0]'::jsonb
                     and public.resultats_question(test.qid(test.s(), 2))->'mon_detail' = '[false]'::jsonb, 'Chloé retrouve son estimation');

-- ----- Q3 : grande échelle, le cran le plus proche compte comme juste -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 3), '[12400]');
call test.devenir(:'uF'); select public.fermer_question(test.s());
reset role;
select test.verifier((select est_correcte from public.reponses where question_id = test.qid(test.s(), 3)), 'le cran le plus proche est juste');

-- ----- Q4 : personne ne répond, puis export -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s()); select public.fermer_question(test.s());
select test.verifier(public.resultats_question(test.qid(test.s(), 4))->'reussite' = '[null,null,null]'::jsonb, 'ordre sans réponse');
select test.verifier((select count(*) = 1 from public.export_session(test.s()) e where e::text like '%20 entreprises sur 100%')
                     and (select count(*) = 1 from public.export_session(test.s()) e where e::text like '%1. Demander l''accord ; 2. Enregistrer ; 3. Transcrire ; 4. Relire%'),
  'export : réponses en toutes lettres');
reset role;
select test.verifier(not has_function_privilege('authenticated', 'public.pas_estimation(bigint, bigint)', 'execute')
                     and not has_function_privilege('authenticated', 'public.score_exercice(public.type_question, jsonb, jsonb, jsonb)', 'execute'), 'aides internes fermées');
drop function test.exercice_refuse(text, text);
\echo '✅ Ordre et estimation : tous les tests sont passés.'
