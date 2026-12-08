-- Sondages (types `sondage` et `sondage_multiple`) : des propositions, aucune bonne réponse.
-- S'appuie sur les aides de 80_precedente_competition.sql (test.devenir, test.s, test.qid).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uB '00000000-0000-0000-0000-00000000000b'
\set uC '00000000-0000-0000-0000-00000000000c'
\set qz '97000000-0000-0000-0000-000000000001'

-- ===== Édition : contraintes de cohérence =====
call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre, mode_competition) values (:'qz', auth.uid(), 'Quiz sondages', true);
insert into public.questions (quiz_id, ordre, type, enonce, choix, duree_secondes) values
  (:'qz', 1, 'sondage',          'Tu utilises déjà une IA ?', '{Oui,Non,"Pas encore"}', 30),
  (:'qz', 2, 'sondage_multiple', 'Pour quoi faire ?',         '{Écrire,Résumer,Traduire,Chercher}', 30);
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes) values
  (:'qz', 3, 'qcm', 'Q3', '{A,B}', 0, 30);
select test.verifier((select count(*) = 3 from public.questions where quiz_id = :'qz'), 'un sondage et un sondage multiple s''enregistrent sans bonne réponse');

select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse) values (%L, 9, 'sondage', 'X', '{A,B}', 0)$$, :'qz'), 'qcm_coherent');
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce, choix, bonnes_reponses) values (%L, 9, 'sondage_multiple', 'X', '{A,B,C}', '{0,1}')$$, :'qz'), 'qcm_coherent');
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce, choix) values (%L, 9, 'sondage', 'X', '{A}')$$, :'qz'), 'qcm_coherent');
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce) values (%L, 9, 'sondage_multiple', 'X')$$, :'qz'), 'qcm_coherent');
-- Propositions en photos : acceptées pour un sondage (une par proposition)
update public.questions set images_choix = array[auth.uid() || '/' || gen_random_uuid() || '.jpg', auth.uid() || '/' || gen_random_uuid() || '.jpg', auth.uid() || '/' || gen_random_uuid() || '.jpg']
 where quiz_id = :'qz' and ordre = 1;
select test.verifier((select images_choix is not null from public.questions where quiz_id = :'qz' and ordre = 1), 'un sondage accepte des propositions en photos');
update public.questions set images_choix = null where quiz_id = :'qz' and ordre = 1;

-- ===== Session (mode compétition) =====
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.quiz where id = :'qz'), false);
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uB'); select public.rejoindre_session(current_setting('test.code'), 'Bob');
call test.devenir(:'uC'); select public.rejoindre_session(current_setting('test.code'), 'Chloé');

-- ----- Q1 : sondage à choix unique -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select test.verifier(public.etat_session(test.s())->'question'->>'type' = 'sondage'
                     and public.etat_session(test.s())->'question'->'choix' = '["Oui","Non","Pas encore"]'::jsonb,
                     'etat_session : le sondage arrive avec ses propositions');
select public.repondre(test.qid(test.s(), 1), '0');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '1'), 'déjà répondu');
call test.devenir(:'uB');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '3'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[0]'), 'Réponse invalide');
select public.repondre(test.qid(test.s(), 1), '0');
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 1), '2');
call test.devenir(:'uF'); select public.fermer_question(test.s());

reset role;
select test.verifier((select bool_and(est_correcte is null) from public.reponses where question_id = test.qid(test.s(), 1)),
  'sondage : aucune réponse n''est juste ni fausse (est_correcte NULL)');
select test.verifier((select bool_and(points = 100) from public.reponses where question_id = test.qid(test.s(), 1)),
  'mode compétition : 100 points de participation par réponse au sondage');
call test.devenir(:'uF');
select set_config('test.r', public.resultats_question(test.qid(test.s(), 1))::text, false);
select test.verifier(current_setting('test.r')::jsonb->'repartition' = '[2,0,1]'::jsonb, 'sondage : répartition [2,0,1]');
select test.verifier(not (current_setting('test.r')::jsonb ? 'bonne_reponse') and not (current_setting('test.r')::jsonb ? 'taux_reussite'),
  'sondage : ni bonne réponse ni taux de réussite dans les résultats');
select test.verifier(public.etat_session(test.s())->'celebration' = 'null'::jsonb, 'sondage : pas de célébration automatique');
call test.devenir(:'uC');
select set_config('test.r', public.resultats_question(test.qid(test.s(), 1))::text, false);
select test.verifier(current_setting('test.r')::jsonb->'ma_reponse' = '2'::jsonb
                     and (current_setting('test.r')::jsonb->>'ma_contribution')::int = 1
                     and current_setting('test.r')::jsonb->'est_correcte' = 'null'::jsonb,
  'participant : sa réponse, +1 pour la salle, ni juste ni faux');

-- ----- Q2 : sondage à choix multiples -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select test.verifier(public.etat_session(test.s())->'question'->'nb_bonnes' = 'null'::jsonb, 'sondage multiple : aucun nombre de réponses imposé');
select public.repondre(test.qid(test.s(), 2), '[2,0]');
call test.devenir(:'uB');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[]'), 'au moins une');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[1,1]'), 'une seule fois');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '[4]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '1'), 'Réponse invalide');
select public.repondre(test.qid(test.s(), 2), '[1]');
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 2), '[3,2,1,0]');
call test.devenir(:'uF'); select public.fermer_question(test.s());
reset role;
select test.verifier((select valeur = '[0,2]'::jsonb from public.reponses r join public.participants p on p.id = r.participant_id
                      where r.question_id = test.qid(test.s(), 2) and p.pseudo = 'Alice'), 'sondage multiple : réponse stockée triée');
select test.verifier((select bool_and(est_correcte is null) from public.reponses where question_id = test.qid(test.s(), 2)),
  'sondage multiple : est_correcte NULL');
call test.devenir(:'uF');
select test.verifier(public.resultats_question(test.qid(test.s(), 2))->'repartition' = '[2,2,2,1]'::jsonb, 'sondage multiple : répartition [2,2,2,1]');
select test.verifier((public.etat_session(test.s())->'jauge'->>'points')::int = 6, 'jauge : 1 point par personne et par sondage (6)');

-- ----- Export, bilan -----
select test.verifier((select string_agg(reponse, '|' order by question_ordre, pseudo) from public.export_session(test.s()))
                     = 'Oui|Oui|Pas encore|Écrire ; Traduire|Résumer|Écrire ; Résumer ; Traduire ; Chercher',
  'export : le texte des propositions choisies');
select public.ouvrir_question(test.s());
call test.devenir(:'uA'); select public.repondre(test.qid(test.s(), 3), '0');
call test.devenir(:'uF'); select public.fermer_question(test.s());
select public.passer_au_bilan(test.s());
select test.verifier((public.etat_session(test.s())->'bilan'->>'taux_reussite_qcm')::int = 100,
  'bilan : le taux de réussite ne compte que les QCM, pas les sondages');
reset role;
