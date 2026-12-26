-- « Mes sessions » : archiver (tout formateur), effacer (administrateurs). Migration 20261231090000. Aides : 60, 80, 98.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

\set uF '00000000-0000-0000-0000-00000000000f'
\set uA '00000000-0000-0000-0000-00000000000a'
\set uAutre '00000000-0000-0000-0000-00000000a8ee'
\set qz '98f00000-0000-0000-0000-000000000001'

create function test.archivee() returns boolean language sql stable security definer as $$
  select archivee_le is not null from public.sessions where id = test.s() $$;
grant execute on function test.archivee() to authenticated;
insert into public.formateurs (id, email) values (:'uAutre', 'autre-98f@exemple.be') on conflict (id) do nothing;
select set_config('test.admin', (select est_admin::text from public.formateurs where id = :'uF'), false);
update public.formateurs set est_admin = false where id = :'uF';

call test.devenir(:'uF');
insert into public.quiz (id, formateur_id, titre) values (:'qz', auth.uid(), 'À archiver');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes) values (:'qz', 1, 'qcm', 'Q1', '{A,B}', 0, 30);
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select set_config('test.code', (select code from public.sessions where id = test.s()), false);
call test.devenir(:'uA');
select public.rejoindre_session(current_setting('test.code'), 'Alice');
call test.devenir(:'uF');
select from public.aller_question(test.s(), 'attente:', 1);
call test.devenir(:'uA');
select from public.repondre((select test.qid(test.s(), 1)), '0'::jsonb);

-- ===== Session en cours : ni archivée, ni effacée =====
call test.devenir(:'uF');
select test.doit_echouer_code(format('select public.ranger_session(%L, true)', test.s()), '55000');
select from public.terminer_session(test.s());

-- ===== Archiver, restaurer =====
call test.devenir(:'uA');
select test.doit_echouer_code(format('select public.ranger_session(%L, true)', test.s()), '42501');
call test.devenir(:'uAutre');
select test.doit_echouer_code(format('select public.ranger_session(%L, true)', test.s()), '42501');
call test.devenir(:'uF');
select from public.ranger_session(test.s(), true);
select test.verifier(test.archivee(), 'session archivée par son formateur');
select test.verifier(exists (select 1 from public.export_session(test.s())) and public.etat_session(test.s()) is not null, 'archivée : résultats et export toujours là');
select from public.ranger_session(test.s(), false);
select test.verifier(not test.archivee(), 'session restaurée');
select test.doit_echouer_code(format('update public.sessions set archivee_le = now() where id = %L', test.s()), '42501');

-- ===== Effacer : administrateurs seulement, leurs propres sessions, jamais une application connectée =====
select test.doit_echouer_code(format('select public.effacer_session(%L)', test.s()), '42501');
call test.devenir(:'uA');
select test.doit_echouer_code(format('select public.effacer_session(%L)', test.s()), '42501');
reset role;
update public.formateurs set est_admin = true where id in (:'uF', :'uAutre');
call test.devenir(:'uAutre');
select test.doit_echouer_code(format('select public.effacer_session(%L)', test.s()), '42501');
call test.devenir(:'uF');
select set_config('request.jwt.claims', json_build_object('sub', :'uF', 'client_id', 'appli')::text, false);
select test.doit_echouer_code(format('select public.effacer_session(%L)', test.s()), '42501');
select set_config('request.jwt.claims', '', false);
select from public.effacer_session(test.s());
reset role;
select test.verifier(not exists (select 1 from public.sessions where id = test.s())
  and not exists (select 1 from public.participants where session_id = test.s())
  and not exists (select 1 from public.reponses where session_id = test.s())
  and not exists (select 1 from public.questions_session where session_id = test.s()), 'effacée : participants et réponses aussi');
select test.verifier(exists (select 1 from public.quiz where id = :'qz'), 'la présentation reste');
select test.verifier((select nb_participants = 1 and nb_reponses = 1 from public.journal_usage where session_id = test.s()), 'les statistiques restent');
call test.devenir(:'uF');
select test.doit_echouer_code(format('select public.effacer_session(%L)', test.s()), '42501');
select set_config('test.s', public.lancer_session(:'qz')->>'session_id', false);
select test.doit_echouer_code(format('select public.effacer_session(%L)', test.s()), '55000');
reset role;

delete from public.quiz where id = :'qz';
update public.formateurs set est_admin = false where id = :'uAutre';
update public.formateurs set est_admin = current_setting('test.admin')::boolean where id = :'uF';
