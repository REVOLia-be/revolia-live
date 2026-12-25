-- Exercices (types `trous`, `relier`, `classer`) : contenu mélangé, solution cachée, note partielle.
-- S'appuie sur les aides de 80_precedente_competition.sql (test.devenir, test.s, test.qid).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uB '00000000-0000-0000-0000-00000000000b'
\set uC '00000000-0000-0000-0000-00000000000c'
\set qz '97b00000-0000-0000-0000-000000000001'

-- ===== Édition : contenu valide ou refusé =====
call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre, mode_competition) values (:'qz', auth.uid(), 'Quiz exercices', true);
insert into public.questions (quiz_id, ordre, type, enonce, exercice, duree_secondes, explication) values
  (:'qz', 1, 'trous',   'Complète le texte.', '{"texte":"Un bon [prompt] donne du [contexte], un [rôle], un [format] et un [exemple].","intrus":["mot de passe","virus"]}', 60, 'Voilà pourquoi.'),
  (:'qz', 2, 'relier',  'Relie chaque mot à sa définition.', '{"paires":[{"gauche":"Prompt","droite":"La consigne"},{"gauche":"Contexte","droite":"La situation"},{"gauche":"Hallucination","droite":"Un fait inventé"}]}', 60, null),
  (:'qz', 3, 'classer', 'Où ranger ces données ?', '{"cases":["Oui","Non"],"cartes":[{"texte":"Un prix public","case":0},{"texte":"Un numéro de compte","case":1},{"texte":"Un horaire","case":0},{"texte":"Un dossier médical","case":1}]}', 60, null),
  (:'qz', 4, 'trous',   'Le même mot deux fois.', '{"texte":"[IA] et encore [IA], pas [moteur].","intrus":[]}', 60, null);
select test.verifier((select count(*) = 4 from public.questions where quiz_id = :'qz'), 'les trois exercices s''enregistrent');

reset role;
create or replace function test.exercice_refuse(p_type text, p_exercice text) returns text language plpgsql as $$
begin
  if public.exercice_valide(p_type, p_exercice::jsonb) is distinct from false then
    raise exception 'ÉCHEC : exercice accepté à tort : % %', p_type, p_exercice;
  end if;
  return 'ok refusé : ' || p_type;
end $$;
select test.exercice_refuse('trous', null);
select test.exercice_refuse('trous', '[]');
select test.exercice_refuse('trous', '{"texte":"Rien à compléter","intrus":["a","b"]}');
select test.exercice_refuse('trous', '{"texte":"Un [seul","intrus":["a","b"]}');
select test.exercice_refuse('trous', '{"texte":"Un [seul] mot","intrus":[]}');
select test.exercice_refuse('trous', '{"texte":"Un [seul] mot","intrus":["SEUL "]}');
select test.exercice_refuse('trous', '{"texte":"Un [seul] mot","intrus":["a","b","c"]}');
select test.exercice_refuse('trous', '{"texte":"[a] [b] [c] [d] [e] [f]","intrus":[]}');
select test.exercice_refuse('trous', '{"texte":"[ ] [b]","intrus":[]}');
select test.exercice_refuse('trous', '{"texte":"[a] [b]"}');
select test.exercice_refuse('relier', '{"paires":[{"gauche":"a","droite":"b"},{"gauche":"c","droite":"d"}]}');
select test.exercice_refuse('relier', '{"paires":[{"gauche":"a","droite":"b"},{"gauche":"c","droite":"B"},{"gauche":"e","droite":"f"}]}');
select test.exercice_refuse('relier', '{"paires":[{"gauche":"a","droite":"b"},{"gauche":"c"},{"gauche":"e","droite":"f"}]}');
select test.exercice_refuse('relier', '{"paires":"abc"}');
select test.exercice_refuse('classer', '{"cases":["A"],"cartes":[{"texte":"a","case":0},{"texte":"b","case":0},{"texte":"c","case":0}]}');
select test.exercice_refuse('classer', '{"cases":["A","B"],"cartes":[{"texte":"a","case":0},{"texte":"b","case":2},{"texte":"c","case":0}]}');
select test.exercice_refuse('classer', '{"cases":["A","B"],"cartes":[{"texte":"a","case":0},{"texte":"b","case":-1},{"texte":"c","case":0}]}');
select test.exercice_refuse('classer', '{"cases":["A","B"],"cartes":[{"texte":"a","case":0},{"texte":"b","case":0.5},{"texte":"c","case":0}]}');
select test.exercice_refuse('classer', '{"cases":["A","B"],"cartes":[{"texte":"a","case":0}]}');
select test.exercice_refuse('qcm', '{"cases":[]}');
call test.devenir(:'uF');
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce) values (%L, 9, 'trous', 'X')$$, :'qz'), 'exercice_coherent');
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce, exercice) values (%L, 9, 'nuage', 'X', '{}')$$, :'qz'), 'exercice_coherent');
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce, choix, exercice) values (%L, 9, 'trous', 'X', '{A,B}', '{"texte":"[a] [b]","intrus":[]}')$$, :'qz'), 'qcm_coherent');

