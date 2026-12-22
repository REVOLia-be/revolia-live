-- Suivi client : abonnement agenda (création, contenu, arrêt, coupure, droits).
-- Noms fictifs uniquement. S'exécute après 99e_suivi_formateurs_changements.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

create function test.ag_importer(p_statut2 text default 'Confirmé', p_jour1 int default 20) returns void language sql as $$
  select public.suivi_importer(jsonb_build_object('complet', false,
    'organismes', jsonb_build_array(
      jsonb_build_object('notion_id', 'org-ag', 'nom', 'Organisme Agenda'),
      jsonb_build_object('notion_id', 'org-ag2', 'nom', 'Autre Organisme')),
    'contacts', jsonb_build_array(
      jsonb_build_object('notion_id', 'ct-ag', 'nom', 'Charlie Agenda', 'email', 'charlie@exemple.be'),
      jsonb_build_object('notion_id', 'ct-ag2', 'nom', 'Andrea Autre', 'email', 'andrea@exemple.be')),
    'seances', jsonb_build_array(
      jsonb_build_object('notion_id', 'ag-1', 'titre', 'Un', 'statut', 'Facturé', 'jour', (current_date + p_jour1)::text, 'heure_debut', '09:00', 'heure_fin', '12:00', 'lieu', 'Rue du Test 1', 'numero_po', 'PO-SECRET', 'organismes', jsonb_build_array('org-ag'), 'contacts', jsonb_build_array('ct-ag')),
      jsonb_build_object('notion_id', 'ag-2', 'titre', 'Deux', 'statut', p_statut2, 'jour', (current_date + 21)::text, 'lieu', 'https://zoom.exemple/secret', 'organismes', jsonb_build_array('org-ag'), 'contacts', '[]'::jsonb),
      jsonb_build_object('notion_id', 'ag-3', 'titre', 'Invisible', 'statut', 'Pre-booking', 'jour', (current_date + 22)::text, 'organismes', jsonb_build_array('org-ag'), 'contacts', '[]'::jsonb),
      jsonb_build_object('notion_id', 'ag-4', 'titre', 'Ailleurs', 'statut', 'Confirmé', 'jour', (current_date + 23)::text, 'organismes', jsonb_build_array('org-ag2'), 'contacts', jsonb_build_array('ct-ag2')))))
$$;
select test.ag_importer();
insert into public.suivi_connexions (contact_id, jeton_hash) values
  (test.c('ct-ag'), public.suivi_empreinte('cnx-ag')), (test.c('ct-ag2'), public.suivi_empreinte('cnx-ag2'));
create table test.ag (nom text primary key, jeton text);
grant all on test.ag to anon;

-- ===== 1. Création par la personne connectée =====
set role anon;
select test.doit_echouer('select public.suivi_creer_agenda(''inconnue'', ''google'')', 'expiré');
select test.doit_echouer('select public.suivi_creer_agenda(''cnx-ag'', ''pirate'')', 'Choisissez');
insert into test.ag select 'un', public.suivi_creer_agenda('cnx-ag', 'google');
select test.verifier((select jeton ~ '^[0-9a-f]{64}$' from test.ag where nom = 'un'), 'jeton de 64 caractères');
select test.verifier(jsonb_array_length(public.suivi_mes_agendas('cnx-ag')) = 1 and public.suivi_mes_agendas('cnx-ag')::text !~ 'jeton', 'liste, sans jeton');
select test.verifier(public.suivi_mes_agendas('cnx-ag2') = '[]'::jsonb, 'une autre personne ne voit rien');
select test.doit_echouer('select public.suivi_agenda_flux(''x'')', 'permission');
select test.doit_echouer('select * from public.suivi_agendas', 'permission');
reset role;
select test.verifier(not exists (select 1 from public.suivi_agendas a join test.ag t on a.jeton_hash = t.jeton), 'jeton jamais gardé en clair');

