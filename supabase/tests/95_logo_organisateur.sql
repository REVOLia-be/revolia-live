-- Logo de l'organisateur (docs/SPEC-LOGO-ORGANISATEUR.md).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

create or replace procedure test.devenir(u uuid) language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, false);
  reset role;
  set role authenticated;
end $$;
grant execute on procedure test.devenir(uuid) to authenticated;

\set uAdmin '00000000-0000-0000-0000-00000000000f'
\set uL     '00000000-0000-0000-0000-000000009501'
\set uAutre '00000000-0000-0000-0000-000000009502'
\set uP     '00000000-0000-0000-0000-000000009a51'
\set cC     '95000000-0000-0000-0000-0000000000c0'
\set qL     '95000000-0000-0000-0000-00000000f001'
\set qC     '95000000-0000-0000-0000-00000000f002'
\set qS     '95000000-0000-0000-0000-00000000f003'
\set clair  '00000000-0000-0000-0000-000000009501/95000000-0000-0000-0000-0000000000a1.svg'
\set fonce  '00000000-0000-0000-0000-000000009501/95000000-0000-0000-0000-0000000000a2.png'
\set prefixe 'https://igwnzxyraxxyaprdkkvu.supabase.co/storage/v1/object/public/organisateurs/'

reset role;
insert into auth.users (id, email, is_anonymous) values
  (:'uL', 'logo@exemple.be', false), (:'uAutre', 'autre@exemple.be', false), (:'uP', null, true)
on conflict do nothing;
insert into public.formateurs (id, email) values (:'uL', 'logo@exemple.be'), (:'uAutre', 'autre@exemple.be');

-- ===== Défauts =====
call test.devenir(:'uL');
insert into public.quiz (id, formateur_id, titre) values (:'qL', :'uL', 'Quiz logo');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse) values (:'qL', 1, 'qcm', 'Question ?', '{A,B}', 0);
select test.verifier((select logo_organisateur is null and logo_organisateur_fonce is null and taille_logo_organisateur = 100
                      from public.quiz where id = :'qL'), 'défaut : aucun logo, taille 100');

-- ===== Le propriétaire peut écrire les colonnes ; un autre formateur non =====
update public.quiz set logo_organisateur = :'clair', taille_logo_organisateur = 150 where id = :'qL';
select test.verifier((select logo_organisateur = :'clair' and taille_logo_organisateur = 150 from public.quiz where id = :'qL'),
  'le propriétaire écrit logo et taille');
update public.quiz set logo_organisateur_fonce = :'fonce' where id = :'qL';
select test.verifier((select logo_organisateur_fonce = :'fonce' from public.quiz where id = :'qL'), 'le propriétaire écrit le logo foncé');
call test.devenir(:'uAutre');
update public.quiz set logo_organisateur = null where id = :'qL';
select test.verifier((select count(*) from public.quiz where id = :'qL') = 0, 'un autre formateur ne voit ni ne modifie le quiz');
call test.devenir(:'uL');
select test.verifier((select logo_organisateur = :'clair' from public.quiz where id = :'qL'), 'le logo du quiz est resté intact');

