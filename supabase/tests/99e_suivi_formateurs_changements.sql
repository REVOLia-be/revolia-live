-- Suivi client : prévenir le formateur d'une annulation ou d'un déplacement après un rappel.
-- Noms fictifs (le dépôt est public). S'exécute après 99d_suivi_formateurs.sql (mêmes outils test.f_*).
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

select set_config('test.fj', ((now() at time zone 'Europe/Brussels')::date)::text, false);
select set_config('test.f_liste', '[{"notion_id":"f-1","nom":"Dominique Formateur","email":"Dominique@Exemple.be"},{"notion_id":"f-2","nom":"Charlie Formateur","email":"charlie@exemple.be"},{"notion_id":"f-3","nom":"Sans Adresse","email":null}]', false);

-- Séance « g » du formateur f-1, avec la date, le statut et l'heure voulus.
create function test.g(p_jours int, p_statut text default 'Confirmé', p_plus jsonb default '{}', p_formateur text default 'f-1') returns void language sql as $$
  select test.f_importer(current_setting('test.f_liste')::jsonb,
    test.f_seance('g', current_setting('test.fj')::date + p_jours, jsonb_build_array(p_formateur), p_statut) || p_plus);
  select public.suivi_preparer_emails() $$;
-- Emails de « g » : ceux qui attendent, dans l'ordre alphabétique.
create function test.g_attente() returns text language sql stable as $$
  select coalesce(string_agg(e.type, ' ' order by e.type), '') from public.suivi_emails e join public.suivi_seances s on s.id = e.seance_ids[1]
  where s.notion_id = 'g' and e.formateur_id is not null and e.statut in ('a_valider', 'programme') $$;
-- Envoi réel simulé : réservation puis résultat, comme la fonction Edge.
create function test.g_envoyer() returns void language plpgsql as $$
declare v uuid;
begin
  select e.id into strict v from public.suivi_emails e join public.suivi_seances s on s.id = e.seance_ids[1]
    where s.notion_id = 'g' and e.formateur_id is not null and e.statut = 'programme';
  perform public.suivi_emails_reserver(array[v]);
  if public.suivi_email_donnees(v)->>'bloque' is not null then raise exception 'bloqué : %', public.suivi_email_donnees(v)->>'bloque'; end if;
  perform public.suivi_email_resultat(v, true, 'r', null, 'dominique@exemple.be');
  -- Heure exacte de chaque envoi, pour garder l'ordre.
  update public.suivi_emails set envoye_le = clock_timestamp() where id = v;
end $$;
create function test.g_details(p_type text) returns jsonb language sql stable as $$
  select e.details from public.suivi_emails e join public.suivi_seances s on s.id = e.seance_ids[1]
  where s.notion_id = 'g' and e.type = p_type order by e.cree_le desc, e.envoye_le desc nulls first limit 1 $$;

-- ===== 1. Rien tant qu'aucun rappel n'est parti =====
select test.g(1);
select test.verifier(test.g_attente() = 'formateur_j2', 'rappel préparé');
select test.g(1, 'Annulé');
select test.verifier(test.g_attente() = '', 'annulée avant tout rappel : rien');
select test.g(1);

