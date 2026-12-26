-- Slides et questions dans un seul déroulé (migration 20261229090000). Aides : 60, 80, 98.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uAutre '00000000-0000-0000-0000-00000000a8ee'
\set qz '98d00000-0000-0000-0000-000000000001'
\set seul '98d00000-0000-0000-0000-000000000002'
\set q1 '98d00000-0000-0000-0000-0000000000a1'
\set q2 '98d00000-0000-0000-0000-0000000000a2'

create function test.ligne() returns public.supports_session language sql stable security definer as $$
  select x from public.supports_session x where x.session_id = test.s() $$;
create function test.sur() returns boolean language sql stable security definer as $$
  select sur_diapos from public.sessions where id = test.s() $$;
grant execute on function test.ligne(), test.sur() to authenticated;

call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre) values (:'qz', auth.uid(), 'Avec slides'), (:'seul', auth.uid(), 'Slides seules');
insert into public.questions (id, quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes) values
  (:'q1', :'qz', 1, 'qcm', 'Q1', '{A,B}', 0, 30), (:'q2', :'qz', 2, 'qcm', 'Q2', '{A,B}', 1, 30);
-- d4 pointe vers une question disparue : elle suit la slide précédente ; d3 est masquée.
insert into public.supports (quiz_id, nom, fichier, diapos) values
  (:'qz', 'Essai', :'uF' || '/a.html', jsonb_build_array(
    jsonb_build_object('cle', 'd1', 'titre', 'Un',     'notes', 'secret', 'pas', 0, 'apres', null),
    jsonb_build_object('cle', 'd2', 'titre', 'Deux',   'notes', '', 'pas', 2, 'apres', :'q1'),
    jsonb_build_object('cle', 'd3', 'titre', 'Trois',  'notes', '', 'pas', 0, 'apres', :'q1', 'masquee', true),
    jsonb_build_object('cle', 'd4', 'titre', 'Quatre', 'notes', '', 'pas', 0, 'apres', 'disparue'),
    jsonb_build_object('cle', 'd5', 'titre', 'Cinq',   'notes', '', 'pas', 0, 'apres', :'q2'))),
  (:'seul', 'Seul', :'uF' || '/b.html', '[{"cle":"d1","titre":"Un","notes":"","pas":0,"apres":null}]');
select test.doit_echouer_code(format('update public.supports set fichier = %L where quiz_id = %L', 'ailleurs/x.html', :'qz'), '42501');

-- ===== Lancement : copie figée =====
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.sessions where id = test.s()), false);
select test.verifier((select string_agg((d->>'cle') || (d->>'apres'), ' ') from jsonb_array_elements((test.ligne()).diapos) d) = 'd10 d21 d41 d52',
  'copie : masquée retirée, places en numéros, question disparue gérée');
select test.verifier(public.lancer_session(:'seul') ? 'session_id', 'un quiz sans question se lance avec des slides');

-- ===== Confidentialité =====
call test.devenir(:'uA'); select public.rejoindre_session(current_setting('test.code'), 'Alice');
select test.verifier((select count(*) from public.supports) = 0 and (select count(*) from public.supports_session) = 0, 'participant : aucun support, aucune note');
select test.verifier(position('secret' in public.etat_session(test.s())::text) = 0, 'les notes ne partent pas vers les téléphones');
select test.doit_echouer_code(format('select public.montrer_diapo(%L, %L, %L)', test.s(), 'attente:', 'd1'), '42501');
call test.devenir(:'uAutre');
select test.verifier((select count(*) from public.supports) = 0 and (select count(*) from public.supports_session) = 0, 'autre formateur : ne voit rien');
select test.doit_echouer_code(format('select public.aller_question(%L, %L, 1)', test.s(), 'attente:'), '42501');

-- ===== Montrer une slide =====
call test.devenir(:'uF');
select from public.montrer_diapo(test.s(), 'attente:', 'd1', 0, null, 7);
select test.verifier(test.sur() and (test.ligne()).cle = 'd1' and (test.ligne()).numero = 7 and (test.ligne()).etape = 'attente:', 'slide d1 montrée');
select test.doit_echouer_code(format('select public.montrer_diapo(%L, %L, %L)', test.s(), 'attente:', 'd3'), 'P0002');
select from public.montrer_diapo(test.s(), 'attente:', 'prets', 0, 1);
select test.verifier((test.ligne()).avant = 1 and test.sur(), 'écran « Prêts ? » avant la question 1');
call test.devenir(:'uA');
select test.verifier((public.etat_session(test.s(), 'participant')->>'sur_diapos')::boolean, 'téléphone : « Regarde l''écran »');

-- ===== Question 1 : elle s'ouvre, on quitte les slides ; pas de slide pendant une question =====
call test.devenir(:'uF');
select from public.aller_question(test.s(), 'attente:', 1);
select test.verifier(not test.sur() and test.ordre_courant(test.s()) = 1, 'question 1 ouverte');
select test.depassee(format('select public.aller_question(%L, %L, 1)', test.s(), 'attente:'));
select test.doit_echouer_code(format('select public.montrer_diapo(%L, %L, %L)', test.s(), test.etape(test.s()), 'd1'), '55000');
call test.devenir(:'uA'); select from public.repondre((select test.qid(test.s(), 1)), '0'::jsonb);
call test.devenir(:'uF');
select from public.piloter_session(test.s(), 'fermer_question', test.etape(test.s()));

-- ===== Revenir en arrière n'efface rien =====
select from public.montrer_diapo(test.s(), test.etape(test.s()), 'd2', 2);
select from public.montrer_diapo(test.s(), test.etape(test.s()), 'd1', 0);
select from public.aller_question(test.s(), test.etape(test.s()), 1);
reset role;
select test.verifier((select etat = 'resultats' and not sur_diapos from public.sessions where id = test.s())
  and (select count(*) = 1 from public.reponses where question_id = test.qid(test.s(), 1)), 'question déjà posée : ses résultats, réponse gardée, slides quittées');

-- ===== Sauter une question, puis y revenir =====
call test.devenir(:'uF');
select from public.aller_question(test.s(), test.etape(test.s()), 2);
select test.verifier(test.ordre_courant(test.s()) = 2, 'question 2 ouverte directement');
select from public.piloter_session(test.s(), 'fermer_question', test.etape(test.s()));
select from public.montrer_diapo(test.s(), test.etape(test.s()), 'd5');
select from public.piloter_session(test.s(), 'passer_au_bilan', test.etape(test.s()));
select test.verifier(not test.sur(), 'bilan : on quitte les slides');

-- ===== Le quiz effacé emporte son support =====
delete from public.quiz where id = :'seul';
reset role;
select test.verifier(not exists (select 1 from public.supports where quiz_id = :'seul'), 'quiz effacé : support effacé');
