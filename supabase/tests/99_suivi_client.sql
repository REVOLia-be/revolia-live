-- Suivi client : import depuis Notion, journal, accès par email, administration, purge.
-- Noms fictifs uniquement (le dépôt est public).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

-- Dates relatives : demain, dans 10 jours, hier (heure belge).
select set_config('test.demain', ((now() at time zone 'Europe/Brussels')::date + 1)::text, false);
select set_config('test.j10', ((now() at time zone 'Europe/Brussels')::date + 10)::text, false);
select set_config('test.hier', ((now() at time zone 'Europe/Brussels')::date - 1)::text, false);
select set_config('test.depuis', ((now() at time zone 'Europe/Brussels')::date - 30)::text, false);

create function test.import(p jsonb) returns jsonb language sql as $$ select public.suivi_importer(p) $$;
create function test.seance(p_notion text) returns public.suivi_seances language sql stable as
  $$ select * from public.suivi_seances where notion_id = p_notion $$;

-- ===== 1. Premier import =====
select test.verifier((test.import(jsonb_build_object(
  'complet', true, 'depuis', current_setting('test.depuis'),
  'organismes', jsonb_build_array(
    jsonb_build_object('notion_id', 'org-a', 'nom', 'Organisme A'),
    jsonb_build_object('notion_id', 'org-b', 'nom', 'Organisme B')),
  'contacts', jsonb_build_array(jsonb_build_object('notion_id', 'ct-1', 'nom', 'Alex Martin', 'email', ' Alex@Exemple.BE ')),
  'sequences', jsonb_build_array(jsonb_build_object('notion_id', 'sq-1', 'titre', 'Parcours IA en 2 jours')),
  'seances', jsonb_build_array(
    -- Confirmée, jour + heures belges, séquence, contact
    jsonb_build_object('notion_id', 'c-1', 'titre', 'Jour 1', 'statut', 'Confirmé', 'jour', current_setting('test.demain'),
      'heure_debut', '09:00', 'heure_fin', '17:00', 'lieu', 'Rue de l''Exemple 1, Namur', 'modalite', 'presentiel',
      'participants_prevus', 12, 'numero_po', 'PO-1', 'inscriptions_par', 'client',
      'organismes', jsonb_build_array('org-a'), 'contact', 'ct-1', 'sequence', 'sq-1'),
    -- Pré-réservation : invisible pour le client
    jsonb_build_object('notion_id', 'c-2', 'titre', 'Jour 2', 'statut', 'Pre-booking', 'jour', current_setting('test.j10'),
      'organismes', jsonb_build_array('org-a'), 'sequence', 'sq-1'),
    -- En ligne, horodatage complet, facturée (le client voit « confirmée »)
    jsonb_build_object('notion_id', 'c-3', 'titre', 'Atelier en ligne', 'statut', 'Facturé',
      'debut', current_setting('test.j10') || 'T08:00:00Z', 'fin', current_setting('test.j10') || 'T11:00:00Z',
      'lieu', 'https://zoom.exemple/secret', 'modalite', 'en_ligne', 'organismes', jsonb_build_array('org-a')),
    -- Passée et inconnue : ignorée (pas d'historique)
    jsonb_build_object('notion_id', 'c-4', 'titre', 'Passé', 'statut', 'Confirmé', 'jour', current_setting('test.hier'),
      'organismes', jsonb_build_array('org-a')),
    -- Deux organismes reliés : ambigu
    jsonb_build_object('notion_id', 'c-5', 'titre', 'Ambiguë', 'statut', 'Confirmé', 'jour', current_setting('test.j10'),
      'lieu', 'à confirmer', 'organismes', jsonb_build_array('org-a', 'org-b'))
  )))->>'seances')::int = 4, 'import : 4 séances lues (la séance passée est ignorée)');

select test.verifier((test.seance('c-4')).id is null, 'pas d''import du passé');
select test.verifier(((test.seance('c-1')).debut at time zone 'Europe/Brussels')::time = '09:00', 'heure belge respectée');
select test.verifier(not (test.seance('c-1')).horaire_a_confirmer, 'horaire connu');
select test.verifier((test.seance('c-2')).horaire_a_confirmer, 'jour seul : horaire à confirmer');
select test.verifier((select email = 'alex@exemple.be' from public.suivi_contacts where notion_id = 'ct-1'), 'email normalisé');
select test.verifier((test.seance('c-5')).organisme_id is null and (test.seance('c-5')).organisme_ambigu, 'deux organismes : ambigu, aucun choisi');
select test.verifier((select count(*) from public.suivi_journal where type = 'confirmee') = 3, 'journal : 3 confirmations (c-1, c-3, c-5)');
select test.verifier(public.suivi_statut_client(test.seance('c-2')) is null, 'pré-réservation invisible');
select test.verifier(public.suivi_statut_client(test.seance('c-3')) = 'confirmee', 'facturé = confirmée pour le client');
select test.verifier(public.suivi_alertes(test.seance('c-1')) = '{}', 'c-1 : aucune alerte');
select test.verifier('organisme_a_verifier' = any (public.suivi_alertes(test.seance('c-5')))
                     and 'lieu_a_confirmer' = any (public.suivi_alertes(test.seance('c-5')))
                     and 'contact_manquant' = any (public.suivi_alertes(test.seance('c-5'))), 'c-5 : alertes organisme, lieu, contact');
select test.verifier(not ('lieu_a_confirmer' = any (public.suivi_alertes(test.seance('c-3')))), 'en ligne : pas d''alerte de lieu');

-- ===== 2. Second import : changements =====
select test.import(jsonb_build_object(
  'complet', true, 'depuis', current_setting('test.depuis'),
  'organismes', jsonb_build_array(jsonb_build_object('notion_id', 'org-a', 'nom', 'Organisme A')),
  'contacts', jsonb_build_array(jsonb_build_object('notion_id', 'ct-1', 'nom', 'Alex Martin', 'email', 'alex@exemple.be')),
  'sequences', jsonb_build_array(jsonb_build_object('notion_id', 'sq-1', 'titre', 'Parcours IA en 2 jours')),
  'seances', jsonb_build_array(
    -- Horaire modifié
    jsonb_build_object('notion_id', 'c-1', 'titre', 'Jour 1', 'statut', 'Confirmé', 'jour', current_setting('test.demain'),
      'heure_debut', '13:00', 'heure_fin', '17:00', 'lieu', 'Rue de l''Exemple 1, Namur', 'modalite', 'presentiel',
      'organismes', jsonb_build_array('org-a'), 'contact', 'ct-1', 'sequence', 'sq-1'),
    -- Confirmée à son tour
    jsonb_build_object('notion_id', 'c-2', 'titre', 'Jour 2', 'statut', 'Confirmé', 'jour', current_setting('test.j10'),
      'organismes', jsonb_build_array('org-a'), 'sequence', 'sq-1'),
    -- Annulée après confirmation
    jsonb_build_object('notion_id', 'c-3', 'titre', 'Atelier en ligne', 'statut', 'Annulé',
      'debut', current_setting('test.j10') || 'T08:00:00Z', 'modalite', 'en_ligne', 'organismes', jsonb_build_array('org-a'))
    -- c-5 a disparu de Notion
  )));
select test.verifier((select count(*) from public.suivi_journal where type = 'modifiee' and seance_id = (test.seance('c-1')).id) = 1, 'journal : horaire modifié');
select test.verifier((select count(*) from public.suivi_journal where type = 'confirmee' and seance_id = (test.seance('c-2')).id) = 1, 'journal : c-2 confirmée');
select test.verifier((select count(*) from public.suivi_journal where type = 'annulee' and seance_id = (test.seance('c-3')).id) = 1, 'journal : c-3 annulée');
select test.verifier(public.suivi_statut_client(test.seance('c-3')) = 'annulee', 'annulée après confirmation : visible comme annulée');
select test.verifier((test.seance('c-5')).absente_de_notion, 'disparue de Notion : masquée');
-- Un import identique n'ajoute rien au journal
select set_config('test.nbj', (select count(*) from public.suivi_journal)::text, false);
select test.import(jsonb_build_object('seances', jsonb_build_array(
    jsonb_build_object('notion_id', 'c-1', 'titre', 'Jour 1', 'statut', 'Confirmé', 'jour', current_setting('test.demain'),
      'heure_debut', '13:00', 'heure_fin', '17:00', 'lieu', 'Rue de l''Exemple 1, Namur', 'modalite', 'presentiel',
      'organismes', jsonb_build_array('org-a'), 'contact', 'ct-1', 'sequence', 'sq-1'))));
select test.verifier((select count(*) from public.suivi_journal)::text = current_setting('test.nbj'), 'import identique : journal inchangé');
select test.verifier((select count(*) from public.suivi_synchros where reussie) = 3, 'trois synchronisations notées');

-- ===== 3. Sécurité : personne ne lit les tables directement =====
set role anon;
select test.doit_echouer('select * from public.suivi_seances', 'permission');
select test.doit_echouer('select * from public.suivi_connexions', 'permission');
select test.doit_echouer('select public.suivi_importer(''{}''::jsonb)', 'permission');
select test.doit_echouer('select public.suivi_demander_lien(''alex@exemple.be'')', 'permission');
select test.doit_echouer('select public.suivi_admin_tableau()', 'permission');
reset role;

-- Formateur non admin : refusé
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
set role authenticated;
select test.doit_echouer('select * from public.suivi_organismes', 'permission');
select test.doit_echouer('select public.suivi_importer(''{}''::jsonb)', 'permission');
select test.doit_echouer('select public.suivi_demander_lien(''alex@exemple.be'')', 'permission');
select test.doit_echouer('select public.suivi_admin_tableau()', 'administration');
select test.doit_echouer('select public.suivi_admin_regler_contact(gen_random_uuid(), false)', 'administration');
reset role;

-- Les anciens liens permanents n'existent plus
select test.verifier(to_regprocedure('public.suivi_par_jeton(uuid)') is null, 'plus de lien permanent');

-- ===== 4. Administration =====
select set_config('test.org_a', (select id::text from public.suivi_organismes where notion_id = 'org-a'), false);
select set_config('test.ct', (select id::text from public.suivi_contacts where notion_id = 'ct-1'), false);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select test.verifier(jsonb_array_length(public.suivi_admin_tableau()->'organismes') = 1, 'tableau : un organisme avec séances');
select test.verifier(jsonb_array_length(public.suivi_admin_tableau()->'organismes'->0->'seances') = 3, 'tableau : 3 séances à venir (pré-réservations comprises)');
select test.verifier(public.suivi_admin_tableau()->'organismes'->0->'contacts'->0->>'email' = 'alex@exemple.be', 'tableau : la personne ayant accès');
select test.doit_echouer('select public.suivi_admin_regler_organisme(current_setting(''test.org_a'')::uuid, true, ''souvent'')', 'inconnu');
reset role;

-- ===== 5. Accès par email =====
-- Adresse inconnue ou mal écrite : rien (la fonction Edge répond la même chose au navigateur)
select test.verifier(public.suivi_demander_lien('inconnu@exemple.be') is null, 'adresse inconnue : pas de lien');
select test.verifier(public.suivi_demander_lien('pas une adresse') is null, 'adresse invalide : pas de lien');
-- Adresse validée (majuscules et espaces tolérés)
select set_config('test.lien', public.suivi_demander_lien('  ALEX@exemple.be ')->>'jeton', false);
select test.verifier(length(current_setting('test.lien')) = 64, 'adresse validée : un lien');
select test.verifier(not exists (select 1 from public.suivi_demandes_lien where jeton_hash = current_setting('test.lien')), 'jeton jamais stocké en clair');

set role anon;
select test.doit_echouer('select public.suivi_ouvrir_lien(''faux'')', 'plus valable');
select set_config('test.cnx', public.suivi_ouvrir_lien(current_setting('test.lien')), false);
-- Usage unique
select test.doit_echouer('select public.suivi_ouvrir_lien(current_setting(''test.lien''))', 'plus valable');
select set_config('test.page', public.suivi_mon_suivi(current_setting('test.cnx'))::text, false);
select test.doit_echouer('select public.suivi_mon_suivi(''faux'')', 'expiré');
reset role;
select test.verifier(current_setting('test.page')::jsonb->'organismes'->0->>'nom' = 'Organisme A', 'page : nom de l''organisme');
select test.verifier(jsonb_array_length(current_setting('test.page')::jsonb->'organismes'->0->'seances') = 3, 'page : c-1, c-2 confirmées + c-3 annulée');
select test.verifier(current_setting('test.page') not like '%zoom%', 'page : jamais le lien de connexion');
select test.verifier(current_setting('test.page') not ilike '%factur%', 'page : jamais le mot facturé');
select test.verifier((select bool_and(x ? 'statut') from jsonb_array_elements(current_setting('test.page')::jsonb->'organismes'->0->'seances') x), 'page : statut client présent');
select test.verifier((select derniere_visite_le is not null from public.suivi_connexions where jeton_hash = public.suivi_empreinte(current_setting('test.cnx'))), 'visite notée');

-- Lien expiré
select set_config('test.lien2', public.suivi_demander_lien('alex@exemple.be')->>'jeton', false);
update public.suivi_demandes_lien set expire_le = now() - interval '1 minute' where jeton_hash = public.suivi_empreinte(current_setting('test.lien2'));
set role anon;
select test.doit_echouer('select public.suivi_ouvrir_lien(current_setting(''test.lien2''))', 'plus valable');
reset role;
-- Trois demandes par heure au plus pour une adresse
select test.verifier(public.suivi_demander_lien('alex@exemple.be') is not null, '3e demande acceptée');
select test.verifier(public.suivi_demander_lien('alex@exemple.be') is null, '4e demande refusée');

-- Déconnexion de l'appareil
set role anon;
select public.suivi_se_deconnecter(current_setting('test.cnx'));
select test.doit_echouer('select public.suivi_mon_suivi(current_setting(''test.cnx''))', 'expiré');
reset role;

-- Accès coupé par l'administration : connexions fermées, plus de lien
delete from public.suivi_demandes_lien where true;
select set_config('test.lien3', public.suivi_demander_lien('alex@exemple.be')->>'jeton', false);
set role anon;
select set_config('test.cnx3', public.suivi_ouvrir_lien(current_setting('test.lien3')), false);
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select test.verifier((public.suivi_admin_tableau()->'organismes'->0->'contacts'->0->>'connexions_actives')::int = 1, 'console : une connexion active');
select public.suivi_admin_regler_contact(current_setting('test.ct')::uuid, false);
reset role;
set role anon;
select test.doit_echouer('select public.suivi_mon_suivi(current_setting(''test.cnx3''))', 'expiré');
reset role;
select test.verifier(public.suivi_demander_lien('alex@exemple.be') is null, 'accès coupé : pas de lien');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select public.suivi_admin_regler_contact(current_setting('test.ct')::uuid, true);
reset role;
select test.verifier(public.suivi_demander_lien('alex@exemple.be') is not null, 'accès rendu : lien possible');

-- Suivi client désactivé pour l'organisme : plus d'accès, emails forcés à « jamais »
select set_config('test.lien4', public.suivi_demander_lien('alex@exemple.be')->>'jeton', false);
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select public.suivi_admin_regler_organisme(current_setting('test.org_a')::uuid, false, 'automatique');
reset role;
select test.verifier((select mode_email = 'jamais' from public.suivi_organismes where notion_id = 'org-a'), 'pas de suivi : jamais d''email');
set role anon;
select test.doit_echouer('select public.suivi_ouvrir_lien(current_setting(''test.lien4''))', 'plus valable');
reset role;
delete from public.suivi_demandes_lien where true;
select test.verifier(public.suivi_demander_lien('alex@exemple.be') is null, 'organisme sans suivi : pas de lien');

-- ===== 6. Pont avec les sessions de quiz =====
select test.verifier(exists (select 1 from information_schema.columns where table_name = 'sessions' and column_name = 'seance_id'), 'sessions.seance_id existe');

-- ===== 7. Purge (5 ans) =====
update public.suivi_seances set debut = now() - interval '6 years', fin = now() - interval '6 years' where notion_id = 'c-1';
select public.suivi_purger();
select test.verifier((test.seance('c-1')).id is null, 'purge : séance de plus de 5 ans supprimée');
select test.verifier(not exists (select 1 from public.suivi_contacts where notion_id = 'ct-1'), 'purge : contact orphelin supprimé');
select test.verifier((test.seance('c-2')).id is not null, 'purge : séance récente gardée');
select test.verifier(not exists (select 1 from public.suivi_connexions c join public.suivi_contacts ct on ct.id = c.contact_id where ct.notion_id = 'ct-1'), 'purge : connexions du contact supprimé');
