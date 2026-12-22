-- Suivi client : formateur de chaque séance et ses rappels. Noms fictifs (le dépôt est public).
-- S'exécute après 99c_suivi_contacts.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

create function test.f_seance(p_id text, p_jour date, p_formateurs jsonb, p_statut text default 'Confirmé') returns jsonb language sql as $$
  select jsonb_build_object('notion_id', p_id, 'titre', 'Séance ' || p_id, 'statut', p_statut, 'jour', p_jour,
    'heure_debut', '09:00', 'heure_fin', '12:00', 'lieu', 'Rue de l''Exemple 9', 'modalite', 'presentiel',
    'organismes', jsonb_build_array('org-f'), 'contacts', jsonb_build_array('ct-f')) ||
    case when p_formateurs is null then '{}'::jsonb else jsonb_build_object('formateurs', p_formateurs) end $$;
create function test.f_importer(p_formateurs jsonb, variadic p_seances jsonb[]) returns void language sql as $$
  select public.suivi_importer(jsonb_build_object('complet', false,
    'organismes', '[{"notion_id":"org-f","nom":"Organisme sans emails"}]'::jsonb,
    'contacts', '[{"notion_id":"ct-f","nom":"Contact F","email":"contact-f@exemple.be"}]'::jsonb,
    'formateurs', p_formateurs, 'seances', to_jsonb(p_seances))) $$;
create function test.f_emails(p_seance text) returns text language sql stable as $$
  select coalesce(string_agg(e.type || '/' || f.notion_id || '/' || e.statut, ' ' order by e.type, f.notion_id), '')
  from public.suivi_emails e join public.suivi_formateurs f on f.id = e.formateur_id
  join public.suivi_seances s on s.id = any (e.seance_ids) where s.notion_id = p_seance $$;
create function test.f_admin(p_actif boolean) returns void language sql as $$
  select set_config('request.jwt.claim.sub', case when p_actif then (select id::text from public.formateurs where est_admin and actif limit 1) else '' end, false) $$;

select set_config('test.fj', ((now() at time zone 'Europe/Brussels')::date)::text, false);
select set_config('test.f_liste', '[{"notion_id":"f-1","nom":"Dominique Formateur","email":"Dominique@Exemple.be"},{"notion_id":"f-2","nom":"Charlie Formateur","email":"charlie@exemple.be"},{"notion_id":"f-3","nom":"Sans Adresse","email":null}]', false);

-- ===== 1. Import =====
select test.f_importer(current_setting('test.f_liste')::jsonb,
  test.f_seance('fs-5', current_setting('test.fj')::date + 5, '["f-1"]'),
  test.f_seance('fs-1', current_setting('test.fj')::date + 1, '["f-1"]'),
  test.f_seance('fs-20', current_setting('test.fj')::date + 20, '["f-1","f-2"]'),
  test.f_seance('fs-res', current_setting('test.fj')::date + 5, '["f-1"]', 'Pre-booking'));
update public.suivi_organismes set suivi_client = false, mode_email = 'jamais' where notion_id = 'org-f';
select test.verifier((select email from public.suivi_formateurs where notion_id = 'f-1') = 'dominique@exemple.be', 'formateur importé, email en minuscules');
select test.verifier((select not bool_or(rappels) from public.suivi_formateurs), 'rappels éteints par défaut');
select test.verifier((select cardinality(formateur_ids) from public.suivi_seances where notion_id = 'fs-20') = 2, 'deux formateurs sur une séance');
select public.suivi_preparer_emails();
select test.verifier(test.f_emails('fs-5') = '', 'rappels éteints : rien de préparé');

-- Base « Formateurs » illisible : on garde ce qu'on sait.
select test.f_importer('null'::jsonb, test.f_seance('fs-5', current_setting('test.fj')::date + 5, null));
select test.verifier((select cardinality(formateur_ids) from public.suivi_seances where notion_id = 'fs-5') = 1
  and not (select absent_de_notion from public.suivi_formateurs where notion_id = 'f-1'), 'base illisible : rien n''est effacé');

-- ===== 2. Activer les rappels =====
select test.f_admin(false);
do $$ begin
  perform public.suivi_admin_regler_formateur((select id from public.suivi_formateurs where notion_id = 'f-1'), true);
  raise exception 'ECHEC';
exception when insufficient_privilege then null; end $$;
select test.f_admin(true);
do $$ begin
  perform public.suivi_admin_regler_formateur((select id from public.suivi_formateurs where notion_id = 'f-3'), true);
  raise exception 'ECHEC';
exception when invalid_parameter_value then null; end $$;
select public.suivi_admin_regler_formateur((select id from public.suivi_formateurs where notion_id = 'f-1'), true);

-- ===== 3. Préparation : organisme « Jamais », sans page client =====
select public.suivi_preparer_emails();
-- À 5 jours : premier rappel, sauf si le week-end avance déjà le second.
select test.verifier(test.f_emails('fs-5') = case when public.suivi_jour_rappel(current_setting('test.fj')::date + 5, 2) > current_setting('test.fj')::date
  then 'formateur_j7/f-1/programme' else 'formateur_j2/f-1/programme' end, 'attribué tard : rappel préparé quand même');
