-- Chasse à l'erreur (type `erreur`) et QCM à deux votes (option `deux_tours`).
-- S'appuie sur les aides de 80_precedente_competition.sql et de 98_regie.sql (test.depassee).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uB '00000000-0000-0000-0000-00000000000b'
\set uC '00000000-0000-0000-0000-00000000000c'
\set qz '97c00000-0000-0000-0000-000000000001'

-- ===== Édition =====
call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre, mode_competition) values (:'qz', auth.uid(), 'Quiz erreurs et votes', true);
insert into public.questions (quiz_id, ordre, type, enonce, exercice, duree_secondes) values
  (:'qz', 1, 'erreur', 'Trouve les erreurs.', '{"source":" Réunion du 3 mars, 12 présents. ","passages":[{"texte":"La réunion a eu lieu le 3 mars.","erreur":false,"correction":""},{"texte":"Il y avait 20 présents.","erreur":true,"correction":"12 présents"},{"texte":"Le budget est voté.","erreur":true,"correction":"Rien sur le budget dans les notes"},{"texte":"Merci à tous.","erreur":false}]}', 90);
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes, deux_tours) values
  (:'qz', 2, 'qcm', 'Vote 1', '{A,B,C}', 1, 30, true),
  (:'qz', 3, 'qcm', 'Vote 2', '{A,B}', 0, 30, true),
  (:'qz', 4, 'qcm', 'Vote 3', '{A,B}', 0, 30, true),
  (:'qz', 5, 'qcm', 'Simple', '{A,B}', 0, 30, false);
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce, choix, deux_tours) values (%L, 9, 'sondage', 'X', '{A,B}', true)$$, :'qz'), 'deux_tours_coherent');
select test.doit_echouer(format($$insert into public.questions (quiz_id, ordre, type, enonce) values (%L, 9, 'erreur', 'X')$$, :'qz'), 'exercice_coherent');

reset role;
create or replace function test.erreur_refusee(p_exercice text) returns text language plpgsql as $$
begin
  if public.exercice_valide('erreur', p_exercice::jsonb) is distinct from false then
    raise exception 'ÉCHEC : chasse à l''erreur acceptée à tort : %', p_exercice;
  end if;
  return 'ok refusée';
end $$;
select test.erreur_refusee('{"source":"","passages":[{"texte":"a","erreur":true,"correction":"x"},{"texte":"b","erreur":false}]}');               -- 2 passages
select test.erreur_refusee('{"source":"","passages":[{"texte":"a","erreur":false},{"texte":"b","erreur":false},{"texte":"c","erreur":false}]}');  -- aucune erreur
select test.erreur_refusee('{"source":"","passages":[{"texte":"a","erreur":true,"correction":"x"},{"texte":"b","erreur":true,"correction":"x"},{"texte":"c","erreur":true,"correction":"x"}]}'); -- tout est faux
select test.erreur_refusee('{"source":"","passages":[{"texte":"a","erreur":true,"correction":" "},{"texte":"b","erreur":false},{"texte":"c","erreur":false}]}'); -- correction vide
select test.erreur_refusee('{"source":"","passages":[{"texte":"a","erreur":true},{"texte":"b","erreur":false},{"texte":"c","erreur":false}]}');
select test.erreur_refusee('{"source":"","passages":[{"texte":"a","erreur":"oui","correction":"x"},{"texte":"b","erreur":false},{"texte":"c","erreur":false}]}');
select test.erreur_refusee('{"source":"","passages":[{"texte":"a","erreur":true,"correction":"x"},{"texte":"A ","erreur":false},{"texte":"c","erreur":false}]}'); -- doublon
select test.erreur_refusee('{"passages":[{"texte":"a","erreur":true,"correction":"x"},{"texte":"b","erreur":false},{"texte":"c","erreur":false}]}');
select test.erreur_refusee('{"source":"","passages":"abc"}');

-- ===== Session (mode compétition) =====
call test.devenir(:'uF');
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.quiz where id = :'qz'), false);
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uB'); select public.rejoindre_session(current_setting('test.code'), 'Bob');
call test.devenir(:'uC'); select public.rejoindre_session(current_setting('test.code'), 'Chloé');

-- ----- Q1 : chasse à l'erreur -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uA');
select set_config('test.r', public.etat_session(test.s())::text, false);
select test.verifier(current_setting('test.r')::jsonb->'question'->'exercice' = '{"source":"Réunion du 3 mars, 12 présents.","passages":["La réunion a eu lieu le 3 mars.","Il y avait 20 présents.","Le budget est voté.","Merci à tous."],"nb":2}'::jsonb,
  'le texte arrive dans l''ordre, avec le nombre d''erreurs');