-- ===== Préparation : jamais dans l'ordre d'origine, solution exacte (200 tirages) =====
reset role;
select test.verifier((
  select bool_and(p->'contenu'->'etiquettes'->>(p->'solution'->>0)::int = 'prompt'
              and p->'contenu'->'etiquettes'->>(p->'solution'->>4)::int = 'exemple'
              and jsonb_array_length(p->'solution') = 5
              and jsonb_array_length(p->'contenu'->'etiquettes') = 7
              and jsonb_array_length(p->'contenu'->'segments') = 6
              and p->'contenu'->'etiquettes' <> '["prompt","contexte","rôle","format","exemple","mot de passe","virus"]'::jsonb)
  from (select public.preparer_exercice(q.type, q.exercice) p from public.questions q, generate_series(1, 200) where q.quiz_id = :'qz' and q.ordre = 1) x),
  'trous : la solution désigne les bons mots, l''ordre d''origine n''est jamais servi');
select test.verifier((
  select bool_and(p->'contenu'->'droite'->>(p->'solution'->>2)::int = 'Un fait inventé' and p->'solution' <> '[0,1,2]'::jsonb)
  from (select public.preparer_exercice(q.type, q.exercice) p from public.questions q, generate_series(1, 200) where q.quiz_id = :'qz' and q.ordre = 2) x),
  'relier : les définitions sont mélangées et la solution suit');
select test.verifier((
  select bool_and((p->'solution'->>i)::int = case when p->'contenu'->'cartes'->>i in ('Un prix public', 'Un horaire') then 0 else 1 end)
  from (select public.preparer_exercice(q.type, q.exercice) p from public.questions q, generate_series(1, 100) where q.quiz_id = :'qz' and q.ordre = 3) x, generate_series(0, 3) i),
  'classer : chaque carte mélangée garde sa case');

-- ===== Session (mode compétition) =====
call test.devenir(:'uF');
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.quiz where id = :'qz'), false);
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uB'); select public.rejoindre_session(current_setting('test.code'), 'Bob');
call test.devenir(:'uC'); select public.rejoindre_session(current_setting('test.code'), 'Chloé');

-- ----- Q1 : trous -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select test.verifier(public.etat_session(test.s())->'question'->'exercice' ? 'etiquettes'
                     and public.etat_session(test.s())::text not like '%"solution"%', 'etat_session : le contenu arrive, sans la solution');
select test.verifier((select count(*) = 0 from public.questions_session), 'un participant ne peut pas lire questions_session (donc pas la solution)');
select test.verifier((select count(*) = 0 from public.questions where quiz_id = :'qz'), 'ni la question d''origine');
reset role;
select set_config('test.sol', (select solution::text from public.questions_session where id = test.qid(test.s(), 1)), false);
call test.devenir(:'uA');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2,3]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '3'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2,3,7]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2,3,-1]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2,3,"4"]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,1,2,3,99999999999]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0,0,2,3,4]'), 'une seule fois');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[null,null,null,null,null]'), 'au moins un');
-- Alice : tout juste ; Bob : 4 trous sur 5 (le dernier laissé vide) ; Chloé ne répond pas
select public.repondre(test.qid(test.s(), 1), current_setting('test.sol')::jsonb);
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), current_setting('test.sol')), 'déjà répondu');
select test.verifier((select score is null and est_correcte is null from public.reponses where question_id = test.qid(test.s(), 1)), 'avant la fermeture : aucune note visible');
call test.devenir(:'uB');
select public.repondre(test.qid(test.s(), 1), jsonb_set(current_setting('test.sol')::jsonb, '{4}', 'null'));
reset role;
update public.reponses set temps_ms = 0 where question_id = test.qid(test.s(), 1);
call test.devenir(:'uF'); select public.fermer_question(test.s());
select set_config('test.r', public.resultats_question(test.qid(test.s(), 1))::text, false);
select test.verifier(current_setting('test.r')::jsonb->'solution' = current_setting('test.sol')::jsonb
                     and current_setting('test.r')::jsonb->'reussite' = '[100,100,100,100,50]'::jsonb
                     and (current_setting('test.r')::jsonb->>'taux_reussite')::int = 90
                     and (current_setting('test.r')::jsonb->>'nb_parfaits')::int = 1,
  'résultats : réussite trou par trou, 90 % en moyenne, 1 sans-faute');
select test.verifier(public.etat_session(test.s())->>'celebration' is not null, 'célébration automatique à partir de 80 % de réussite');
reset role;
select test.verifier((select array_agg(points order by points) = '{800,1000}' from public.reponses where question_id = test.qid(test.s(), 1)),
  'mode compétition : 4 trous sur 5 donnent 4/5 des points');
