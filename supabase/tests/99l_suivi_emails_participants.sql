-- Emails aux participants et liens de réunion (étape 3) : qui reçoit quoi, quand, et surtout ce qui ne part pas. Noms fictifs. Après 99k.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

-- « em-j2 » : une séance dont le J-2 est aujourd'hui (demain convient toujours) ; « em-j7 » : dont le J-7 est passé et pas le J-2.
create function test.em_jour(p_quoi text) returns int language sql stable as $$
  select case p_quoi when 'j2' then 1 else (select min(n) from generate_series(3, 9) n
    where public.suivi_jour_rappel((now() at time zone 'Europe/Brussels')::date + n, 2) > (now() at time zone 'Europe/Brussels')::date
      and public.suivi_jour_rappel((now() at time zone 'Europe/Brussels')::date + n, 7) = (now() at time zone 'Europe/Brussels')::date) end $$;
create function test.em_cmd(p_id text, p_jour int, p_x jsonb default '{}') returns jsonb language sql as $$
  select test.li_cmd(p_id, 'Séance ' || p_id, p_jour, 'li-o1', 'li-c1', 'li-f1') || p_x $$;
create function test.em(p_type text, p_seance text) returns public.suivi_emails language sql stable security definer as $$
  select e.* from public.suivi_emails e where e.type = 'participant_' || p_type and test.li_s(p_seance) = any (e.seance_ids) order by e.cree_le desc, (e.statut in ('a_valider', 'programme')) desc limit 1 $$;
create function test.em_qui(e public.suivi_emails) returns text language sql stable as $$ select coalesce(string_agg(prenom, ',' order by prenom), '') from public.suivi_destinataires(e) $$;
create function test.em_vieillir() returns void language sql as $$ update public.suivi_inscrits set ajoute_le = ajoute_le - interval '2 hours' where true;
  update public.suivi_organismes set emails_participants_depuis = emails_participants_depuis - interval '2 hours' where true $$;
create function test.em_mode(p text) returns void language plpgsql as $$ begin perform test.pf_qui('0f'); perform public.suivi_admin_regler_emails_participants((select id from public.suivi_organismes where notion_id = 'li-o1'), p); end $$;
-- Envoi fictif : réserve, note chaque personne (échec pour p_echec, adresse perdue pour p_perdue), termine.
create function test.em_envoyer(p_id uuid, p_echec text default '', p_perdue text default '') returns text language plpgsql as $$
declare d jsonb;
begin
  update public.suivi_emails set statut = 'programme' where id = p_id;
  perform public.suivi_emails_reserver(array[p_id]);
  d := public.suivi_email_participants(p_id);
  perform public.suivi_envois_noter(p_id, (select jsonb_agg(x || jsonb_build_object('statut', case x->>'prenom' when p_echec then 'echec' when p_perdue then 'non_distribue' else 'envoye' end,
    'resend_id', 'rs-' || (x->>'prenom') || '-' || left(p_id::text, 8), 'erreur', case x->>'prenom' when p_echec then 'Trop d''envois.' end)) from jsonb_array_elements(d->'destinataires') x));
  return public.suivi_email_participants_fin(p_id);
end $$;
grant execute on all functions in schema test to anon, authenticated;

delete from public.suivi_envois_participants where true;
select test.li_importer(
  test.em_cmd('em-loin', 40), test.em_cmd('em-j7', test.em_jour('j7')),
  test.em_cmd('em-j2', 1, '{"modalite":"en_ligne","lieu":"via Zoom","lien_reunion":"https://us02web.zoom.us/j/123?pwd=abc"}'),
  test.em_cmd('em-faux', 41, '{"modalite":"en_ligne","lieu":"","lien_reunion":"javascript:alert(1)"}'),
  test.em_cmd('em-salle', 42, '{"modalite":"presentiel","lien_reunion":"https://zoom.us/j/9"}'));