select test.verifier(current_setting('test.r') not like '%12 présents"%' and current_setting('test.r') not like '%Rien sur le budget%' and current_setting('test.r') not like '%solution%',
  'ni la solution ni les corrections ne sortent avant la fermeture');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[1]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[1,2,3]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[1,4]'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 1), '[1,1]'), 'une seule fois');
select public.repondre(test.qid(test.s(), 1), '[2,1]');           -- les deux, dans le désordre
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 1), '[1,3]');   -- une trouvée, une fausse alerte
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 1), '[2,null]'); -- une trouvée, une laissée
call test.devenir(:'uF'); select public.fermer_question(test.s());
select set_config('test.r', public.resultats_question(test.qid(test.s(), 1))::text, false);
select test.verifier(current_setting('test.r')::jsonb->'solution' = '[1,2]'::jsonb
                     and current_setting('test.r')::jsonb->'corrections' = '["12 présents","Rien sur le budget dans les notes"]'::jsonb
                     and current_setting('test.r')::jsonb->'reussite' = '[67,67]'::jsonb
                     and current_setting('test.r')::jsonb->'marques' = '[0,67,67,33]'::jsonb
                     and (current_setting('test.r')::jsonb->>'taux_reussite')::int = 67
                     and (current_setting('test.r')::jsonb->>'nb_parfaits')::int = 1,
  'résultats : erreurs, corrections, part de la salle sur chaque passage');
call test.devenir(:'uB');
select test.verifier(public.resultats_question(test.qid(test.s(), 1))->'mon_detail' = '[true,false]'::jsonb
                     and public.resultats_question(test.qid(test.s(), 1))->'presque' = 'true'::jsonb, 'Bob : une erreur trouvée sur deux');

-- ----- Q2 : voter, discuter, revoter -----
call test.devenir(:'uF'); select public.piloter_session(test.s(), 'ouvrir_question', 'resultats:' || test.qid(test.s(), 1));
reset role;
create or replace function test.phase() returns text language sql stable security definer as $$
  select s.etat || '/' || coalesce(q.phase, '-') || case when s.fin_reponses_le is null then '/sans horloge' else '' end
  from public.sessions s join public.questions_session q on q.id = s.question_courante_id where s.id = test.s() $$;
grant execute on function test.phase() to authenticated;
select test.verifier(test.phase() = 'question/vote1', 'premier vote ouvert');
call test.devenir(:'uF');
select test.doit_echouer(format('select public.piloter_session(%L, %L, null)', test.s(), 'relancer_vote'), 'seulement après le premier');
call test.devenir(:'uA');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '{"choix":3,"certitude":1}'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '{"choix":1,"certitude":4}'), 'Réponse invalide');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '{"certitude":1}'), 'Réponse invalide');
select public.repondre(test.qid(test.s(), 2), '{"choix":0,"certitude":3}');  -- faux, certaine
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '1'), 'déjà répondu');
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 2), '1');  -- juste, sans certitude (ancien format)
call test.devenir(:'uF');
select set_config('test.e', 'question:' || test.qid(test.s(), 2), false);
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'fermer_question', current_setting('test.e')));
select test.verifier(test.phase() = 'question/vote1', 'une étape sans phase (écran pas à jour) est refusée');
select public.piloter_session(test.s(), 'fermer_question', current_setting('test.e') || ':vote1');
select test.verifier(test.phase() = 'question/discussion/sans horloge', 'le premier vote clos ouvre la discussion, sans compte à rebours');
select test.depassee(format('select public.piloter_session(%L, %L, %L)', test.s(), 'fermer_question', current_setting('test.e') || ':vote1'));
select test.verifier(test.phase() = 'question/discussion/sans horloge', 'double clic : la discussion n''est pas sautée');
select test.verifier(public.etat_session(test.s())->'premier_vote' = '{"bonne_reponse":1,"repartition":[1,1,0],"taux":50,"nb_certains":1}'::jsonb,
  'régie : répartition du premier vote pour décider de la suite');
select test.doit_echouer(format('select public.resultats_question(%L)', test.qid(test.s(), 2)), 'à la fin de la question');
call test.devenir(:'uA');
select test.verifier(not (public.etat_session(test.s()) ? 'premier_vote') and not (public.etat_session(test.s(), 'auto') ? 'premier_vote')
                     and public.etat_session(test.s())->>'a_repondu' = 'true' and public.etat_session(test.s())->'mon_premier_vote' = '0', 'participant : aucune information sur le premier vote de la salle');
