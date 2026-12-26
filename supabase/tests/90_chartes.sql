-- Chartes graphiques (docs/SPEC-CHARTES.md).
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
\set uX     '00000000-0000-0000-0000-000000009001'
\set uY     '00000000-0000-0000-0000-000000009002'
\set uP     '00000000-0000-0000-0000-000000009a01'
\set cA     '90000000-0000-0000-0000-0000000000a0'
\set cB     '90000000-0000-0000-0000-0000000000b0'

reset role;
insert into auth.users (id, email, is_anonymous) values
  (:'uX', 'x@exemple.be', false), (:'uY', 'y@exemple.be', false), (:'uP', null, true)
on conflict do nothing;
insert into public.formateurs (id, email) values (:'uX', 'x@exemple.be'), (:'uY', 'y@exemple.be');
select test.verifier((select est_admin from public.formateurs where id = :'uAdmin'), 'préalable : uF est admin');

-- ===== Non-admin refusé =====
call test.devenir(:'uX');
select test.doit_echouer($$select public.admin_lister_chartes()$$, 'administrateurs');
select test.doit_echouer($$select public.admin_enregistrer_charte(null, '{}'::jsonb)$$, 'administrateurs');
select test.doit_echouer($$select public.admin_supprimer_charte(gen_random_uuid())$$, 'administrateurs');
select test.doit_echouer($$select public.admin_attribuer_charte(gen_random_uuid(), '{}')$$, 'administrateurs');
select test.doit_echouer($$insert into public.chartes (nom, couleur_principale, couleur_foncee, couleur_accent, couleur_fond, logo_clair, police_titres, police_texte)
  values ('Pirate', '#000000', '#000000', '#000000', '#ffffff', '90000000-0000-0000-0000-0000000000a0/90000000-0000-0000-0000-0000000000a1.svg', '{}', '{}')$$, 'permission denied');
select test.verifier(public.mes_chartes() = '[]'::jsonb, 'un formateur sans attribution : mes_chartes vide');

-- ===== Création, validation (admin) =====
call test.devenir(:'uAdmin');
select set_config('test.donnees_a', jsonb_build_object(
  'nom', 'Centre Alpha', 'adresse', 'vous',
  'couleur_principale', '#C8102E', 'couleur_foncee', '#5A0A18', 'couleur_accent', '#F4B6C0', 'couleur_fond', '#1A1A2E',
  'logo_clair', :'cA' || '/90000000-0000-0000-0000-0000000000a1.svg',
  'police_titres', jsonb_build_object('source', 'liste', 'famille', 'Rubik'),
  'police_texte',  jsonb_build_object('source', 'liste', 'famille', 'Lato'),
  'graisse_titres', 700, 'id', :'cA')::text, false);
select public.admin_enregistrer_charte(null, current_setting('test.donnees_a')::jsonb);
select test.verifier((select count(*) from public.chartes where id = :'cA') = 1, 'création : l''id fourni par le client est utilisé');
select test.verifier((select couleur_principale = '#c8102e' and adresse = 'vous' and graisse_titres = 700 from public.chartes where id = :'cA'),
  'création : couleurs normalisées en minuscules, adresse et graisse enregistrées');
select test.verifier((select taille_logo = 100 from public.chartes where id = :'cA'), 'taille du logo : 100 par défaut à la création');
select public.admin_enregistrer_charte(:'cA', '{"taille_logo":180}');
select test.verifier((select taille_logo = 180 from public.chartes where id = :'cA'), 'taille du logo : 180 enregistrée');
select public.admin_enregistrer_charte(:'cA', '{"nom":"Centre Alpha"}');
select test.verifier((select taille_logo = 180 from public.chartes where id = :'cA'), 'taille du logo : conservée si absente en modification');
select test.verifier((select (c->>'taille_logo')::int = 180 from jsonb_array_elements(public.admin_lister_chartes()) c where c->>'id' = :'cA'), 'admin_lister_chartes : taille_logo');
select test.verifier((select (c->>'taille_logo')::int = 180 from jsonb_array_elements(public.mes_chartes()) c where c->>'id' = :'cA'), 'mes_chartes : taille_logo');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"taille_logo":300}')$$, 'taille du logo');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"taille_logo":74}')$$, 'taille du logo');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"taille_logo":"grand"}')$$, 'taille du logo');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"taille_logo":120.5}')$$, 'taille du logo');