select test.verifier(test.f_emails('fs-1') = 'formateur_j2/f-1/programme', 'veille : rappel J-2 seulement');
select test.verifier(test.f_emails('fs-20') = '', 'dans 20 jours : rien');
select test.verifier(test.f_emails('fs-res') = '', 'pas confirmée : rien');
select test.verifier(not exists (select 1 from public.suivi_emails e join public.suivi_contacts c on c.id = e.contact_id where c.notion_id = 'ct-f'), 'organisme « Jamais » : le client ne reçoit rien');
select test.verifier((public.suivi_preparer_emails()->>'prepares')::int = 0, 'deuxième passage : pas de doublon');
select test.verifier((select public.suivi_email_donnees(e.id)->'destinataire'->>'email' = 'dominique@exemple.be' and public.suivi_email_donnees(e.id)->'bloque' = 'null'::jsonb
  from public.suivi_emails e join public.suivi_seances s on s.id = any (e.seance_ids) where s.notion_id = 'fs-1' and e.formateur_id is not null), 'destinataire = le formateur, rien ne bloque');
select test.verifier(public.suivi_admin_emails()->'a_envoyer' @> '[{"contact":"Dominique Formateur","type":"formateur_j2"}]', 'visible dans la console');

-- ===== 4. Changement de formateur, retour, envoi, nouvelle date, annulation =====
select public.suivi_admin_regler_formateur((select id from public.suivi_formateurs where notion_id = 'f-2'), true);
select test.f_importer(current_setting('test.f_liste')::jsonb, test.f_seance('fs-1', current_setting('test.fj')::date + 1, '["f-2"]'));
select test.verifier((select public.suivi_email_blocage(e) like '%changé de formateur%' from public.suivi_emails e
  join public.suivi_seances s on s.id = any (e.seance_ids) where s.notion_id = 'fs-1' and e.formateur_id is not null), 'ancien formateur : envoi bloqué même avant le ménage');
select public.suivi_preparer_emails();
select test.verifier(test.f_emails('fs-1') = 'formateur_j2/f-2/programme', 'le rappel suit le nouveau formateur');
select test.f_importer(current_setting('test.f_liste')::jsonb, test.f_seance('fs-1', current_setting('test.fj')::date + 1, '["f-1"]'));
select public.suivi_preparer_emails();
select test.verifier(test.f_emails('fs-1') = 'formateur_j2/f-1/programme', 'retour au premier : rappel préparé à nouveau');
update public.suivi_emails set statut = 'envoye', envoye_le = now() where formateur_id is not null and type = 'formateur_j2'
  and seance_ids @> array[(select id from public.suivi_seances where notion_id = 'fs-1')];
select public.suivi_preparer_emails();
select test.verifier(test.f_emails('fs-1') = 'formateur_j2/f-1/envoye', 'déjà envoyé : pas de deuxième envoi');

select test.f_importer(current_setting('test.f_liste')::jsonb, test.f_seance('fs-5', current_setting('test.fj')::date + 5, '["f-1"]', 'Annulé'));
select public.suivi_preparer_emails();
select test.verifier(test.f_emails('fs-5') = '', 'annulée : le rappel en attente disparaît');
select test.f_importer(current_setting('test.f_liste')::jsonb, test.f_seance('fs-5', current_setting('test.fj')::date + 5, '["f-1"]'));
select public.suivi_preparer_emails();
select test.verifier(test.f_emails('fs-5') like 'formateur_j%/f-1/programme', 'confirmée à nouveau : rappel préparé à nouveau');
select test.f_importer(current_setting('test.f_liste')::jsonb, test.f_seance('fs-5', current_setting('test.fj')::date + 30, '["f-1"]'));
select public.suivi_preparer_emails();
select test.verifier(test.f_emails('fs-5') = '', 'déplacée plus loin : l''ancien rappel disparaît');

-- ===== 5. Console =====
select test.verifier(public.suivi_admin_tableau()->'formateurs' @> '[{"nom":"Dominique Formateur","rappels":true},{"nom":"Sans Adresse","rappels":false}]', 'liste des formateurs');
select test.verifier(public.suivi_admin_seances((select id from public.suivi_organismes where notion_id = 'org-f')) @> '[{"titre":"Séance fs-20","formateurs":[{"nom":"Charlie Formateur"},{"nom":"Dominique Formateur"}]}]', 'formateurs de chaque séance');
select test.verifier(public.suivi_admin_formateur_cible((select id from public.suivi_seances where notion_id = 'fs-5'), (select id from public.suivi_formateurs where notion_id = 'f-2'))
  = '{"seance":"fs-5","formateur":"f-2"}', 'commande visée par un changement');
select test.verifier(public.suivi_admin_formateur_cible((select id from public.suivi_seances where notion_id = 'fs-5'))->'formateur' = 'null'::jsonb, 'aucun formateur : accepté');
select test.verifier(public.suivi_page_contact((select id from public.suivi_contacts where notion_id = 'ct-f'))::text not like '%Formateur%', 'le client ne voit jamais le formateur');

-- ===== 6. Fiche retirée de Notion, droits =====
select test.f_importer((current_setting('test.f_liste')::jsonb) - 2, test.f_seance('fs-1', current_setting('test.fj')::date + 1, '["f-1"]'));
select test.verifier(not exists (select 1 from public.suivi_formateurs where notion_id = 'f-3'), 'fiche supprimée et inutilisée : effacée');
select test.verifier(not has_function_privilege('authenticated', 'public.suivi_preparer_emails()', 'execute')
  and not has_function_privilege('authenticated', 'public.suivi_importer(jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'public.suivi_email_donnees(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'public.suivi_rappels_formateurs()', 'execute')
  and not has_function_privilege('anon', 'public.suivi_admin_regler_formateur(uuid, boolean)', 'execute')
  and not has_table_privilege('authenticated', 'public.suivi_formateurs', 'select'), 'droits : rien d''ouvert');
select test.f_admin(false);