select test.verifier((select est_correcte is null from public.reponses where question_id = test.qid(test.s(), 2)), 'aucune correction avant la fin du deuxième vote');
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '1'), 'après la discussion');
select test.doit_echouer_code(format('select public.relancer_vote(%L)', test.s()), '42501');
call test.devenir(:'uF');
select public.piloter_session(test.s(), 'relancer_vote', current_setting('test.e') || ':discussion');
select test.verifier(test.phase() = 'question/vote2' and (public.etat_session(test.s())->'question'->>'nb_reponses')::int = 0, 'deuxième vote ouvert, compteur remis à zéro');
call test.devenir(:'uA');
select test.verifier(public.etat_session(test.s())->>'a_repondu' = 'false' and public.etat_session(test.s())->'mon_premier_vote' = '0', 'Alice peut revoter et revoit son premier choix');
select public.repondre(test.qid(test.s(), 2), '{"choix":1,"certitude":3}');  -- change d'avis, à raison
select test.doit_echouer(format('select public.repondre(%L, %L)', test.qid(test.s(), 2), '0'), 'déjà répondu');
call test.devenir(:'uC'); select public.repondre(test.qid(test.s(), 2), '{"choix":2,"certitude":null}'); -- arrive au deuxième vote
-- Bob ne revote pas : son premier vote reste sa réponse
call test.devenir(:'uF');
select test.verifier((public.etat_session(test.s())->'question'->>'nb_reponses')::int = 2, 'compteur du deuxième vote');
select public.piloter_session(test.s(), 'fermer_question', current_setting('test.e') || ':vote2');
select set_config('test.r', public.resultats_question(test.qid(test.s(), 2))::text, false);
select test.verifier(current_setting('test.r')::jsonb->'repartition' = '[0,2,1]'::jsonb
                     and (current_setting('test.r')::jsonb->>'taux_reussite')::int = 67
                     and current_setting('test.r')::jsonb->'revote' = '{"repartition_avant":[1,1,0],"nb_avant":2,"taux_avant":50,"nb_passes_juste":1,"nb_certains_avant":1,"nb_certains_apres":1}'::jsonb,
  'résultats : avant, après, et combien ont changé pour la bonne réponse');
call test.devenir(:'uA');
select test.verifier(public.resultats_question(test.qid(test.s(), 2))->'mon_premier_vote' = '0'
                     and public.resultats_question(test.qid(test.s(), 2))->'est_correcte' = 'true'::jsonb, 'Alice : son premier vote et sa réponse finale');
reset role;
select test.verifier((select count(*) = 3 from public.reponses where question_id = test.qid(test.s(), 2)), 'une seule réponse par personne');
select test.verifier((select (public.jauge_session(test.s())->>'points')::int = 10), 'jauge : (1,5+1,5+2) + (2+2+1) = 10');

-- ----- Q3 : retour en arrière pendant le deuxième vote, puis résultats sans revoter -----
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 3), '{"choix":0,"certitude":2}');
call test.devenir(:'uF');
select public.fermer_question(test.s());
select public.relancer_vote(test.s());
select public.revenir_question_precedente(test.s());
select public.ouvrir_question(test.s());
select test.verifier(test.phase() = 'question/vote1' and (public.etat_session(test.s())->'question'->>'nb_reponses')::int = 0, 'question annulée puis reposée : elle repart du premier vote');
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 3), '{"choix":0,"certitude":2}');
call test.devenir(:'uF');
select public.fermer_question(test.s());
select public.fermer_question(test.s());
select test.verifier(test.phase() = 'resultats/discussion' and not (public.resultats_question(test.qid(test.s(), 3)) ? 'revote')
                     and (public.resultats_question(test.qid(test.s(), 3))->>'taux_reussite')::int = 100, 'résultats sans revoter : un QCM ordinaire');

-- ----- Q4 : question suivante ouverte pendant le premier vote : la question se ferme pour de bon -----
select public.ouvrir_question(test.s());
call test.devenir(:'uB'); select public.repondre(test.qid(test.s(), 4), '0');
call test.devenir(:'uF'); select public.ouvrir_question(test.s());
reset role;
select test.verifier(test.phase() = 'question/-' and (select fermee_le is not null from public.questions_session where id = test.qid(test.s(), 4))
                     and (select est_correcte from public.reponses where question_id = test.qid(test.s(), 4)), 'question suivante : corrigée et fermée, pas bloquée en discussion');
call test.devenir(:'uF'); select public.passer_au_bilan(test.s());
select test.verifier((select premier_vote = 'A' and certitude = 'Aucun doute' and reponse = 'B' from public.export_session(test.s()) where question_ordre = 2 and pseudo = 'Alice'), 'export : premier vote et certitude');
select test.verifier((select reponse = 'Le budget est voté. ; …' from public.export_session(test.s()) where question_ordre = 1 and pseudo = 'Chloé'), 'export : passages marqués en toutes lettres');
reset role;
drop function test.erreur_refusee(text), test.phase();
\echo ' Chasse à l''erreur et deux votes : tests passés.'