select test.doit_echouer($$select public.admin_enregistrer_charte(null, current_setting('test.donnees_a')::jsonb)$$, 'existe déjà');
select test.doit_echouer($$select public.admin_enregistrer_charte(null, (current_setting('test.donnees_a')::jsonb - 'id') || '{"nom":"centre alpha"}')$$, 'porte déjà ce nom');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":"X","couleur_accent":"rouge"}')$$, 'couleur');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":"X","couleur_fond":"#12345"}')$$, 'couleur');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":"X","adresse":"on"}')$$, 'tu');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":"X","graisse_titres":450}')$$, 'graisse');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":""}')$$, 'nom');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":"X","logo_clair":null}')$$, 'au moins un logo');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":"X","logo_clair":"https://exemple.be/logo.png"}')$$, 'logo');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', jsonb_build_object('logo_clair','90000000-0000-0000-0000-0000000000c0/90000000-0000-0000-0000-0000000000a1.svg'))$$, 'logo');  -- logo rangé dans le dossier d'une autre charte
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":"X","police_titres":{"source":"liste","famille":"Comic Sans"}}')$$, 'liste');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"nom":"X","police_texte":{"source":"google","famille":"Lato"}}')$$, 'liste ou de fichiers');

-- Police par fichiers : droit d'usage web obligatoire, chemins et graisses stricts
select set_config('test.police_ok', jsonb_build_object('source', 'fichiers', 'famille', 'Ma Police', 'droit_web', true,
  'fichiers', jsonb_build_array(
    jsonb_build_object('chemin', :'cB' || '/91000000-0000-0000-0000-000000000001.woff2', 'graisse', 400, 'style', 'normal'),
    jsonb_build_object('chemin', :'cB' || '/91000000-0000-0000-0000-000000000002.woff2', 'graisse', 700)))::text, false);
select set_config('test.donnees_b', jsonb_build_object(
  'id', :'cB', 'nom', 'Centre Bravo',
  'couleur_principale', '#00824d', 'couleur_foncee', '#004d3d', 'couleur_accent', '#80bf9e', 'couleur_fond', '#030159',
  'logo_clair', :'cB' || '/92000000-0000-0000-0000-000000000001.png',
  'logo_fonce', :'cB' || '/92000000-0000-0000-0000-000000000002.svg',
  'police_titres', current_setting('test.police_ok')::jsonb,
  'police_texte', jsonb_build_object('source', 'liste', 'famille', 'Poppins'))::text, false);

select test.doit_echouer($$select public.admin_enregistrer_charte(null,
  jsonb_set(current_setting('test.donnees_b')::jsonb, '{police_titres}', current_setting('test.police_ok')::jsonb - 'droit_web'))$$, 'droit');
select test.doit_echouer($$select public.admin_enregistrer_charte(null,
  jsonb_set(current_setting('test.donnees_b')::jsonb, '{police_titres,droit_web}', 'false'))$$, 'droit');
select test.doit_echouer($$select public.admin_enregistrer_charte(null,
  jsonb_set(current_setting('test.donnees_b')::jsonb, '{police_titres,fichiers,0,chemin}', '"../../etc/passwd"'))$$, 'fichier');
select test.doit_echouer($$select public.admin_enregistrer_charte(null,
  jsonb_set(current_setting('test.donnees_b')::jsonb, '{police_titres,fichiers,0,chemin}', to_jsonb('90000000-0000-0000-0000-0000000000c0/91000000-0000-0000-0000-000000000001.woff2'::text)))$$, 'fichier');
