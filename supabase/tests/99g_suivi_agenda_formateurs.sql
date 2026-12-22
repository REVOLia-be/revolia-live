-- « Mon planning » du formateur et son abonnement agenda. Noms fictifs. S'exécute après 99f_suivi_agenda.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a7', 'Pat.Planning@Exemple.be'), ('00000000-0000-0000-0000-0000000000a8', 'sans.fiche@exemple.be');
insert into public.formateurs (id, email) values
  ('00000000-0000-0000-0000-0000000000a7', 'Pat.Planning@Exemple.be'), ('00000000-0000-0000-0000-0000000000a8', 'sans.fiche@exemple.be');
create function test.pf_qui(p text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p = '' then '' else '00000000-0000-0000-0000-0000000000' || p end, false) $$;
create function test.pf_importer(p_statut text default 'Confirmé', p_formateur text default 'pf-1') returns void language sql as $$
  select public.suivi_importer(jsonb_build_object('complet', false,
    'organismes', '[{"notion_id":"org-pf","nom":"Organisme Planning"}]'::jsonb, 'contacts', '[]'::jsonb,
    'formateurs', '[{"notion_id":"pf-1","nom":"Pat Planning","email":"pat.planning@exemple.be"},{"notion_id":"pf-2","nom":"Une Autre","email":"une.autre@exemple.be"}]'::jsonb,
    'seances', jsonb_build_array(
      jsonb_build_object('notion_id', 'pf-s1', 'titre', 'Un', 'statut', p_statut, 'jour', (current_date + 20)::text, 'heure_debut', '09:00', 'heure_fin', '12:00', 'lieu', 'Rue du Test 1', 'numero_po', 'PO-SECRET', 'organismes', '["org-pf"]'::jsonb, 'contacts', '[]'::jsonb, 'formateurs', '["pf-1","pf-2"]'::jsonb),
      jsonb_build_object('notion_id', 'pf-s2', 'titre', 'Deux', 'statut', 'Facturé', 'jour', (current_date + 21)::text, 'heure_debut', '09:00', 'heure_fin', '12:00', 'lieu', 'https://zoom.exemple/secret', 'organismes', '["org-pf"]'::jsonb, 'contacts', '[]'::jsonb, 'formateurs', jsonb_build_array(p_formateur)),
      jsonb_build_object('notion_id', 'pf-s3', 'titre', 'Reservation', 'statut', 'Pre-booking', 'jour', (current_date + 22)::text, 'organismes', '["org-pf"]'::jsonb, 'contacts', '[]'::jsonb, 'formateurs', '["pf-1"]'::jsonb),
      jsonb_build_object('notion_id', 'pf-s4', 'titre', 'Autrui', 'statut', 'Confirmé', 'jour', (current_date + 23)::text, 'organismes', '["org-pf"]'::jsonb, 'contacts', '[]'::jsonb, 'formateurs', '["pf-2"]'::jsonb)))) $$;
select test.pf_importer();
create table test.pf (nom text primary key, jeton text);
grant all on test.pf to authenticated;
create function test.pf_flux(p text) returns jsonb language sql as $$ select public.suivi_agenda_flux((select jeton from test.pf where nom = p)) $$;
create function test.pf_titres(p jsonb) returns text language sql as $$ select coalesce(string_agg(x->>'titre', ','), '') from jsonb_array_elements(p) x $$;

-- ===== 1. Droits =====
set role anon;
select test.doit_echouer('select public.suivi_mon_planning()', 'permission');
select test.doit_echouer('select public.suivi_formateur_creer_agenda(''google'')', 'permission');
reset role;
select test.pf_qui('');
set role authenticated;
select test.doit_echouer('select public.suivi_mon_planning()', 'formateurs');
select test.doit_echouer('select public.suivi_formateur_agendas()', 'formateurs');
select test.doit_echouer('select public.suivi_fiches_du_compte(''00000000-0000-0000-0000-0000000000a7'')', 'permission');