-- ===== Chemins invalides refusés =====
select test.doit_echouer($$update public.quiz set logo_organisateur = 'https://exemple.be/logo.png' where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_logo_organisateur_format');
select test.doit_echouer($$update public.quiz set logo_organisateur = '../../etc/passwd' where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_logo_organisateur_format');
select test.doit_echouer($$update public.quiz set logo_organisateur = '00000000-0000-0000-0000-000000009501/95000000-0000-0000-0000-0000000000a1.jpg' where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_logo_organisateur_format');
select test.doit_echouer($$update public.quiz set logo_organisateur = '00000000-0000-0000-0000-000000009501/95000000-0000-0000-0000-0000000000a1.svg.exe' where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_logo_organisateur_format');
select test.doit_echouer($$update public.quiz set logo_organisateur = 'a/b.svg' where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_logo_organisateur_format');
select test.doit_echouer($$update public.quiz set logo_organisateur_fonce = 'javascript:alert(1)' where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_logo_organisateur_fonce_format');
select test.doit_echouer($$update public.quiz set logo_organisateur_fonce = '00000000-0000-0000-0000-000000009501/95000000-0000-0000-0000-0000000000a2.gif' where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_logo_organisateur_fonce_format');

-- ===== Fonce sans clair refusé =====
select test.doit_echouer($$insert into public.quiz (formateur_id, titre, logo_organisateur_fonce)
  values (auth.uid(), 'Sans clair', '00000000-0000-0000-0000-000000009501/95000000-0000-0000-0000-0000000000a2.png')$$, 'quiz_logo_organisateur_fonce_sans_clair');
select test.doit_echouer($$update public.quiz set logo_organisateur = null where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_logo_organisateur_fonce_sans_clair');
select test.verifier((select logo_organisateur = :'clair' and logo_organisateur_fonce = :'fonce' from public.quiz where id = :'qL'), 'aucun logo invalide n''a été enregistré');

-- ===== Taille hors bornes refusée =====
select test.doit_echouer($$update public.quiz set taille_logo_organisateur = 74 where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_taille_logo_organisateur_bornes');
select test.doit_echouer($$update public.quiz set taille_logo_organisateur = 251 where id = '95000000-0000-0000-0000-00000000f001'$$, 'quiz_taille_logo_organisateur_bornes');
select test.doit_echouer($$update public.quiz set taille_logo_organisateur = null where id = '95000000-0000-0000-0000-00000000f001'$$, 'taille_logo_organisateur');
update public.quiz set taille_logo_organisateur = 75 where id = :'qL';
update public.quiz set taille_logo_organisateur = 250 where id = :'qL';
update public.quiz set taille_logo_organisateur = 180 where id = :'qL';

-- ===== Avant lancement : charte_par_code (anon) construit depuis le quiz =====
select set_config('test.code', (select code from public.quiz where id = :'qL'), false);
reset role; set role anon;
select set_config('test.cpc', coalesce(public.charte_par_code(current_setting('test.code'))::text, 'NULL'), false);
reset role;
select test.verifier(current_setting('test.cpc') <> 'NULL' and not (current_setting('test.cpc')::jsonb ? 'nom'), 'charte_par_code avant lancement : pas de charte, organisateur présent');
select test.verifier(current_setting('test.cpc')::jsonb->'organisateur'->>'logo_clair' = :'prefixe' || :'clair'
                     and current_setting('test.cpc')::jsonb->'organisateur'->>'logo_fonce' = :'prefixe' || :'fonce'
                     and (current_setting('test.cpc')::jsonb->'organisateur'->>'taille')::int = 180,
  'charte_par_code avant lancement : URL complètes et taille construites depuis le quiz');

-- ===== Lancement : l'organisateur est figé =====
call test.devenir(:'uL');
select set_config('test.s', public.lancer_session(:'qL')->>'session_id', false);
reset role;
select test.verifier((select organisateur->>'logo_clair' = :'prefixe' || :'clair'
                             and organisateur->>'logo_fonce' = :'prefixe' || :'fonce'
                             and (organisateur->>'taille')::int = 180
                             and charte is null
                      from public.sessions where id = test.s()), 'lancer_session : organisateur figé (URL complètes, taille)');

-- Modification du quiz après lancement : la session ne change pas
call test.devenir(:'uL');
update public.quiz set logo_organisateur_fonce = null, taille_logo_organisateur = 90 where id = :'qL';
update public.quiz set logo_organisateur = '00000000-0000-0000-0000-000000009501/95000000-0000-0000-0000-0000000000b1.png' where id = :'qL';
reset role;
select test.verifier((select organisateur->>'logo_clair' = :'prefixe' || :'clair'
                             and organisateur->>'logo_fonce' = :'prefixe' || :'fonce'
                             and (organisateur->>'taille')::int = 180
                      from public.sessions where id = test.s()), 'modification du quiz après lancement : sessions.organisateur inchangé');

-- etat_session / infos_session / charte_par_code (session en cours)
call test.devenir(:'uP');
select set_config('test.infos', public.infos_session(current_setting('test.code'))::text, false);
select public.rejoindre_session(current_setting('test.code'), 'Paul');
select set_config('test.etat_p', public.etat_session(test.s())::text, false);
reset role; set role anon;
select set_config('test.cpc_en_cours', public.charte_par_code(current_setting('test.code'))::text, false);
reset role;
select test.verifier(current_setting('test.infos')::jsonb->'organisateur'->>'logo_clair' = :'prefixe' || :'clair'
                     and (current_setting('test.infos')::jsonb->'organisateur'->>'taille')::int = 180, 'infos_session renvoie organisateur (figé)');
select test.verifier(current_setting('test.infos')::jsonb ? 'tables' and current_setting('test.infos')::jsonb ? 'charte', 'infos_session : le reste est conservé');
select test.verifier(current_setting('test.etat_p')::jsonb->'organisateur'->>'logo_fonce' = :'prefixe' || :'fonce', 'etat_session renvoie organisateur au participant');
select test.verifier(current_setting('test.cpc_en_cours')::jsonb->'organisateur'->>'logo_clair' = :'prefixe' || :'clair'
                     and (current_setting('test.cpc_en_cours')::jsonb->'organisateur'->>'taille')::int = 180, 'charte_par_code : session en cours = copie figée');
call test.devenir(:'uL');
select test.verifier(public.etat_session(test.s())->'organisateur'->>'logo_clair' = :'prefixe' || :'clair', 'etat_session renvoie organisateur au formateur');
select test.verifier(public.etat_session(test.s())->>'titre' = 'Quiz logo' and public.etat_session(test.s()) ? 'jauge'
                     and public.etat_session(test.s()) ? 'charte', 'etat_session : le reste est conservé');

-- ===== Quiz sans logo : organisateur null partout =====
insert into public.quiz (id, formateur_id, titre) values (:'qS', :'uL', 'Quiz sans logo');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse) values (:'qS', 1, 'qcm', 'Q', '{A,B}', 0);
select set_config('test.s3', public.lancer_session(:'qS')->>'session_id', false);
select set_config('test.code3', (select code from public.quiz where id = :'qS'), false);
select test.verifier(public.etat_session(current_setting('test.s3')::uuid)->'organisateur' = 'null'::jsonb, 'quiz sans logo : etat_session.organisateur = null');
select test.verifier(public.charte_par_code(current_setting('test.code3')) is null, 'quiz sans logo ni charte : charte_par_code = null (inchangé)');
reset role;
select test.verifier((select organisateur is null from public.sessions where id = current_setting('test.s3')::uuid), 'quiz sans logo : sessions.organisateur null');

-- ===== Quiz avec charte : l'organisateur est ignoré =====
insert into public.chartes (id, nom, couleur_principale, couleur_foncee, couleur_accent, couleur_fond, logo_clair, police_titres, police_texte)
values (:'cC', 'Centre Charte', '#00824d', '#004d3d', '#80bf9e', '#030159',
        '95000000-0000-0000-0000-0000000000c0/95000000-0000-0000-0000-0000000000c1.svg',
        '{"source":"liste","famille":"Poppins"}', '{"source":"liste","famille":"Poppins"}');
insert into public.chartes_formateurs (charte_id, formateur_id) values (:'cC', :'uL');
call test.devenir(:'uL');
insert into public.quiz (id, formateur_id, titre, charte_id, logo_organisateur, taille_logo_organisateur)
values ('95000000-0000-0000-0000-00000000f004', :'uL', 'Quiz charte + logo', :'cC', :'clair', 120);
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse) values ('95000000-0000-0000-0000-00000000f004', 1, 'qcm', 'Q', '{A,B}', 0);
select set_config('test.code4', (select code from public.quiz where id = '95000000-0000-0000-0000-00000000f004'), false);
reset role; set role anon;
select set_config('test.cpc4', public.charte_par_code(current_setting('test.code4'))::text, false);
reset role;
select test.verifier(current_setting('test.cpc4')::jsonb->>'nom' = 'Centre Charte' and current_setting('test.cpc4')::jsonb->'organisateur' = 'null'::jsonb,
  'charte_par_code avec charte : la charte, organisateur null');
call test.devenir(:'uL');
select set_config('test.s4', public.lancer_session('95000000-0000-0000-0000-00000000f004')->>'session_id', false);
select test.verifier(public.etat_session(current_setting('test.s4')::uuid)->'charte'->>'nom' = 'Centre Charte'
                     and public.etat_session(current_setting('test.s4')::uuid)->'organisateur' = 'null'::jsonb, 'quiz avec charte : etat_session.organisateur = null');
reset role;
select test.verifier((select organisateur is null and charte is not null from public.sessions where id = current_setting('test.s4')::uuid),
  'quiz avec charte : sessions.organisateur null (le logo est ignoré)');
select test.verifier((select logo_organisateur = :'clair' from public.quiz where id = '95000000-0000-0000-0000-00000000f004'),
  'quiz avec charte : le logo reste enregistré dans le quiz (retrouvé si on repasse en REVOLia)');

select test.verifier(public.organisateur_format_session(null, null, 100) is null, 'organisateur_format_session : null sans logo clair');
select test.verifier(public.organisateur_format_session(:'clair', null, null)->'logo_fonce' = 'null'::jsonb
                     and (public.organisateur_format_session(:'clair', null, null)->>'taille')::int = 100, 'organisateur_format_session : fonce null, taille 100 par défaut');