select test.doit_echouer($$select public.admin_enregistrer_charte(null,
  jsonb_set(current_setting('test.donnees_b')::jsonb, '{police_titres,fichiers,0,chemin}', to_jsonb('90000000-0000-0000-0000-0000000000b0/91000000-0000-0000-0000-000000000001.exe'::text)))$$, 'fichier');
select test.doit_echouer($$select public.admin_enregistrer_charte(null,
  jsonb_set(current_setting('test.donnees_b')::jsonb, '{police_titres,fichiers,0,graisse}', '450'))$$, 'graisse');
select test.doit_echouer($$select public.admin_enregistrer_charte(null,
  jsonb_set(current_setting('test.donnees_b')::jsonb, '{police_titres,fichiers}', '[]'))$$, 'fichiers');
select test.doit_echouer($$select public.admin_enregistrer_charte(null,
  jsonb_set(current_setting('test.donnees_b')::jsonb, '{police_titres,famille}', to_jsonb(repeat('x', 61))))$$, 'police');
select test.verifier((select count(*) from public.chartes) = 1, 'aucune charte invalide n''a été enregistrée');

select public.admin_enregistrer_charte(null, current_setting('test.donnees_b')::jsonb);
select test.verifier((select police_titres->>'source' = 'fichiers' and (police_titres->>'droit_web')::boolean
                             and jsonb_array_length(police_titres->'fichiers') = 2
                             and police_titres->'fichiers'->1->>'style' = 'normal'
                      from public.chartes where id = :'cB'), 'création avec police importée (style par défaut normal)');

-- ===== Modification =====
select public.admin_enregistrer_charte(:'cA', '{"nom":"Centre Alpha 2","couleur_accent":"#AABBCC"}');
select test.verifier((select nom = 'Centre Alpha 2' and couleur_accent = '#aabbcc' and couleur_principale = '#c8102e' and adresse = 'vous'
                      from public.chartes where id = :'cA'), 'modification : clés absentes conservées');
select test.doit_echouer($$select public.admin_enregistrer_charte(gen_random_uuid(), '{"nom":"Z"}')$$, 'introuvable');
select test.doit_echouer($$select public.admin_enregistrer_charte('90000000-0000-0000-0000-0000000000a0', '{"couleur_fond":"bleu"}')$$, 'couleur');
select test.verifier((select maj_le >= cree_le from public.chartes where id = :'cA'), 'maj_le tenu à jour');

-- ===== Attribution =====
select test.doit_echouer($$select public.admin_attribuer_charte('90000000-0000-0000-0000-0000000000a0', array[gen_random_uuid()])$$, 'formateurs');
select test.doit_echouer($$select public.admin_attribuer_charte(gen_random_uuid(), '{}')$$, 'introuvable');
select public.admin_attribuer_charte(:'cA', array[:'uX'::uuid]);
select public.admin_attribuer_charte(:'cB', array[:'uY'::uuid, :'uX'::uuid]);
select public.admin_attribuer_charte(:'cB', array[:'uY'::uuid]);   -- remplace la liste : X retiré de B
select test.verifier((select count(*) from public.chartes_formateurs) = 2, 'attribution : la liste est remplacée');

-- liste admin
select test.verifier(jsonb_array_length(public.admin_lister_chartes()) = 2, 'admin_lister_chartes : 2 chartes');
select test.verifier((select (c->>'nom') = 'Centre Alpha 2' and c->'formateurs' = jsonb_build_array(:'uX'::text)
                             and (c->>'nb_quiz')::int = 0 and c->'couleurs'->>'foncee' = '#5a0a18'
                             and c->>'logo_clair' like :'cA' || '/%' and c->>'logo_clair_url' like 'https://%/storage/v1/object/public/chartes/' || :'cA' || '/%'
                             and c->>'logo_fonce_url' is null and (c->>'graisse_titres')::int = 700
                      from jsonb_array_elements(public.admin_lister_chartes()) c where c->>'id' = :'cA'), 'admin_lister_chartes : forme');
