-- Suivi client : le responsable d'un organisme change (coupure, remplaçant, participants, synchro, purge).
-- Noms fictifs uniquement. S'exécute après 99l_suivi_emails_participants.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

-- p_apres : contacts de la séance à venir. p_email : adresse écrite dans la fiche « ct-ancien ».
create function test.re_importer(p_apres jsonb, p_email text default 'ancien@exemple.be', p_passee jsonb default '["ct-ancien"]') returns void language sql as $$
  select public.suivi_importer(jsonb_build_object('complet', false,
    'organismes', jsonb_build_array(jsonb_build_object('notion_id', 'org-re', 'nom', 'Organisme Relais')),
    'contacts', jsonb_build_array(
      jsonb_build_object('notion_id', 'ct-ancien', 'nom', 'Dominique Ancien', 'email', p_email),
      jsonb_build_object('notion_id', 'ct-double', 'nom', 'D. Ancien', 'email', 'ancien@exemple.be'),
      jsonb_build_object('notion_id', 'ct-nouveau', 'nom', 'Sacha Nouveau', 'email', 'sacha@exemple.be')),
    'seances', jsonb_build_array(
      jsonb_build_object('notion_id', 're-1', 'titre', 'Donnée', 'statut', 'Confirmé', 'jour', (current_date + 5)::text, 'heure_debut', '09:00', 'heure_fin', '12:00', 'lieu', 'Rue du Test 1', 'organismes', jsonb_build_array('org-re'), 'contacts', p_passee),
      jsonb_build_object('notion_id', 're-2', 'titre', 'À venir', 'statut', 'Confirmé', 'jour', (current_date + 40)::text, 'heure_debut', '09:00', 'heure_fin', '12:00', 'lieu', 'Rue du Test 1', 'organismes', jsonb_build_array('org-re'), 'contacts', p_apres))))
$$;
create function test.re_acces(p text) returns boolean language sql security definer as $$ select exists (select 1 from public.suivi_organismes_du_contact(test.c(p))) $$;
create function test.re_admin(p_oui boolean default true) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_oui then '00000000-0000-0000-0000-00000000000f' else '' end, false) $$;
create function test.re_connecter(p_contact text, p_jeton text) returns void language sql as $$
  insert into public.suivi_connexions (contact_id, jeton_hash) values (test.c(p_contact), public.suivi_empreinte(p_jeton)) $$;

select test.re_importer('["ct-ancien"]');
update public.suivi_seances set debut = now() - interval '40 days', fin = now() - interval '40 days' + interval '3 hours' where notion_id = 're-1';
update public.suivi_organismes set inscriptions = true where notion_id = 'org-re';
select test.re_connecter('ct-ancien', 'cnx-re');
create table test.re (nom text primary key, jeton text);
insert into test.re select 'agenda', public.suivi_creer_agenda('cnx-re', 'google');
insert into test.re select 'lien', public.suivi_demander_lien('ancien@exemple.be')->>'jeton';
select public.suivi_participants_client('cnx-re', test.s('re-2'), 'ajouter', '{"personnes":[{"prenom":"Noa","nom":"Inscrit","email":"noa@exemple.be"}]}');
select public.suivi_preparer_emails();
select test.verifier((select count(*) from public.suivi_emails where contact_id = test.c('ct-ancien') and statut = 'a_valider') > 0, 'un email attend pour l''ancien responsable');