-- jauge : Alice 1 + 1, Bob 1 + 0,8 → 3,8 arrondi à 4
select test.verifier((public.jauge_session(test.s())->>'points')::int = 4 and (public.jauge_session(test.s())->>'maximum')::int = 24,
  'jauge : la part juste compte (3,8 arrondi à 4 sur 24)');
call test.devenir(:'uB');
select set_config('test.r', public.resultats_question(test.qid(test.s(), 1))::text, false);
select test.verifier(current_setting('test.r')::jsonb->'mon_detail' = '[true,true,true,true,false]'::jsonb
                     and current_setting('test.r')::jsonb->'presque' = 'true'::jsonb
                     and current_setting('test.r')::jsonb->>'ma_contribution' = '1.8'
                     and current_setting('test.r')::jsonb->'est_correcte' = 'false'::jsonb,
  'participant : son détail, presque, +1,8 pour la salle');
call test.devenir(:'uC');
select test.verifier(public.resultats_question(test.qid(test.s(), 1))->'mon_detail' = 'null'::jsonb
                     and public.resultats_question(test.qid(test.s(), 1))->'presque' = 'false'::jsonb, 'sans réponse : pas de détail');

-- ----- Q2 : relier -----
reset role;
select set_config('test.sol', (select solution::text from public.questions_session where id = test.qid(test.s(), 2)), false);
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[1,1,0]'), 'une seule fois');
select public.repondre(test.qid(test.s(), 2), current_setting('test.sol')::jsonb);
call test.devenir(:'uB'); -- une rotation : rien de juste
select public.repondre(test.qid(test.s(), 2), (select jsonb_agg((v::int + 1) % 3 order by o) from jsonb_array_elements_text(current_setting('test.sol')::jsonb) with ordinality t(v, o)));
call test.devenir(:'uF'); select public.fermer_question(test.s());
reset role;
select test.verifier((select array_agg(score order by score) = '{0,1}' and min(points) = 0 from public.reponses where question_id = test.qid(test.s(), 2)),
  'relier : 0 ou 1, et 0 point sans élément juste');

-- ----- Q3 : classer (plusieurs cartes dans la même case) ; la session est clôturée question ouverte -----
select set_config('test.sol', (select solution::text from public.questions_session where id = test.qid(test.s(), 3)), false);
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 3), '[0,0,0,0]');
call test.devenir(:'uB');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 3), '[0,0,0,2]'), 'Réponse invalide');
select public.repondre(test.qid(test.s(), 3), current_setting('test.sol')::jsonb);
call test.devenir(:'uF'); select public.fermer_question(test.s());
reset role;
select test.verifier((select array_agg(score order by score) = '{0.5,1}' from public.reponses where question_id = test.qid(test.s(), 3)), 'classer : 2 cartes sur 4 = la moitié');

-- ----- Q4 : le même mot dans deux trous, étiquettes interverties : tout est juste -----
select set_config('test.sol', (select solution::text from public.questions_session where id = test.qid(test.s(), 4)), false);
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select public.repondre(test.qid(test.s(), 4), jsonb_build_array(current_setting('test.sol')::jsonb->1, current_setting('test.sol')::jsonb->0, current_setting('test.sol')::jsonb->2));
reset role;
select public.cloturer_session(test.s());
select test.verifier((select score = 1 and est_correcte and points > 0 from public.reponses where question_id = test.qid(test.s(), 4)),
  'même mot deux fois : l''ordre des étiquettes ne compte pas ; la clôture corrige aussi');

-- ===== Bilan, parcours, export =====
call test.devenir(:'uB');
select set_config('test.r', public.etat_session(test.s())::text, false);
select test.verifier((current_setting('test.r')::jsonb->'mon_score'->>'qcm_poses')::int = 4
                     and (current_setting('test.r')::jsonb->'mon_score'->>'qcm_justes')::int = 1
                     and (current_setting('test.r')::jsonb->'mon_score'->>'qcm_presque')::int = 1
                     and current_setting('test.r')::jsonb->'mon_score'->>'contribution' = '4.8',
  'parcours de Bob : 1 juste, 1 presque, +4,8 pour la salle');
select test.verifier((current_setting('test.r')::jsonb->'bilan'->>'taux_reussite_qcm')::int = 76, 'bilan : réussite moyenne avec les parts justes');
call test.devenir(:'uF');
select test.verifier((select reponse like '%Un prix public = %' and score = 1 from public.export_session(test.s()) where question_ordre = 3 and pseudo = 'Bob'), 'export : réponse en toutes lettres et part juste');
select test.verifier((select reponse = 'prompt ; contexte ; rôle ; format ; …' and score = 0.8 from public.export_session(test.s()) where question_ordre = 1 and pseudo = 'Bob'), 'export : un trou laissé vide se voit');
reset role;
drop function test.exercice_refuse(text, text);
\echo ' Exercices : tests passés.'