select test.verifier((select c->'police_titres'->'fichiers'->0->>'url' like 'https://%/chartes/' || :'cB' || '/91000000%.woff2'
                      from jsonb_array_elements(public.admin_lister_chartes()) c where c->>'id' = :'cB'), 'admin_lister_chartes : url des fichiers de police');

-- ===== Le formateur ne voit que ses chartes (RLS + mes_chartes) =====
call test.devenir(:'uX');
select test.verifier((select count(*) from public.chartes) = 1 and (select nom from public.chartes) = 'Centre Alpha 2', 'RLS : X ne lit que sa charte');
select test.verifier((select count(*) from public.chartes_formateurs) = 1, 'RLS : X ne lit que ses attributions');
select test.verifier(jsonb_array_length(public.mes_chartes()) = 1 and public.mes_chartes()->0->>'nom' = 'Centre Alpha 2', 'mes_chartes : X voit 1 charte');
select test.verifier(public.mes_chartes()->0 ?& array['id','nom','adresse','couleurs','logo_clair_url','logo_fonce_url','police_titres','police_texte','graisse_titres']
                     and not (public.mes_chartes()->0 ? 'formateurs'), 'mes_chartes : forme');
call test.devenir(:'uY');
select test.verifier((select count(*) from public.chartes) = 1 and (select nom from public.chartes) = 'Centre Bravo', 'RLS : Y ne lit que sa charte');
select test.verifier(public.mes_chartes()->0->'police_titres'->'fichiers'->0->>'url' like 'https://%', 'mes_chartes : urls des polices');
call test.devenir(:'uAdmin');
select test.verifier(jsonb_array_length(public.mes_chartes()) = 2, 'mes_chartes : l''admin les voit toutes');
select test.verifier((select count(*) from public.chartes) = 2, 'RLS : l''admin lit toutes les chartes');

-- ===== Trigger quiz.charte_id =====
call test.devenir(:'uX');
insert into public.quiz (id, formateur_id, titre) values ('90000000-0000-0000-0000-00000000f001', :'uX', 'Quiz X');
select test.doit_echouer($$update public.quiz set charte_id = '90000000-0000-0000-0000-0000000000b0' where id = '90000000-0000-0000-0000-00000000f001'$$, 'ne t''est pas attribuée');
select test.doit_echouer($$insert into public.quiz (formateur_id, titre, charte_id) values (auth.uid(), 'Q', '90000000-0000-0000-0000-0000000000b0')$$, 'ne t''est pas attribuée');
update public.quiz set charte_id = :'cA' where id = '90000000-0000-0000-0000-00000000f001';
select test.verifier((select charte_id = :'cA' from public.quiz where id = '90000000-0000-0000-0000-00000000f001'), 'trigger : charte attribuée acceptée');
update public.quiz set titre = 'Quiz X bis' where id = '90000000-0000-0000-0000-00000000f001';
update public.quiz set charte_id = null where id = '90000000-0000-0000-0000-00000000f001';
update public.quiz set charte_id = :'cA' where id = '90000000-0000-0000-0000-00000000f001';
insert into public.quiz (id, formateur_id, titre, charte_id) values ('90000000-0000-0000-0000-00000000f002', :'uX', 'Quiz X2', :'cA');
select test.doit_echouer($$update public.quiz set charte_id = gen_random_uuid() where id = '90000000-0000-0000-0000-00000000f001'$$, 'charte');
call test.devenir(:'uAdmin');
update public.quiz set charte_id = :'cB' where id = '90000000-0000-0000-0000-00000000f002';
select test.verifier((select charte_id = :'cB' from public.quiz where id = '90000000-0000-0000-0000-00000000f002'), 'trigger : l''admin peut attribuer n''importe quelle charte à un quiz');
call test.devenir(:'uX');
reset role;

