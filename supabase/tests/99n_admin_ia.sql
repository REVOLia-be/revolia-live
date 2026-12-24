-- Connecteur d'administration. Noms fictifs. S'exécute après 99l_suivi_emails_participants.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

select test.pf_qui('');
delete from public.suivi_inscrits;
select test.li_importer(
  test.li_cmd('ia-s1', 'IA jour 1', 30, 'li-o1', 'li-c1', 'li-f1', 'li-q1'), test.li_cmd('ia-s3', 'IA seule', 40, 'li-o1', 'li-c1', 'li-f1'),
  test.li_cmd('ia-s4', 'IA ailleurs', 41, 'li-o2', 'li-c2', 'li-f2'));
update public.suivi_seances set lieu = 'https://zoom.exemple/secret' where notion_id = 'ia-s4';
create function test.ia_app(p text) returns void language sql as $$ select set_config('request.jwt.claims', case when p = '' then '' else jsonb_build_object('client_id', p)::text end, false) $$;
create function test.ia_org(p text) returns uuid language sql stable security definer as $$ select id from public.suivi_organismes where notion_id = p $$;
create function test.ia_gens(variadic p text[]) returns jsonb language sql as $$
  select jsonb_build_object('personnes', jsonb_agg(jsonb_build_object('prenom', split_part(x, ' ', 1), 'nom', split_part(x, ' ', 2), 'email', nullif(split_part(x, ' ', 3), '')))) from unnest(p) x $$;
create function test.ia_pre(p_action text, p_seance text, p jsonb default '{}') returns jsonb language sql as $$ select public.admin_ia_preparer(p_action, test.li_s(p_seance), p) $$;
create function test.ia_ok(p jsonb) returns jsonb language sql as $$ select public.admin_ia_appliquer((p->>'apercu_id')::uuid, p->>'resume') $$;
create function test.ia_nb() returns bigint language sql security definer as $$ select count(*) from public.suivi_inscrits $$;
grant execute on all functions in schema test to anon, authenticated;

-- ===== 1. Le verrou : une application connectée n'a pas les droits de l'écran =====
select test.pf_qui('0f'); select test.ia_app('app-quiz');
set role authenticated;
select test.verifier(not public.est_admin() and public.est_compte_admin() and public.est_formateur(), 'compte admin, mais pas les droits admin');
select test.doit_echouer('select public.suivi_admin_tableau()', 'administration');
select test.doit_echouer('select * from public.admin_liste_formateurs()', 'administrateurs');
select test.doit_echouer('select public.admin_inviter_formateur(null, ''X'', ''x@exemple.be'', false)', 'administrateurs');
select test.doit_echouer('select test.li_e(''ia-s1'', true)', 'formateurs');
select test.doit_echouer('select test.li_e(''ia-s1'', false)', 'formateurs');
select test.doit_echouer('select public.suivi_mon_planning()', 'formateurs');
select test.doit_echouer('select public.admin_ia_regler_application(''app-quiz'', ''Claude'', true)', 'administration');
select test.doit_echouer('select public.suivi_admin_regler_participants_ia(gen_random_uuid(), true)', 'administration');
select test.doit_echouer('select public.admin_ia_historique()', 'administration');
select test.verifier(jsonb_array_length(public.mes_chartes()) = (select count(*) from public.chartes) , 'connecteur des quiz : toutes les chartes, comme avant');
-- Pas autorisée : aucune porte.
select test.doit_echouer('select public.admin_ia_verifier()', 'pas autorisée');
select test.doit_echouer('select public.admin_ia_organismes()', 'pas autorisée');
select test.doit_echouer('select public.admin_ia_formateurs()', 'pas autorisée');
select test.doit_echouer('select public.admin_ia_formations()', 'pas autorisée');
select test.doit_echouer('select public.admin_ia_participants(test.li_s(''ia-s1''))', 'pas autorisée');
select test.doit_echouer('select test.ia_pre(''ajouter'', ''ia-s1'', test.ia_gens(''Ana Un''))', 'pas autorisée');
select test.doit_echouer('select public.admin_ia_appliquer(gen_random_uuid(), ''x'')', 'pas autorisée');
select test.doit_echouer('select * from public.admin_ia_apercus', 'permission');
select test.doit_echouer('select * from public.admin_ia_journal', 'permission');
select test.doit_echouer('select * from public.admin_ia_applications', 'permission');
select test.doit_echouer('select public.admin_ia_exiger()', 'permission');
select test.doit_echouer('select public.admin_ia_purger()', 'permission');
-- L'écran lui-même ne passe pas par ces portes.
select test.ia_app('');
select test.doit_echouer('select public.admin_ia_formations()', 'pas autorisée');
select public.admin_ia_regler_application('app-admin', 'Claude', true);
-- Un formateur, même avec le même identifiant d'application.
select test.pf_qui('c1'); select test.ia_app('app-admin');
select test.doit_echouer('select public.admin_ia_verifier()', 'réservé');
select test.doit_echouer('select public.admin_ia_formations()', 'réservé');
select test.ia_app('');
select test.doit_echouer('select public.admin_ia_regler_application(''app-admin'', ''Claude'', true)', 'administration');
select test.doit_echouer('select public.admin_ia_etat()', 'administration');
reset role; set role anon;
select test.doit_echouer('select public.admin_ia_verifier()', 'permission');
select test.doit_echouer('select public.admin_ia_formations()', 'permission');
reset role;

