-- Jours libres ou réservés des formateurs. Noms fictifs. S'exécute après 99g_suivi_agenda_formateurs.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

insert into public.formateurs (id, email) values ('00000000-0000-0000-0000-0000000000a7', 'Pat.Planning@Exemple.be');
select set_config('test.j20', (current_date + 20)::text, false), set_config('test.j23', (current_date + 23)::text, false);
create function test.dj(p_seance text, p_formateur text) returns jsonb language sql security definer as $$
  select public.suivi_admin_formateurs_du_jour((select id from public.suivi_seances where notion_id = p_seance))
         -> (select id::text from public.suivi_formateurs where notion_id = p_formateur) $$;

-- ===== 1. Droits =====
set role anon;
select test.doit_echouer('select public.suivi_mes_jours()', 'permission');
select test.doit_echouer('select public.suivi_marquer_jour(current_date + 1, ''libre'')', 'permission');
reset role;
set role authenticated;
select test.pf_qui('');
select test.doit_echouer('select public.suivi_marquer_jour(current_date + 1, ''libre'')', 'formateurs');
select test.pf_qui('a8');
select test.doit_echouer('select public.suivi_marquer_jour(current_date + 1, ''libre'')', 'relié');
select test.doit_echouer('select * from public.suivi_disponibilites', 'permission');

-- ===== 2. Marquer, changer, effacer =====
select test.pf_qui('a7');
select test.doit_echouer('select public.suivi_marquer_jour(current_date - 2, ''libre'')', 'aujourd');
select test.doit_echouer('select public.suivi_marquer_jour(current_date + 900, ''libre'')', 'deux ans');
select test.doit_echouer('select public.suivi_marquer_jour(current_date + 1, ''absent'')', 'Libre');
select public.suivi_marquer_jour(current_date + 20, 'libre'), public.suivi_marquer_jour(current_date + 23, 'libre'), public.suivi_marquer_jour(current_date + 23, 'reserve'), public.suivi_marquer_jour(current_date + 24, 'libre');
select public.suivi_marquer_jour(current_date + 24, null);
select test.verifier(public.suivi_mes_jours() = jsonb_build_object(current_setting('test.j20'), 'libre', current_setting('test.j23'), 'reserve'), 'marqué, changé, effacé');
select test.pf_qui('a8');
select test.verifier(public.suivi_mes_jours() = '{}'::jsonb, 'un autre compte ne voit rien');

-- ===== 3. Console =====
select test.doit_echouer('select public.suivi_admin_formateurs_du_jour(gen_random_uuid())', 'administration');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
select test.verifier(test.dj('pf-s4', 'pf-1') = '{"etat":"reserve","occupe":false}'::jsonb, 'jour réservé visible');
select test.verifier(test.dj('pf-s1', 'pf-1') = '{"etat":"libre","occupe":false}'::jsonb, 'la séance elle-même ne compte pas');
select test.verifier(test.dj('pf-s4', 'pf-2') is null, 'rien à signaler : absent');
reset role;
update public.suivi_seances set debut = (select debut from public.suivi_seances where notion_id = 'pf-s4') where notion_id = 'pf-s3';
set role authenticated;
select test.verifier((test.dj('pf-s4', 'pf-1')->>'occupe')::boolean, 'autre séance le même jour, même pré-réservée');
reset role;
update public.suivi_seances set statut_notion = 'Annulé' where notion_id = 'pf-s3';
update public.formateurs set actif = false where id = '00000000-0000-0000-0000-0000000000a7';
set role authenticated;
select test.verifier(test.dj('pf-s4', 'pf-1') is null, 'annulée et compte désactivé : plus rien');
reset role;
delete from public.formateurs where id = '00000000-0000-0000-0000-0000000000a7';
select test.verifier(not exists (select 1 from public.suivi_disponibilites), 'compte supprimé : jours effacés');
select test.pf_qui('');