-- ===== Lancement : la charte est figée =====
call test.devenir(:'uX');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse) values
  ('90000000-0000-0000-0000-00000000f001', 1, 'qcm', 'Question ?', '{A,B}', 0);
select set_config('test.code', (select code from public.quiz where id = '90000000-0000-0000-0000-00000000f001'), false);
select set_config('test.code2', (select code from public.quiz where id = '90000000-0000-0000-0000-00000000f002'), false);

-- Avant lancement : charte_par_code (anon) renvoie la charte du quiz
reset role; set role anon;
select set_config('test.cpc', public.charte_par_code(current_setting('test.code'))::text, false);
select set_config('test.cpc_min', public.charte_par_code(lower(current_setting('test.code')))::text, false);
select set_config('test.cpc_rev', coalesce(public.charte_par_code(current_setting('test.code2'))->>'nom', 'REVOLIA'), false);
reset role;
select test.verifier(current_setting('test.cpc')::jsonb->>'nom' = 'Centre Alpha 2', 'charte_par_code : charte du quiz avant lancement (anon)');
select test.verifier(current_setting('test.cpc_min') = current_setting('test.cpc'), 'charte_par_code : code insensible à la casse');
select test.verifier(current_setting('test.cpc_rev') = 'Centre Bravo', 'charte_par_code : autre quiz, autre charte');
select test.verifier(current_setting('test.cpc')::jsonb ?& array['nom','adresse','couleurs','logo_clair','logo_fonce','police_titres','police_texte','graisse_titres']
                     and current_setting('test.cpc')::jsonb->'couleurs' ?& array['principale','foncee','accent','fond'], 'charte_par_code : format session');
call test.devenir(:'uX');
select test.doit_echouer($$select public.charte_par_code('ZZZZZZ')$$, 'Aucune session');
select test.doit_echouer($$select public.infos_session(current_setting('test.code'))$$, 'pas encore commencé');

select set_config('test.s', public.lancer_session('90000000-0000-0000-0000-00000000f001')->>'session_id', false);
reset role;
select test.verifier((select charte->>'nom' = 'Centre Alpha 2' and charte->>'adresse' = 'vous'
                             and charte->'couleurs'->>'principale' = '#c8102e' and charte->'couleurs'->>'accent' = '#aabbcc'
                             and charte->>'logo_clair' = 'https://igwnzxyraxxyaprdkkvu.supabase.co/storage/v1/object/public/chartes/' || :'cA' || '/90000000-0000-0000-0000-0000000000a1.svg'
                             and charte->'logo_fonce' = 'null'::jsonb
                             and charte->'police_titres' = '{"source":"liste","famille":"Rubik"}'::jsonb
                             and (charte->>'graisse_titres')::int = 700
                      from public.sessions where id = test.s()), 'lancer_session : charte copiée (forme complète)');
select test.verifier((select (charte->>'taille_logo')::int = 180 from public.sessions where id = test.s()), 'lancer_session : taille_logo figée dans la session');

-- Modifier la charte après le lancement ne change pas la session
call test.devenir(:'uAdmin');
select public.admin_enregistrer_charte(:'cA', '{"nom":"Alpha renommé","couleur_principale":"#000000","graisse_titres":900,"taille_logo":250}');
reset role;
select test.verifier((select charte->>'nom' = 'Centre Alpha 2' and charte->'couleurs'->>'principale' = '#c8102e' and (charte->>'graisse_titres')::int = 700
                             and (charte->>'taille_logo')::int = 180
                      from public.sessions where id = test.s()), 'modifier la charte après lancement : sessions.charte inchangée');