-- ===== 1. Droits et liens =====
set role anon;
select test.doit_echouer('select * from public.suivi_envois_participants', 'permission');
select test.doit_echouer('select * from public.suivi_annonces_participants', 'permission');
select test.doit_echouer('select public.suivi_email_participants(gen_random_uuid())', 'permission');
select test.doit_echouer('select public.suivi_envois_noter(gen_random_uuid(), ''[]'')', 'permission');
select test.doit_echouer('select public.suivi_retour_email(''x'', true, '''')', 'permission');
select test.doit_echouer('select public.suivi_preparer_emails_participants()', 'permission');
select test.doit_echouer('select public.suivi_admin_regler_emails_participants(gen_random_uuid(), ''automatique'')', 'permission');
select test.doit_echouer('select public.suivi_participants_liste(gen_random_uuid(), array[gen_random_uuid()], ''admin'')', 'permission');
reset role;
select test.pf_qui('c1');
set role authenticated;
select test.doit_echouer('select public.suivi_admin_regler_emails_participants(gen_random_uuid(), ''automatique'')', 'administration');
select test.doit_echouer('select public.suivi_importer(''{}'')', 'permission');
reset role;
select test.verifier((test.seance('em-faux')).lien_reunion is null, 'adresse dangereuse : pas copiée');
select test.verifier(public.suivi_lien_reunion(test.seance('em-salle')) is null, 'séance en salle : le lien ne sort pas');
select test.verifier(public.suivi_lien_connu('https://us02web.zoom.us/j/1') and public.suivi_lien_connu('https://teams.microsoft.com/l/x') and public.suivi_lien_connu('https://meet.google.com/abc')
  and public.suivi_lien_connu('https://communaute.revolia.be/c/x') and public.suivi_lien_connu('https://test.circle.so/c/x'), 'services reconnus');
select test.verifier(not public.suivi_lien_connu('https://zoom.us.pirate.be/j/1') and not public.suivi_lien_connu('https://pirate-zoom.us/j') and not public.suivi_lien_connu('https://zoom.us@pirate.be/')
  and not public.suivi_lien_connu('http://zoom.us/j/1') and not public.suivi_lien_connu(null), 'imitations refusées');

-- ===== 2. Éteint au départ, puis à valider =====
select test.li_c(s, 'ajouter', test.li_p('Ancien', 'Avant', 'ancien@exemple.be')) from unnest(array['em-loin', 'em-j7', 'em-j2']) s;
select test.em_vieillir();
select public.suivi_preparer_emails();
select test.verifier(not exists (select 1 from public.suivi_emails where type like 'participant%'), 'réglage « jamais » au départ : rien');
select test.doit_echouer('select test.em_mode(''toujours'')', 'inconnu');
select test.doit_echouer('select test.em_mode(null)', 'inconnu');
update public.suivi_organismes set inscriptions = false where notion_id = 'li-o1';
select test.doit_echouer('select test.em_mode(''a_valider'')', 'Active');
update public.suivi_organismes set inscriptions = true where notion_id = 'li-o1';
select test.em_mode('a_valider');
select test.verifier((test.em('inscription', 'em-loin')).id is null, 'déjà inscrit avant l''activation : pas d''email d''inscription');
select test.verifier((test.em('j2', 'em-j2')).statut = 'a_valider' and test.em_qui(test.em('j2', 'em-j2')) = 'Ancien', 'J-2 : à valider, un envoi par séance');
select test.verifier((test.em('j7', 'em-j7')).statut = 'a_valider' or extract(isodow from now() at time zone 'Europe/Brussels') > 5, 'J-7 : à valider');

-- ===== 3. Inscription : une heure après, groupée =====
select test.li_c('em-loin', 'ajouter', '{"personnes":[{"prenom":"Bea","nom":"Un","email":"bea@exemple.be"},{"prenom":"Cid","nom":"Deux","email":"cid@exemple.be"},{"prenom":"Dom","nom":"Trois"}]}');
select public.suivi_preparer_emails();
select test.verifier((test.em('inscription', 'em-loin')).id is null, 'ajout récent : une heure pour corriger');
select test.em_vieillir();
select public.suivi_preparer_emails();
select test.verifier((test.em('inscription', 'em-loin')).statut = 'a_valider' and test.em_qui(test.em('inscription', 'em-loin')) = 'Bea,Cid', 'un seul envoi pour deux personnes ; sans email : rien');
select test.verifier((public.suivi_preparer_emails()->>'prepares')::int = 0, 'deuxième passage : aucun doublon');
select set_config('test.em1', (test.em('inscription', 'em-loin')).id::text, false);
select test.verifier((select jsonb_agg(d->>'email') from jsonb_array_elements(public.suivi_email_participants(current_setting('test.em1')::uuid)->'destinataires') d) = '["cid@exemple.be","bea@exemple.be"]', 'destinataires');
select test.verifier(public.suivi_email_participants(current_setting('test.em1')::uuid)->>'repondre_a' = 'rita@exemple.be', 'les réponses vont au responsable');
update public.suivi_contacts set acces_coupe = true where notion_id = 'li-c1';
update public.suivi_reglages set repondre_a = 'jf@exemple.be' where id;
select test.verifier(public.suivi_email_participants(current_setting('test.em1')::uuid)->>'repondre_a' = 'jf@exemple.be', 'sans responsable : à l''administration');
update public.suivi_contacts set acces_coupe = false where notion_id = 'li-c1';
select test.verifier(test.em_envoyer(current_setting('test.em1')::uuid, 'Cid') = 'erreur', 'un échec : à renvoyer');
select test.verifier((select statut || erreur from public.suivi_emails where id = current_setting('test.em1')::uuid) like 'erreur1 sur 2%', 'le nombre d''échecs est dit');
select public.suivi_preparer_emails();
select test.verifier((test.em('inscription', 'em-loin')).id = current_setting('test.em1')::uuid, 'échec : pas de second envoi en parallèle');
select test.verifier(test.em_qui((select e from public.suivi_emails e where id = current_setting('test.em1')::uuid)) = 'Cid', 'renvoyer : seulement la personne manquante');
select test.verifier(test.em_envoyer(current_setting('test.em1')::uuid) = 'envoye', 'renvoi réussi');
select public.suivi_preparer_emails();
select test.verifier((select count(*) from public.suivi_emails where type = 'participant_inscription') = 1, 'plus rien à dire');
-- Écarter : ces personnes ne sont plus proposées.
select test.li_c('em-loin', 'ajouter', test.li_p('Eve', 'Quatre', 'eve@exemple.be'));
select test.em_vieillir(); select public.suivi_preparer_emails();
select test.verifier(test.em_qui(test.em('inscription', 'em-loin')) = 'Eve', 'nouvel ajout : un envoi pour elle seule');
select test.pf_qui('0f');
select public.suivi_admin_decider_email((test.em('inscription', 'em-loin')).id, false);
select public.suivi_preparer_emails();
select test.verifier((test.em('inscription', 'em-loin')).statut = 'ecarte', 'écarté : pas reproposé');
-- Retirée avant l'envoi : rien ne part.
select test.li_c('em-loin', 'ajouter', test.li_p('Flo', 'Cinq', 'flo@exemple.be'));
select test.em_vieillir(); select public.suivi_preparer_emails();
select test.li_c('em-loin', 'retirer', jsonb_build_object('id', test.li_id(test.li_c('em-loin'), 'Flo')));
select public.suivi_preparer_emails();
select test.verifier((test.em('inscription', 'em-loin')).statut = 'ecarte', 'retirée avant l''envoi : email effacé');

-- ===== 4. J-2 et lien de réunion =====
select test.verifier(public.suivi_email_participants((test.em('j2', 'em-j2')).id)#>>'{seances,0,lien}' = 'https://us02web.zoom.us/j/123?pwd=abc', 'J-2 : avec le lien');
select test.verifier((test.em('j7', 'em-j7')).id is null or public.suivi_email_participants((test.em('j7', 'em-j7')).id)#>>'{seances,0,lien}' is null, 'J-7 : sans lien');
select test.em_mode('automatique');
select test.verifier((test.em('j2', 'em-j2')).statut = 'a_valider', 'déjà en attente : reste à valider');
delete from public.suivi_emails where type = 'participant_j2';
select public.suivi_preparer_emails();
select test.verifier((test.em('j2', 'em-j2')).statut = 'programme', 'automatique : part seul');
update public.suivi_seances set lien_reunion = 'https://inconnu.exemple.be/x' where notion_id = 'em-j2';
select public.suivi_preparer_emails();
select test.verifier((test.em('j2', 'em-j2')).statut = 'a_valider', 'service inconnu : attend un regard, même en automatique');
create function test.em_lien() returns text language sql as $$ select x->>'lien' from jsonb_array_elements(public.suivi_mes_formations(current_setting('test.emc'))->'seances') x where x->>'titre' = 'Séance em-j2' $$;
select set_config('test.emc', test.lk_connecter('ancien@exemple.be')->>'participant', false);
select test.verifier(test.em_lien() is null, 'Mes formations : lien inconnu caché');
update public.suivi_seances set lien_reunion = null where notion_id = 'em-j2';
select test.verifier(public.suivi_email_blocage(test.em('j2', 'em-j2')) like 'Lien de réunion manquant%', 'sans lien : ne part pas');
update public.suivi_seances set lien_reunion = 'https://us02web.zoom.us/j/123?pwd=abc' where notion_id = 'em-j2';
select test.verifier(public.suivi_email_blocage(test.em('j2', 'em-j2')) is null, 'lien remis : rien ne bloque');
select test.verifier(test.em_lien() = 'https://us02web.zoom.us/j/123?pwd=abc', 'Mes formations : lien reconnu visible');
select test.verifier(position('us02web' in lower((test.li_c('em-j2') || public.suivi_mon_suivi('li-rita'))::text)) = 0, 'le responsable ne voit jamais le lien');
select test.li_c('em-j2', 'lien_creer');
select test.verifier(position('us02web' in lower(public.suivi_inscription_lire(test.lk('em-j2'))::text)) = 0, 'le lien commun ne montre jamais le lien de réunion');
select test.em_envoyer((test.em('j2', 'em-j2')).id);
select public.suivi_preparer_emails();
select test.verifier((test.em('modification', 'em-j2')).id is null, 'après le J-2 : rien n''a changé');
-- Inscrit après le J-2 : son email d'inscription porte le lien.
select test.li_c('em-j2', 'ajouter', test.li_p('Gus', 'Tard', 'gus@exemple.be'));
select test.em_vieillir(); select public.suivi_preparer_emails();
select test.verifier(public.suivi_email_participants((test.em('inscription', 'em-j2')).id)#>>'{seances,0,lien}' like '%zoom%' and (test.em('inscription', 'em-j2')).statut = 'programme', 'inscription tardive : avec le lien, part seule');
-- Le lien change après le J-2 : on prévient, après validation. Gus, pas encore prévenu, aura le bon lien.
update public.suivi_seances set lien_reunion = 'https://meet.google.com/new' where notion_id = 'em-j2';
select public.suivi_preparer_emails();
select test.verifier((test.em('modification', 'em-j2')).statut = 'a_valider' and test.em_qui(test.em('modification', 'em-j2')) = 'Ancien', 'nouveau lien : à valider, pour ceux qui ont l''ancien');
select test.verifier(public.suivi_email_participants((test.em('modification', 'em-j2')).id)#>>'{seances,0,lien}' = 'https://meet.google.com/new', 'avec le nouveau lien');
-- L'email d'inscription tardive remplace le rappel J-2.
select test.verifier(test.em_qui(test.em('j2', 'em-j2')) = 'Gus', 'pas encore prévenu : le rappel le concerne');
select test.em_envoyer((test.em('inscription', 'em-j2')).id);
select test.verifier(test.em_qui(test.em('j2', 'em-j2')) = '', 'inscrit après le J-2 et prévenu avec le lien : pas de rappel en double');
select test.verifier((select etat->>'lien' from public.suivi_annonces_participants where seance_id = test.li_s('em-j2')) = 'https://meet.google.com/new', 'lien connu des inscrits');

-- ===== 5. Changement et annulation : toujours à valider =====
select set_config('test.emd', (test.seance('em-loin')).debut::text, false);
update public.suivi_seances set debut = debut + interval '1 hour', fin = fin + interval '1 hour' where notion_id = 'em-loin';
select public.suivi_preparer_emails();
select test.verifier((test.em('modification', 'em-loin')).statut = 'a_valider' and test.em_qui(test.em('modification', 'em-loin')) = 'Ancien,Bea,Cid,Eve', 'horaire changé : à valider, même en automatique');
update public.suivi_seances set debut = debut - interval '1 hour', fin = fin - interval '1 hour' where notion_id = 'em-loin';
select public.suivi_preparer_emails();
select test.verifier((test.em('modification', 'em-loin')).id is null, 'remis comme avant : effacé');
update public.suivi_seances set lieu = 'Avenue Neuve 9' where notion_id = 'em-loin';
select public.suivi_preparer_emails();
select test.verifier((test.em('modification', 'em-loin')).details#>>'{avant,lieu}' = 'Rue du Test 1' and (test.em('modification', 'em-loin')).details#>>'{apres,lieu}' = 'Avenue Neuve 9', 'avant et maintenant');
select test.em_envoyer((test.em('modification', 'em-loin')).id);
select public.suivi_preparer_emails();
select test.verifier((test.em('modification', 'em-loin')).statut = 'envoye', 'changement annoncé : plus proposé');
update public.suivi_seances set statut_notion = 'Annulé' where notion_id = 'em-loin';
select public.suivi_preparer_emails();
select public.suivi_preparer_emails();
select test.verifier((test.em('annulation', 'em-loin')).statut = 'a_valider' and public.suivi_email_blocage(test.em('annulation', 'em-loin')) is null, 'annulation : à valider, et pas écartée au passage suivant');
select test.pf_qui('0f');
select test.verifier(exists (select 1 from jsonb_array_elements(public.suivi_admin_emails()->'a_envoyer') x where x->>'type' = 'participant_annulation' and x->>'contact' = '4 participants' and x->>'email' is null), 'console : « 4 participants », sans adresse');

-- ===== 6. Adresses qui ne marchent pas =====
select test.verifier(test.em_envoyer((test.em('annulation', 'em-loin')).id, '', 'Bea') = 'envoye', 'adresse refusée : l''envoi est quand même terminé');
select test.verifier(public.suivi_retour_email('rs-Cid-' || left((test.em('annulation', 'em-loin')).id::text, 8), true, 'Boîte inconnue') and not public.suivi_retour_email('inconnu', true, ''), 'retour de Resend rattaché à la bonne personne');
select test.li_c('em-j7', 'ajouter', '{"personnes":[{"prenom":"Bea","nom":"Un","email":"bea@exemple.be"},{"prenom":"Hal","nom":"Sept","email":"hal@exemple.be"}]}');
select test.em_vieillir(); select public.suivi_preparer_emails();
select test.verifier(test.em_qui(test.em('inscription', 'em-j7')) = 'Hal', 'adresse perdue : on n''insiste plus');
set role anon;
select test.verifier(jsonb_array_length(test.li_c('em-j7')->'injoignables') = 1 and (test.li_c('em-j7')->>'emails_actifs')::boolean, 'le responsable voit l''adresse qui ne marche pas');
select test.verifier((test.li_c('em-j2')#>>'{envois,1,type}') = 'participant_j2' and (test.li_c('em-j2')#>>'{envois,1,nombre}')::int = 1, 'et les emails partis');
select test.verifier(test.li_c('em-j2', 'lire', '{}', 'omar') is null, 'un autre organisme : rien');
reset role;

-- ===== 7. Tout éteindre =====
select test.pf_qui('0f');
select public.suivi_admin_regler_inscriptions((select id from public.suivi_organismes where notion_id = 'li-o1'), false);
select test.verifier(not exists (select 1 from public.suivi_emails where type like 'participant%' and statut in ('a_valider', 'programme')), 'inscriptions éteintes : plus rien en attente');
select test.verifier((select emails_participants from public.suivi_organismes where notion_id = 'li-o1') = 'jamais', 'et les emails sont à rallumer exprès');
select test.pf_qui('');
select 'Emails aux participants : tests passés.';