-- ===== 1. « Retirer » d'une séance ne suffit pas : une séance passée garde l'accès =====
select test.re_importer('[]');
select test.verifier(test.re_acces('ct-ancien') and jsonb_array_length(public.suivi_mon_suivi('cnx-re')#>'{organismes,0,seances}') = 2, 'retiré de la séance à venir : voit encore tout l''organisme');
select test.re_importer('["ct-ancien"]');

-- ===== 2. « Couper l'accès » : immédiat et partout =====
select test.re_admin();
set role authenticated;
select public.suivi_admin_regler_contact(test.c('ct-ancien'), false);
reset role;
select test.re_admin(false);
set role anon;
select test.doit_echouer('select public.suivi_mon_suivi(''cnx-re'')', 'expiré');
select test.doit_echouer('select public.suivi_mes_agendas(''cnx-re'')', 'expiré');
select test.doit_echouer(format('select public.suivi_participants_client(''cnx-re'', %L)', test.s('re-2')), 'expiré');
select test.doit_echouer(format('select public.suivi_participants_client(''cnx-re'', %L, ''ajouter'', ''{"personnes":[{"prenom":"X","nom":"Y"}]}'')', test.s('re-2')), 'expiré');
reset role;
select test.doit_echouer(format('select public.suivi_ouvrir_acces(%L)', (select jeton from test.re where nom = 'lien')), 'plus valable');
select test.doit_echouer(format('select public.suivi_ouvrir_lien(%L)', (select jeton from test.re where nom = 'lien')), 'plus valable');
select test.verifier(public.suivi_demander_lien('ancien@exemple.be') is null, 'plus de nouveau lien');
select test.verifier(public.suivi_agenda_flux((select jeton from test.re where nom = 'agenda')) = '[]'::jsonb, 'agenda vidé');
select test.verifier(not exists (select 1 from public.suivi_emails where contact_id = test.c('ct-ancien') and statut in ('a_valider', 'programme')), 'ses emails en attente sont effacés');
select public.suivi_preparer_emails();
select test.verifier(not exists (select 1 from public.suivi_emails where contact_id = test.c('ct-ancien') and statut in ('a_valider', 'programme')), 'et plus aucun n''est préparé');
select test.verifier('contact_manquant' = any (public.suivi_alertes((select s from public.suivi_seances s where notion_id = 're-2'))), 'séance sans personne à prévenir : signalée');

-- ===== 3. Notion ne rend pas l'accès =====
select test.re_importer('["ct-ancien"]');
select test.verifier(not test.re_acces('ct-ancien'), 'synchro : toujours coupé');
select test.re_importer('["ct-ancien", "ct-double"]');
select test.verifier(not test.re_acces('ct-double') and public.suivi_demander_lien('ancien@exemple.be') is null, 'autre fiche, même adresse : coupée aussi');
select test.re_importer('[]', p_passee => '[]');
select public.suivi_purger();
select test.re_importer('["ct-ancien"]', p_passee => '[]');
select test.verifier(not test.re_acces('ct-ancien'), 'retiré partout, purge de la nuit, puis remis par erreur : toujours coupé');

-- ===== 4. Le remplaçant : rien n'est perdu =====
select test.re_importer('["ct-ancien", "ct-nouveau"]');
select test.re_connecter('ct-nouveau', 'cnx-sacha');
select test.verifier(public.suivi_participants_client('cnx-sacha', test.s('re-2'))#>>'{inscrits,0,nom}' = 'Inscrit', 'il retrouve les participants déjà encodés');
select test.verifier(jsonb_array_length(public.suivi_mon_suivi('cnx-sacha')#>'{organismes,0,seances}') = 2, 'et les séances passées');
select public.suivi_preparer_emails();
select test.verifier(exists (select 1 from public.suivi_emails where contact_id = test.c('ct-nouveau') and type = 'confirmation'), 'il reçoit la confirmation');
select test.verifier(not 'contact_manquant' = any (public.suivi_alertes((select s from public.suivi_seances s where notion_id = 're-2'))), 'séance à nouveau complète');
insert into public.suivi_emails (cle, type, organisme_id, seance_ids, statut, envoyer_apres)
values ('re-participants', 'participant_j2', test.o('org-re'), array[test.s('re-2')], 'a_valider', now());
select test.verifier(public.suivi_email_participants((select id from public.suivi_emails where cle = 're-participants'))->>'repondre_a' = 'sacha@exemple.be', 'les participants lui répondent, même si l''ancien reste premier dans Notion');
delete from public.suivi_emails where cle = 're-participants';

-- ===== 5. Rendre l'accès, puis changer l'adresse dans la fiche =====
select test.re_admin();
set role authenticated;
select public.suivi_admin_regler_contact(test.c('ct-ancien'), true);
reset role;
select test.re_admin(false);
select test.verifier(test.re_acces('ct-ancien') and not (select acces_coupe from public.suivi_contacts where notion_id = 'ct-double'), 'rendu, pour toutes ses fiches');
select test.doit_echouer('select public.suivi_mon_suivi(''cnx-re'')', 'expiré');
delete from public.suivi_demandes_lien where email = 'ancien@exemple.be';
select test.re_connecter('ct-ancien', 'cnx-re2');
insert into test.re select 'lien2', public.suivi_demander_lien('ancien@exemple.be')->>'jeton';
select test.re_importer('["ct-ancien"]');
select test.verifier(public.suivi_mon_suivi('cnx-re2') is not null, 'synchro sans changement : il reste connecté');
select test.re_importer('["ct-ancien"]', 'successeur@exemple.be');
select test.doit_echouer('select public.suivi_mon_suivi(''cnx-re2'')', 'expiré');
select test.doit_echouer(format('select public.suivi_ouvrir_acces(%L)', (select jeton from test.re where nom = 'lien2')), 'plus valable');
select test.verifier(public.suivi_demander_lien('successeur@exemple.be') is not null, 'la nouvelle adresse peut se connecter');

-- ===== 6. Droits =====
set role anon;
select test.doit_echouer('select public.suivi_fermer_acces(test.c(''ct-ancien''))', 'permission');
select test.doit_echouer('select public.suivi_admin_regler_contact(test.c(''ct-ancien''), false)', 'permission');
reset role;
select 'Changement de responsable : tests passés.';