-- etat_session / infos_session / charte_par_code (session en cours = copie figée)
call test.devenir(:'uP');
select set_config('test.infos', public.infos_session(current_setting('test.code'))::text, false);
select public.rejoindre_session(current_setting('test.code'), 'Paul');
select set_config('test.etat_p', public.etat_session(test.s())::text, false);
reset role; set role anon;
select set_config('test.cpc_en_cours', public.charte_par_code(current_setting('test.code'))::text, false);
reset role;
select test.verifier(current_setting('test.infos')::jsonb->'charte'->>'nom' = 'Centre Alpha 2', 'infos_session renvoie la charte');
select test.verifier(current_setting('test.etat_p')::jsonb->'charte'->>'nom' = 'Centre Alpha 2'
                     and current_setting('test.etat_p')::jsonb->'charte'->'couleurs'->>'fond' = '#1a1a2e', 'etat_session renvoie la charte au participant');
select test.verifier(current_setting('test.cpc_en_cours')::jsonb->>'nom' = 'Centre Alpha 2', 'charte_par_code : session en cours = copie figée');
call test.devenir(:'uX');
select test.verifier(public.etat_session(test.s())->'charte'->>'nom' = 'Centre Alpha 2', 'etat_session renvoie la charte au formateur');
select test.verifier(public.etat_session(test.s())->>'titre' = 'Quiz X bis' and public.etat_session(test.s()) ? 'jauge', 'etat_session : le reste est conservé');

-- Quiz sans charte : null (REVOLia)
insert into public.quiz (id, formateur_id, titre) values ('90000000-0000-0000-0000-00000000f003', :'uX', 'Quiz REVOLia');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse) values ('90000000-0000-0000-0000-00000000f003', 1, 'qcm', 'Q', '{A,B}', 0);
select set_config('test.s3', public.lancer_session('90000000-0000-0000-0000-00000000f003')->>'session_id', false);
select set_config('test.code3', (select code from public.quiz where id = '90000000-0000-0000-0000-00000000f003'), false);
select test.verifier(public.etat_session(current_setting('test.s3')::uuid)->'charte' = 'null'::jsonb, 'quiz sans charte : etat_session.charte = null');
select test.verifier(public.charte_par_code(current_setting('test.code3')) is null, 'quiz sans charte : charte_par_code = null');
reset role;
select test.verifier((select charte is null from public.sessions where id = current_setting('test.s3')::uuid), 'quiz sans charte : sessions.charte null');

-- ===== Suppression : quiz en REVOLia, session inchangée =====
call test.devenir(:'uAdmin');
select test.verifier((select (c->>'nb_quiz')::int = 1 from jsonb_array_elements(public.admin_lister_chartes()) c where c->>'id' = :'cA'), 'nb_quiz compté');
select public.admin_supprimer_charte(:'cA');
select test.doit_echouer($$select public.admin_supprimer_charte('90000000-0000-0000-0000-0000000000a0')$$, 'introuvable');
reset role;
select test.verifier((select charte_id is null from public.quiz where id = '90000000-0000-0000-0000-00000000f001'), 'suppression : le quiz repasse en REVOLia (null)');
select test.verifier((select charte->>'nom' = 'Centre Alpha 2' from public.sessions where id = test.s()), 'suppression : la session lancée garde sa charte');
select test.verifier((select count(*) from public.chartes_formateurs where charte_id = :'cA') = 0, 'suppression : attributions supprimées en cascade');
call test.devenir(:'uX');
select test.verifier(public.etat_session(test.s())->'charte'->>'nom' = 'Centre Alpha 2', 'suppression : etat_session toujours habillé');
select test.verifier(jsonb_array_length(public.mes_chartes()) = 0, 'suppression : mes_chartes vide pour X');
call test.devenir(:'uAdmin');
select public.admin_supprimer_charte(:'cB');
reset role;
select test.verifier((select count(*) from public.chartes) = 0, 'toutes les chartes supprimées');