-- ===== 2. Planning =====
select test.pf_qui('a7');
select test.verifier((public.suivi_mon_planning()->>'relie')::boolean, 'relié par l''adresse, majuscules ignorées');
select test.verifier(test.pf_titres(public.suivi_mon_planning()->'seances') = 'Un,Deux', 'ses séances confirmées seulement');
select test.verifier(public.suivi_mon_planning()::text !~* 'zoom|PO-SECRET|factur|une autre', 'ni lien de réunion, ni commande, ni autre formateur');
select test.verifier(public.suivi_mon_planning()->'seances'->0->>'organisme' = 'Organisme Planning', 'organisme affiché');
select test.pf_qui('a8');
select test.verifier(not (public.suivi_mon_planning()->>'relie')::boolean and public.suivi_mon_planning()->'seances' = '[]'::jsonb, 'compte sans fiche : rien');
select test.doit_echouer('select public.suivi_formateur_creer_agenda(''google'')', 'relié');

-- ===== 3. Abonnement =====
select test.pf_qui('a7');
select test.doit_echouer('select public.suivi_formateur_creer_agenda(''pirate'')', 'Choisis');
insert into test.pf select 'un', public.suivi_formateur_creer_agenda('google');
select test.verifier(jsonb_array_length(public.suivi_formateur_agendas()) = 1 and public.suivi_formateur_agendas()::text !~ 'jeton', 'liste, sans jeton');
create temp table pf_id as select (public.suivi_formateur_agendas()->0->>'id')::uuid as id;
select test.pf_qui('a8');
select test.verifier(public.suivi_formateur_agendas() = '[]'::jsonb, 'un autre compte ne voit rien');
select public.suivi_formateur_arreter_agenda((select id from pf_id));
reset role;
select test.verifier(test.pf_titres(test.pf_flux('un')) = 'Un,Deux', 'flux : ses séances, pas arrêté par un autre compte');
select test.verifier((test.pf_flux('un')->0->>'formateur')::boolean and test.pf_flux('un')->0->>'organisme' = 'Organisme Planning', 'flux : marque formateur et organisme');
select test.verifier(test.pf_flux('un')::text !~* 'zoom|PO-SECRET|factur|pat|une autre' and (test.pf_flux('un')->1->>'en_ligne')::boolean, 'flux : rien de réservé');
select test.verifier(not exists (select 1 from public.suivi_agendas a cross join lateral jsonb_array_elements(coalesce(public.suivi_agenda_flux('inconnu'), '[]')) x), 'adresse inconnue');

-- Annulation : elle reste ; autre formateur : elle disparaît ; retour : elle revient.
select test.pf_importer('Annulé', 'pf-2');
select test.verifier(test.pf_titres(test.pf_flux('un')) = 'Un' and (test.pf_flux('un')->0->>'annulee')::boolean, 'annulée gardée, séance d''un autre retirée');
select test.pf_importer();

-- Compte désactivé, ou adresse changée dans Notion : planning vide.
update public.formateurs set actif = false where id = '00000000-0000-0000-0000-0000000000a7';
select test.verifier(test.pf_flux('un') = '[]'::jsonb, 'compte désactivé : planning vide');
set role authenticated;
select test.pf_qui('a7');
select test.doit_echouer('select public.suivi_mon_planning()', 'formateurs');
reset role;
update public.formateurs set actif = true where id = '00000000-0000-0000-0000-0000000000a7';
update public.suivi_formateurs set email = 'ailleurs@exemple.be' where notion_id = 'pf-1';
select test.verifier(test.pf_flux('un') = '[]'::jsonb, 'fiche déliée : planning vide');
select test.pf_importer();

-- Limite, arrêt, un seul propriétaire, compte supprimé.
set role authenticated;
insert into test.pf select 'n' || i, public.suivi_formateur_creer_agenda('autre') from generate_series(1, 4) i;
select test.doit_echouer('select public.suivi_formateur_creer_agenda(''apple'')', 'déjà 5');
select public.suivi_formateur_arreter_agenda((select id from pf_id));
select test.verifier(jsonb_array_length(public.suivi_formateur_agendas()) = 4, 'arrêté');
reset role;
select test.verifier(test.pf_flux('un') = '[]'::jsonb and jsonb_array_length(test.pf_flux('n1')) = 2, 'arrêt : celui-là seulement');
select test.doit_echouer('insert into public.suivi_agendas (type, jeton_hash) values (''autre'', ''sans-proprietaire'')', 'proprietaire');
delete from public.formateurs where id = '00000000-0000-0000-0000-0000000000a7';
select test.verifier(test.pf_flux('n1') is null, 'compte supprimé : adresse effacée');
select test.pf_qui('');