-- ===== 2. Consulter =====
select test.pf_qui('0f'); select test.ia_app('app-admin');
set role authenticated;
select test.verifier(public.admin_ia_verifier()->>'application' = 'Claude', 'application autorisée');
select test.verifier((public.admin_ia_formations('ia AILLEURS')->>'nombre')::int = 1, 'recherche par mots');
select test.verifier(public.admin_ia_formations('ia ailleurs')#>>'{seances,0,lieu}' = 'En ligne' and public.admin_ia_formations()::text !~ 'zoom', 'jamais de lien de réunion');
select test.verifier((public.admin_ia_formations('zoom.exemple')->>'nombre')::int = 0, 'ni trouvable par recherche');
select test.verifier((public.admin_ia_formations('ia seule', current_date + 40, current_date + 40)->>'nombre')::int = 1, 'par jour');
select test.verifier((public.admin_ia_formations()::text || public.admin_ia_organismes()::text || public.admin_ia_formateurs()::text) !~ '@', 'aucune adresse');
select test.doit_echouer('select public.admin_ia_participants(test.li_s(''ia-s1''))', 'Inscriptions dans REVOLia Live');
reset role; select test.ia_app('');
select public.suivi_admin_regler_inscriptions(test.ia_org('li-o1'), true);
select test.ia_app('app-admin'); set role authenticated;
select test.doit_echouer('select public.admin_ia_participants(test.li_s(''ia-s1''))', 'accessibles à l''IA');
select test.doit_echouer('select test.ia_pre(''ajouter'', ''ia-s1'', test.ia_gens(''Ana Un''))', 'accessibles à l''IA');
reset role; select test.ia_app('');
select public.suivi_admin_regler_participants_ia(test.ia_org('li-o1'), true);

-- ===== 3. Ajouter : un aperçu n'enregistre rien =====
select test.ia_app('app-admin'); set role authenticated;
select test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Ana Un ana@exemple.be', 'Bob Deux', 'Ana Un ana@exemple.be')) as p1 \gset
select test.verifier(:'p1'::jsonb->>'a_ajouter' = '2' and :'p1'::jsonb#>>'{personnes,2,etat}' = 'déjà inscrite', 'aperçu : deux nouvelles, un doublon');
select test.verifier(:'p1'::jsonb->>'inscrits_apres' = '2' and test.ia_nb() = 0, 'rien n''est enregistré');
select test.verifier(:'p1'::jsonb->>'resume' like 'Ajouter 2 personnes : « IA seule » (Organisme Un,%', 'résumé lisible');
select test.doit_echouer(format('select public.admin_ia_appliquer(%L, ''Ajouter 1 personne'')', :'p1'::jsonb->>'apercu_id'), 'résumé');
select test.verifier(test.ia_nb() = 0, 'mauvais résumé : rien');
-- Une autre application, ou un autre compte, ne peut pas s'en servir.
reset role; select test.ia_app(''); select public.admin_ia_regler_application('app-deux', 'ChatGPT', true); select test.ia_app('app-deux'); set role authenticated;
select test.doit_echouer(format('select test.ia_ok(%L)', :'p1'), 'plus');
reset role; select test.ia_app('app-admin'); set role authenticated;
select test.verifier(test.ia_ok(:'p1'::jsonb)#>>'{resultat,ajoutes}' = '2' and test.ia_nb() = 2, 'accord : deux inscrites');
select test.doit_echouer(format('select test.ia_ok(%L)', :'p1'), 'plus');
select test.verifier(test.ia_nb() = 2, 'une seule fois');
select test.verifier(test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Ana Un ana@exemple.be'))->'apercu_id' = 'null', 'tout le monde y est : rien à enregistrer');
select test.verifier(test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Cid Trois pas-une-adresse', 'Dan Quatre'))->'apercu_id' = 'null', 'une ligne à corriger : aucun enregistrement possible');
select test.verifier(test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Aná Un autre@exemple.be'))#>>'{personnes,0,remarque}' like '%même nom%', 'homonyme signalé');
select test.verifier(test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Eve Cinq ana@exemple.be'))#>>'{personnes,0,remarque}' like 'adresse déjà%', 'adresse partagée signalée');
select test.verifier((test.ia_pre('ajouter', 'ia-s3', (select test.ia_gens(variadic array_agg('P' || i || ' Test')) from generate_series(1, 20) i))->>'places_depassees')::int = 7, 'places dépassées annoncées');
select test.doit_echouer('select test.ia_pre(''ajouter'', ''ia-s3'', ''{"personnes":[]}'')', '300');
select test.doit_echouer('select test.ia_pre(''retirer'', ''ia-s3'')', 'Action inconnue');
select test.doit_echouer('select test.ia_pre(''ajouter'', ''ia-s4'', test.ia_gens(''Ana Un''))', 'accessibles');
select test.doit_echouer('select public.admin_ia_preparer(''ajouter'', gen_random_uuid(), test.ia_gens(''Ana Un''))', 'introuvable');
select test.verifier(test.ia_nb() = 2, 'aucun aperçu n''a rien écrit');

-- ===== 4. Lire une liste =====
select public.admin_ia_participants(test.li_s('ia-s3')) as l1 \gset
select test.verifier(jsonb_array_length(:'l1'::jsonb->'participants') = 2 and :'l1' !~ '@', 'noms sans adresse');
select test.verifier(public.admin_ia_participants(test.li_s('ia-s3'), true)#>>'{participants,1,email}' = 'ana@exemple.be', 'adresses sur demande');

-- ===== 5. Corriger =====
select x->>'participant_id' as ana from jsonb_array_elements(:'l1'::jsonb->'participants') x where x->>'prenom' = 'Ana' \gset
select test.ia_pre('corriger', 'ia-s3', jsonb_build_object('participant_id', :'ana', 'nom', 'Une')) as p2 \gset
select test.verifier(:'p2'::jsonb->>'adresse' = 'inchangée' and :'p2'::jsonb#>>'{avant,nom}' = 'Un' and :'p2'::jsonb#>>'{apres,nom}' = 'Une', 'avant et après, adresse gardée');
select test.ia_ok(:'p2'::jsonb)->>'enregistre' as fait \gset
select test.verifier(public.admin_ia_participants(test.li_s('ia-s3'), true)::text ~ 'Une.*ana@exemple.be|ana@exemple.be.*Une', 'nom corrigé, adresse intacte');
select test.doit_echouer(format('select test.ia_pre(''corriger'', ''ia-s1'', jsonb_build_object(''participant_id'', %L, ''nom'', ''X''))', :'ana'), 'pas sur la liste');
-- Quelqu'un corrige la fiche entre l'aperçu et l'accord.
select test.ia_pre('corriger', 'ia-s3', jsonb_build_object('participant_id', :'ana', 'nom', 'Autre')) as p3 \gset
reset role; update public.suivi_inscrits set nom = 'Entretemps' where id = :'ana'; set role authenticated;
select test.doit_echouer(format('select test.ia_ok(%L)', :'p3'), 'fiche a changé');

-- ===== 6. Ce qui change entre l'aperçu et l'accord =====
select test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Flo Six flo@exemple.be')) as p4 \gset
reset role; update public.suivi_seances set debut = debut + interval '1 day', fin = fin + interval '1 day' where notion_id = 'ia-s3'; set role authenticated;
select test.doit_echouer(format('select test.ia_ok(%L)', :'p4'), 'changé depuis');
select test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Flo Six flo@exemple.be')) as p5 \gset
reset role; update public.admin_ia_apercus set expire_le = now() - interval '1 second'; set role authenticated;
select test.doit_echouer(format('select test.ia_ok(%L)', :'p5'), 'expiré');
-- Emails automatiques : l'ajout enverrait des emails tout seul, donc jamais par ici.
select test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Flo Six flo@exemple.be')) as p6 \gset
reset role; select test.ia_app(''); select public.suivi_admin_regler_emails_participants(test.ia_org('li-o1'), 'automatique'); select test.ia_app('app-admin'); set role authenticated;
select test.doit_echouer(format('select test.ia_ok(%L)', :'p6'), 'changé depuis');
select test.verifier(x ? 'demande_id' and not x ? 'apercu_id' and x->>'emails' like '%partira tout seul%', 'emails automatiques : une demande à confirmer, pas un aperçu') from test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Flo Six flo@exemple.be')) x;
reset role; select test.ia_app(''); select public.suivi_admin_regler_emails_participants(test.ia_org('li-o1'), 'a_valider'); select test.ia_app('app-admin'); set role authenticated;
select test.verifier(test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Flo Six flo@exemple.be'))->>'emails' like '%attendra ta validation%', 'à valider : annoncé dans l''aperçu');
select test.verifier(test.ia_nb() = 2, 'toujours deux personnes');

-- ===== 7. Liste complète, parcours =====
select test.ia_ok(test.ia_pre('complete', 'ia-s3'))->>'resume' as c \gset
select test.verifier((public.admin_ia_participants(test.li_s('ia-s3'))->>'liste_complete')::boolean, 'liste complète');
select test.verifier(test.ia_pre('complete', 'ia-s3')->'apercu_id' = 'null', 'déjà complète');
select test.ia_ok(test.ia_pre('ajouter', 'ia-s1', test.ia_gens('Gil Sept')))->>'enregistre' as g \gset
select test.verifier((select (x->>'jours')::int from jsonb_array_elements(public.admin_ia_participants(test.li_s('ia-s1'))->'participants') x) >= 1, 'inscrite aux jours du parcours');

-- ===== 8. Traces, limite de lecture, coupure =====
reset role;
select test.verifier((select count(*) from public.suivi_inscrits_journal where par like '%(avec Claude)') >= 4, 'historique de la séance : fait avec Claude');
select test.verifier((select string_agg(details::text, '') from public.admin_ia_journal) !~ 'Ana|Flo|Gil|@', 'historique du connecteur : aucun nom');
select test.ia_app('');
select test.verifier(jsonb_array_length(public.admin_ia_historique()) >= 8 and public.admin_ia_historique()#>>'{0,application}' = 'Claude', 'visible dans la console');
insert into public.admin_ia_journal (compte_id, action) select '00000000-0000-0000-0000-00000000000f', 'lecture' from generate_series(1, 20);
select test.ia_app('app-admin'); set role authenticated;
select test.doit_echouer('select public.admin_ia_participants(test.li_s(''ia-s3''))', '20 maximum');
select test.ia_pre('ajouter', 'ia-s3', test.ia_gens('Flo Six')) as p7 \gset
reset role; select test.ia_app(''); select public.admin_ia_regler_application('app-admin', '', false);
select test.verifier(not exists (select 1 from public.admin_ia_apercus where client_id = 'app-admin'), 'coupée : aperçus effacés');
select test.ia_app('app-admin'); set role authenticated;
select test.doit_echouer(format('select test.ia_ok(%L)', :'p7'), 'pas autorisée');
select test.doit_echouer('select public.admin_ia_formations()', 'pas autorisée');
reset role;
-- Administrateur désactivé : l'application ne passe plus.
select test.ia_app('app-deux'); update public.formateurs set est_admin = false where id = '00000000-0000-0000-0000-00000000000f'; set role authenticated;
select test.doit_echouer('select public.admin_ia_verifier()', 'réservé');
reset role; update public.formateurs set est_admin = true where id = '00000000-0000-0000-0000-00000000000f';
update public.admin_ia_journal set le = now() - interval '13 months'; select public.admin_ia_purger();
select test.verifier(not exists (select 1 from public.admin_ia_journal), 'effacé après 12 mois');
select test.ia_app(''); select test.pf_qui('');
select 'Connecteur d''administration : tests passés.';