-- ===== 2. Contenu =====
create function test.flux(p text default 'un') returns jsonb language sql as $$ select public.suivi_agenda_flux((select jeton from test.ag where nom = p)) $$;
select test.verifier((select string_agg(x->>'titre', ',') from jsonb_array_elements(test.flux()) x) = 'Un,Deux', 'séances confirmées de ses organismes seulement');
select test.verifier(test.flux()::text !~* 'zoom|PO-SECRET|factur|charlie|organisme', 'ni lien de réunion, ni commande, ni nom');
select test.verifier((test.flux()->1->>'en_ligne')::boolean and (test.flux()->1->>'horaire_a_confirmer')::boolean, 'adresse de réunion : en ligne');
select test.verifier((select derniere_lecture_le is not null from public.suivi_agendas), 'lecture notée');
select test.verifier(public.suivi_agenda_flux('inconnu') is null and public.suivi_agenda_flux(null) is null, 'adresse inconnue');
create table test.ag_avant as select test.flux()->0 as s;
select test.ag_importer('Annulé', 25);
select test.verifier((test.flux()->1->>'debut') <> (select s->>'debut' from test.ag_avant)
  and (test.flux()->1->>'id') = (select s->>'id' from test.ag_avant), 'séance déplacée : même identifiant, nouvelle date');
select test.verifier((test.flux()->0->>'annulee')::boolean, 'annulée après confirmation : toujours là, annulée');

-- ===== 3. Arrêt, limite, 90 jours =====
set role anon;
select public.suivi_arreter_agenda('cnx-ag2', (public.suivi_mes_agendas('cnx-ag')->0->>'id')::uuid);
select test.verifier(jsonb_array_length(public.suivi_mes_agendas('cnx-ag')) = 1, 'on n''arrête pas l''agenda d''un autre');
select public.suivi_arreter_agenda('cnx-ag', (public.suivi_mes_agendas('cnx-ag')->0->>'id')::uuid);
select test.verifier(public.suivi_mes_agendas('cnx-ag') = '[]'::jsonb, 'arrêté');
insert into test.ag select 'n' || i, public.suivi_creer_agenda('cnx-ag', 'autre') from generate_series(1, 5) i;
select test.doit_echouer('select public.suivi_creer_agenda(''cnx-ag'', ''apple'')', 'déjà 5');
reset role;
select test.verifier(test.flux() = '[]'::jsonb, 'arrêté : planning vide');
update public.suivi_agendas set cree_le = now() - interval '91 days' where jeton_hash = (select public.suivi_empreinte(jeton) from test.ag where nom = 'n1');
select test.verifier(test.flux('n1') = '[]'::jsonb, 'jamais lu en 90 jours : éteint');
update public.suivi_agendas set cree_le = now() - interval '300 days', derniere_lecture_le = now() - interval '2 days' where jeton_hash = (select public.suivi_empreinte(jeton) from test.ag where nom = 'n2');
select test.verifier(jsonb_array_length(test.flux('n2')) = 2, 'ancien mais lu : continue');

-- ===== 4. Administration =====
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
set role authenticated;
select test.doit_echouer('select public.suivi_admin_arreter_agendas(test.c(''ct-ag''))', 'administration');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select test.verifier((select (c->>'agendas_actifs')::int from jsonb_array_elements(public.suivi_admin_tableau()->'organismes') o
  cross join jsonb_array_elements(o->'contacts') c where c->>'id' = test.c('ct-ag')::text) = 4, 'console : nombre d''agendas');
select public.suivi_admin_arreter_agendas(test.c('ct-ag'));
reset role;
select test.verifier(test.flux('n2') = '[]'::jsonb, 'arrêtés par la console');
insert into test.ag select 'z', public.suivi_creer_agenda('cnx-ag', 'apple');
select test.verifier(jsonb_array_length(test.flux('z')) = 2, 'la personne peut recommencer');
set role authenticated;
select public.suivi_admin_regler_contact(test.c('ct-ag'), false);
select public.suivi_admin_regler_contact(test.c('ct-ag'), true);
reset role;
select test.verifier(test.flux('z') = '[]'::jsonb, 'accès coupé puis rendu : l''ancienne adresse reste éteinte');

-- ===== 5. Purge =====
update public.suivi_agendas set arrete_le = now() - interval '91 days' where jeton_hash = (select public.suivi_empreinte(jeton) from test.ag where nom = 'z');
select test.verifier(public.suivi_purger_agendas() = 1 and test.flux('z') is null, 'purge : effacé 90 jours après l''arrêt');
select test.verifier(test.flux('n2') = '[]'::jsonb, 'purge : arrêt récent gardé');
select set_config('request.jwt.claim.sub', '', false);
