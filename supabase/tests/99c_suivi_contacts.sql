-- Suivi client, jalon 3 : quelles commandes la console peut modifier.
-- Noms fictifs uniquement. S'exécute après 99b_suivi_emails.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

select public.suivi_importer(jsonb_build_object('complet', false,
  'organismes', jsonb_build_array(
    jsonb_build_object('notion_id', 'org-c', 'nom', 'Organisme Contacts'),
    jsonb_build_object('notion_id', 'org-d', 'nom', 'Organisme Sans page')),
  'contacts', jsonb_build_array(
    jsonb_build_object('notion_id', 'ct-c', 'nom', 'Lou Test', 'email', 'lou@exemple.be'),
    jsonb_build_object('notion_id', 'ct-d', 'nom', 'Alex Sans', 'email', null)),
  'seances', jsonb_build_array(
    jsonb_build_object('notion_id', 'c-1', 'titre', 'Un', 'statut', 'Confirmé', 'jour', (current_date + 30)::text, 'organismes', jsonb_build_array('org-c'), 'contacts', jsonb_build_array('ct-c', 'ct-d')),
    jsonb_build_object('notion_id', 'c-2', 'titre', 'Deux', 'statut', 'Pre-booking', 'jour', (current_date + 31)::text, 'organismes', jsonb_build_array('org-c')),
    jsonb_build_object('notion_id', 'c-3', 'titre', 'Trois', 'statut', 'Annulé', 'jour', (current_date + 32)::text, 'organismes', jsonb_build_array('org-c')),
    jsonb_build_object('notion_id', 'd-1', 'titre', 'Autre', 'statut', 'Confirmé', 'jour', (current_date + 33)::text, 'organismes', jsonb_build_array('org-d')))));
update public.suivi_organismes set suivi_client = false where notion_id = 'org-d';

create function test.s(p text) returns uuid language sql stable security definer as $$ select id from public.suivi_seances where notion_id = p $$;
create function test.o(p text) returns uuid language sql stable security definer as $$ select id from public.suivi_organismes where notion_id = p $$;
create function test.c(p text) returns uuid language sql stable security definer as $$ select id from public.suivi_contacts where notion_id = p $$;

set role anon;
select test.doit_echouer('select public.suivi_admin_contact_cibles(test.o(''org-c''), array[test.s(''c-1'')])', 'permission');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
set role authenticated;
select test.doit_echouer('select public.suivi_admin_contact_cibles(test.o(''org-c''), array[test.s(''c-1'')])', 'administration');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select test.verifier(public.suivi_admin_contact_cibles(test.o('org-c'), array[test.s('c-1'), test.s('c-2')])->'seances'
  = '[{"titre":"Un","notion_id":"c-1"},{"titre":"Deux","notion_id":"c-2"}]'::jsonb, 'cibles : les commandes choisies');
select test.verifier(public.suivi_admin_contact_cibles(test.o('org-c'), array[test.s('c-2')], test.c('ct-c'))->'contact'->>'notion_id' = 'ct-c',
  'cibles : contact habituel');
select test.doit_echouer('select public.suivi_admin_contact_cibles(test.o(''org-c''), array[test.s(''c-2'')], test.c(''ct-d''))', 'email');
select test.verifier(public.suivi_admin_contact_cibles(test.o('org-c'), array[test.s('c-1')], test.c('ct-d'), false) is not null,
  'retrait : possible sans email');
select test.doit_echouer('select public.suivi_admin_contact_cibles(test.o(''org-c''), array[test.s(''c-3'')])', 'a changé');
select test.verifier(public.suivi_admin_contact_cibles(test.o('org-c'), array[test.s('c-3')], test.c('ct-c'), false) is not null,
  'retrait : possible sur une séance annulée');
select test.doit_echouer('select public.suivi_admin_contact_cibles(test.o(''org-c''), array[test.s(''d-1'')])', 'a changé');
select test.doit_echouer('select public.suivi_admin_contact_cibles(test.o(''org-d''), array[test.s(''d-1'')])', 'page de suivi');
select test.doit_echouer('select public.suivi_admin_contact_cibles(test.o(''org-c''), array[]::uuid[])', 'au moins une');
select test.doit_echouer('select public.suivi_admin_contact_cibles(test.o(''org-c''), null)', 'au moins une');
select test.verifier(exists (select 1 from jsonb_array_elements(public.suivi_admin_tableau()->'organismes') o
                             cross join jsonb_array_elements(o->'seances') s cross join jsonb_array_elements(s->'contacts') c
                             where c->>'id' = test.c('ct-c')::text), 'console : identifiant des contacts d''une séance');
reset role;