-- ===== 2. Déplacée après le rappel =====
select test.g_envoyer();
select public.suivi_preparer_emails();
select test.verifier(test.g_attente() = '', 'rappel parti, rien n''a changé : rien');
select test.g(1, 'Confirmé', '{"participants_prevus":9,"numero_po":"X"}');
select test.verifier(test.g_attente() = '', 'participants ou bon de commande : pas d''annonce');
select test.g(3);
select test.verifier(test.g_attente() = 'formateur_modification', 'déplacée : une annonce, sans rappel en double');
select test.verifier((select envoyer_apres > now() + interval '29 minutes' and statut = 'programme' from public.suivi_emails where type = 'formateur_modification' and statut = 'programme'), 'part seule après 30 minutes');
select test.verifier((test.g_details('formateur_modification')->'avant'->>'debut')::timestamptz < (test.g_details('formateur_modification')->'apres'->>'debut')::timestamptz, 'avant et après');
select test.g(1);
select test.verifier(test.g_attente() = '', 'remise comme avant : l''annonce disparaît');
select test.g(3);
select test.g(1, 'Confirmé', '{"heure_debut":"13:00","heure_fin":"16:00"}');
select test.verifier(test.g_attente() = 'formateur_modification' and (select count(*) from public.suivi_emails where type = 'formateur_modification') = 1, 'encore modifiée avant l''envoi : une seule annonce, à jour');
select test.g_envoyer();
select public.suivi_preparer_emails();
select test.verifier(test.g_attente() = '', 'annonce partie : pas de répétition ni de rappel en double');
select test.g(1, 'Confirmé', '{"heure_debut":"13:00","heure_fin":"16:00","lieu":"Rue Nouvelle 1"}');
select test.verifier(test.g_attente() = 'formateur_modification', 'nouveau lieu : annoncé');
select test.g(1, 'Confirmé', '{"heure_debut":"13:00","heure_fin":"16:00","lieu":"Rue Nouvelle 1"}', 'f-2');
select test.verifier((select count(*) from public.suivi_emails e join public.suivi_seances s on s.id = e.seance_ids[1]
  where s.notion_id = 'g' and e.type = 'formateur_modification' and e.statut = 'programme') = 0, 'autre formateur : pas d''annonce');
select test.g(1, 'Confirmé', '{"heure_debut":"13:00","heure_fin":"16:00","lieu":"Rue Nouvelle 1"}');
select test.g_envoyer();

-- ===== 3. Annulée, puis finalement maintenue =====
select test.g(1, 'Annulé', '{"heure_debut":"13:00","heure_fin":"16:00","lieu":"Rue Nouvelle 1"}');
select test.verifier(test.g_attente() = 'formateur_annulation', 'annulée : annoncée');
select public.suivi_preparer_emails();
select test.verifier(test.g_attente() = 'formateur_annulation', 'toujours là au passage suivant');
select test.g_envoyer();
select test.g(5, 'Annulé');
select test.verifier(test.g_attente() = '', 'déjà annoncée : rien de plus');
select test.g(1, 'Confirmé', '{"heure_debut":"13:00","heure_fin":"16:00","lieu":"Rue Nouvelle 1"}');
select test.verifier(test.g_attente() = 'formateur_modification' and (test.g_details('formateur_modification')->'avant'->>'annulee')::boolean, 'finalement maintenue : annoncée');

-- ===== 4. Annonce écartée : le rappel de la nouvelle date reprend la main =====
select test.g_envoyer();
select test.g(2);
select test.f_admin(true);
select public.suivi_admin_decider_email((select id from public.suivi_emails where type = 'formateur_modification' and statut = 'programme'), false);
select public.suivi_preparer_emails();
select test.verifier(test.g_attente() in ('formateur_j2', 'formateur_j7'), 'annonce écartée : rappel préparé, annonce pas refaite');

-- ===== 5. Rappels coupés, client, droits =====
select test.g_envoyer();
select test.g(4);
select test.verifier(test.g_attente() = 'formateur_modification', 'nouveau changement après ce rappel');
select public.suivi_admin_regler_formateur((select id from public.suivi_formateurs where notion_id = 'f-1'), false);
select public.suivi_preparer_emails();
select test.verifier(test.g_attente() = '', 'rappels coupés : plus d''annonce');
select test.verifier(not exists (select 1 from public.suivi_emails e join public.suivi_contacts c on c.id = e.contact_id where c.notion_id = 'ct-f'), 'organisme « Jamais » : le client ne reçoit rien');
select test.verifier(not has_function_privilege('authenticated', 'public.suivi_changements_formateurs()', 'execute')
  and not has_function_privilege('authenticated', 'public.suivi_dernieres_annonces()', 'execute')
  and not has_function_privilege('authenticated', 'public.suivi_preparer_emails_clients()', 'execute')
  and not has_function_privilege('authenticated', 'public.suivi_email_resultat(uuid, boolean, text, text, text, boolean)', 'execute'), 'droits : rien d''ouvert');
select test.f_admin(false);
