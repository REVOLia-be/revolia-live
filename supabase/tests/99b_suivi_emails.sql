-- Suivi client, jalon 2 : préparation, blocage, validation et envoi des emails.
-- Noms fictifs uniquement (le dépôt est public). S'exécute après 99_suivi_client.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

-- Jour de rappel : ramené au vendredi s'il tombe un week-end.
select test.verifier(public.suivi_jour_rappel('2027-01-11', 2) = '2027-01-08', 'J-2 d''un lundi : le vendredi');
select test.verifier(public.suivi_jour_rappel('2027-01-10', 7) = '2027-01-01', 'J-7 d''un dimanche (= dimanche) : vendredi');
select test.verifier(public.suivi_jour_rappel('2027-01-14', 2) = '2027-01-12', 'J-2 d''un jeudi : le mardi');

-- Dates : aujourd'hui (heure belge) et une séance dont le J-7 tombe aujourd'hui (si on est en semaine).
select set_config('test.auj', ((now() at time zone 'Europe/Brussels')::date)::text, false);
select set_config('test.j20', ((now() at time zone 'Europe/Brussels')::date + 20)::text, false);
select set_config('test.j21', ((now() at time zone 'Europe/Brussels')::date + 21)::text, false);
select set_config('test.dj7', coalesce((
  select d::date::text from generate_series(current_setting('test.auj')::date + 7, current_setting('test.auj')::date + 9, '1 day') d
  where public.suivi_jour_rappel(d::date, 7) = current_setting('test.auj')::date limit 1),
  (current_setting('test.auj')::date + 12)::text), false);
select set_config('test.semaine', (extract(isodow from current_setting('test.auj')::date) < 6)::text, false);

create function test.email(p_type text, p_seance text, p_contact text) returns public.suivi_emails language sql stable as $$
  select e.* from public.suivi_emails e
  join public.suivi_seances s on s.notion_id = p_seance and s.id = any (e.seance_ids)
  join public.suivi_contacts c on c.id = e.contact_id and c.notion_id = p_contact
  where e.type = p_type limit 1 $$;
create function test.nb_emails(p_org text) returns int language sql stable as $$
  select count(*)::int from public.suivi_emails e join public.suivi_organismes o on o.id = e.organisme_id
  where o.notion_id = p_org $$;

create function test.donnees(p_jour_e1 text) returns jsonb language sql stable as $$
  select jsonb_build_object(
  'complet', false,
  'organismes', jsonb_build_array(
    jsonb_build_object('notion_id', 'org-auto', 'nom', 'Organisme Automatique'),
    jsonb_build_object('notion_id', 'org-val', 'nom', 'Organisme À valider'),
    jsonb_build_object('notion_id', 'org-jamais', 'nom', 'Organisme Jamais')),
  'contacts', jsonb_build_array(
    jsonb_build_object('notion_id', 'ct-a', 'nom', 'Camille Durand', 'email', 'camille@exemple.be'),
    jsonb_build_object('notion_id', 'ct-b', 'nom', 'Sam Leroy', 'email', 'sam@exemple.be'),
    jsonb_build_object('notion_id', 'ct-c', 'nom', 'Sans Adresse', 'email', '')),
  'sequences', jsonb_build_array(jsonb_build_object('notion_id', 'sq-e', 'titre', 'Parcours en 2 jours')),
  'seances', jsonb_build_array(
    -- Séquence de deux jours, deux contacts sur le premier
    jsonb_build_object('notion_id', 'e-1', 'titre', 'Parcours jour 1', 'statut', 'Confirmé', 'jour', p_jour_e1,
      'heure_debut', '09:00', 'heure_fin', '12:00', 'lieu', 'Rue de l''Exemple 2, Liège', 'modalite', 'presentiel',
      'organismes', jsonb_build_array('org-auto'), 'contact', 'ct-a', 'contacts', jsonb_build_array('ct-a', 'ct-b'), 'sequence', 'sq-e'),
    jsonb_build_object('notion_id', 'e-2', 'titre', 'Parcours jour 2', 'statut', 'Confirmé', 'jour', current_setting('test.j21'),
      'heure_debut', '09:00', 'heure_fin', '12:00', 'modalite', 'en_ligne',
      'organismes', jsonb_build_array('org-auto'), 'contacts', jsonb_build_array('ct-a'), 'sequence', 'sq-e'),
    -- J-7 aujourd'hui, organisme « à valider »
    jsonb_build_object('notion_id', 'e-3', 'titre', 'Atelier rappel', 'statut', 'Confirmé', 'jour', current_setting('test.dj7'),
      'heure_debut', '13:30', 'heure_fin', '16:30', 'lieu', 'Avenue du Test 3, Namur', 'modalite', 'presentiel',
      'organismes', jsonb_build_array('org-val'), 'contacts', jsonb_build_array('ct-a', 'ct-c')),
    -- Organisme « jamais »
    jsonb_build_object('notion_id', 'e-4', 'titre', 'Jamais', 'statut', 'Confirmé', 'jour', current_setting('test.j20'),
      'organismes', jsonb_build_array('org-jamais'), 'contacts', jsonb_build_array('ct-a')),
    -- Confirmation déjà envoyée à la main (Gmail)
    jsonb_build_object('notion_id', 'e-5', 'titre', 'Déjà confirmée', 'statut', 'Confirmé', 'jour', current_setting('test.j20'),
      'organismes', jsonb_build_array('org-val'), 'contacts', jsonb_build_array('ct-b'), 'confirmation_envoyee', true),
    -- Rappel déjà fait à la main, horaire inconnu
    jsonb_build_object('notion_id', 'e-6', 'titre', 'Rappel fait', 'statut', 'Confirmé', 'jour', current_setting('test.dj7'),
      'organismes', jsonb_build_array('org-val'), 'contacts', jsonb_build_array('ct-b'), 'rappel_envoye', true),
    -- Pré-réservation : jamais d'email
    jsonb_build_object('notion_id', 'e-7', 'titre', 'Pas encore', 'statut', 'Pre-booking', 'jour', current_setting('test.j20'),
      'organismes', jsonb_build_array('org-val'), 'contacts', jsonb_build_array('ct-a'))
  )) $$;

-- ===== 1. Import : plusieurs contacts, cases Notion =====
select public.suivi_importer(test.donnees(current_setting('test.j20')));
select test.verifier(cardinality((test.seance('e-1')).contact_ids) = 2, 'deux Contact suivi sur e-1');
select test.verifier((select notion_id from public.suivi_contacts where id = (test.seance('e-1')).contact_id) = 'ct-a', 'contact_id = le premier');
select test.verifier((test.seance('e-5')).confirmation_notion and (test.seance('e-6')).rappel_envoye_notion, 'cases Notion lues');
select test.verifier((select count(*) from public.suivi_organismes_du_contact((select id from public.suivi_contacts where notion_id = 'ct-b'))) >= 1,
                     'second contact : peut se connecter');

update public.suivi_organismes set mode_email = 'automatique' where notion_id = 'org-auto';
update public.suivi_organismes set mode_email = 'jamais' where notion_id = 'org-jamais';

-- ===== 2. Préparation =====
select public.suivi_preparer_emails();
select test.verifier((test.email('confirmation', 'e-1', 'ct-a')).seance_ids @> array[(test.seance('e-1')).id, (test.seance('e-2')).id],
                     'séquence confirmée le même jour : un seul email pour les deux séances');
select test.verifier((test.email('confirmation', 'e-1', 'ct-a')).statut = 'programme', 'mode automatique : programmé');
select test.verifier(cardinality((test.email('confirmation', 'e-1', 'ct-b')).seance_ids) = 1, 'second contact : son propre email (e-1 seulement)');
select test.verifier((test.email('confirmation', 'e-3', 'ct-a')).statut = 'a_valider', 'mode à valider : attend un clic');
select test.verifier((test.email('confirmation', 'e-3', 'ct-c')).id is null, 'contact sans adresse : rien');
select test.verifier(test.nb_emails('org-jamais') = 0, 'organisme « jamais » : aucun email');
select test.verifier((test.email('confirmation', 'e-5', 'ct-b')).id is null, 'confirmation déjà faite à la main : rien');
select test.verifier((test.email('confirmation', 'e-7', 'ct-a')).id is null, 'pré-réservation : rien');
select test.verifier((test.email('rappel_j7', 'e-6', 'ct-b')).id is null, '« Rappel envoyé » coché : pas de rappel');
select test.verifier(case when current_setting('test.semaine')::boolean
                          then (test.email('rappel_j7', 'e-3', 'ct-a')).statut = 'a_valider'
                          else (test.email('rappel_j7', 'e-3', 'ct-a')).id is null end, 'rappel J-7 préparé le bon jour');
select test.verifier((test.email('rappel_j2', 'e-3', 'ct-a')).id is null, 'pas de J-2 avant l''heure');
select test.verifier((public.suivi_preparer_emails()->>'prepares')::int = 0, 'deuxième passage : aucun doublon');

-- ===== 3. Modification et annulation : toujours à valider =====
-- La confirmation de Camille est partie ; celle de Sam attend encore.
update public.suivi_emails set statut = 'envoye', envoye_le = now() where id = (test.email('confirmation', 'e-1', 'ct-a')).id;
select public.suivi_importer(jsonb_set(jsonb_set(test.donnees(current_setting('test.j20')), '{seances,0,heure_debut}', '"10:00"'),
                                       '{seances,2,lieu}', '"Autre adresse 5, Namur"'));
select public.suivi_importer(jsonb_set(jsonb_set(jsonb_set(test.donnees(current_setting('test.j20')), '{seances,0,heure_debut}', '"10:00"'),
                                       '{seances,2,lieu}', '"Autre adresse 5, Namur"'), '{seances,1,statut}', '"Annulé"'));
select public.suivi_preparer_emails();
select test.verifier((test.email('modification', 'e-1', 'ct-a')).statut = 'a_valider', 'modification : à valider même en automatique');
select test.verifier((test.email('modification', 'e-1', 'ct-a')).details->'avant' is not null, 'modification : ancienne valeur gardée');
select test.verifier((test.email('modification', 'e-1', 'ct-b')).id is null, 'confirmation pas encore partie : pas d''email de modification');
select test.verifier((test.email('annulation', 'e-2', 'ct-a')).statut = 'a_valider', 'annulation : à valider');
select test.verifier((test.email('confirmation', 'e-1', 'ct-b')).statut = 'programme', 'annulation de e-2 : la confirmation de e-1 reste');
select test.verifier((test.email('modification', 'e-3', 'ct-a')).id is null, 'e-3 : pas de modification tant que la confirmation attend');
select public.suivi_importer(jsonb_set(jsonb_set(jsonb_set(jsonb_set(test.donnees(current_setting('test.j20')), '{seances,0,heure_debut}', '"10:00"'),
                                       '{seances,2,lieu}', '"Autre adresse 5, Namur"'), '{seances,1,statut}', '"Annulé"'), '{seances,2,statut}', '"Annulé"'));
select public.suivi_preparer_emails();
select test.verifier((test.email('confirmation', 'e-3', 'ct-a')).statut = 'ecarte' and (test.email('confirmation', 'e-3', 'ct-a')).raison like '%annulée%',
                     'séance annulée : sa confirmation en attente est écartée');

-- ===== 4. Blocages =====
select test.verifier(public.suivi_email_blocage(test.email('confirmation', 'e-1', 'ct-a')) is null, 'confirmation e-1 : rien ne bloque');
select test.verifier(public.suivi_email_blocage(test.email('annulation', 'e-2', 'ct-a')) is null, 'annulation e-2 : rien ne bloque');
update public.suivi_contacts set acces_coupe = true where notion_id = 'ct-b';
select test.verifier(public.suivi_email_blocage(test.email('confirmation', 'e-1', 'ct-b')) like '%coupé%', 'accès coupé : bloqué');
update public.suivi_contacts set acces_coupe = false where notion_id = 'ct-b';
-- Rappel d'une séance sans horaire : bloqué
insert into public.suivi_emails (cle, type, organisme_id, contact_id, seance_ids, statut)
select 'test-rappel-sans-horaire', 'rappel_j2', s.organisme_id, s.contact_ids[1], array[s.id], 'programme' from public.suivi_seances s where notion_id = 'e-6';
select test.verifier(public.suivi_email_blocage((select e from public.suivi_emails e where cle = 'test-rappel-sans-horaire')) like 'Horaire%',
                     'rappel sans horaire : bloqué');

-- ===== 5. Envoi : réservation unique, résultat =====
update public.suivi_emails set envoyer_apres = now() - interval '1 minute', force = true where statut = 'programme';
select set_config('test.pris', public.suivi_emails_reserver()::text, false);
select test.verifier(cardinality(current_setting('test.pris')::uuid[]) >= 1, 'réservation : emails programmés pris');
select test.verifier(cardinality(public.suivi_emails_reserver()) = 0, 'réservation : pas deux fois');
select test.verifier((public.suivi_email_donnees((test.email('confirmation', 'e-1', 'ct-a')).id)->'seances'->1->>'lieu') is null
                     and (public.suivi_email_donnees((test.email('confirmation', 'e-1', 'ct-a')).id)->'seances'->1->>'en_ligne')::boolean,
                     'données : en ligne sans lien');
select test.verifier(public.suivi_email_donnees((test.email('confirmation', 'e-1', 'ct-a')).id)->'destinataire'->>'email' = 'camille@exemple.be',
                     'données : destinataire');
select public.suivi_email_resultat((test.email('confirmation', 'e-1', 'ct-b')).id, true, 'resend-1', null, 'sam@exemple.be');
select public.suivi_email_resultat((select id from public.suivi_emails where cle = 'test-rappel-sans-horaire'), false, null, 'Horaire à confirmer dans Notion.', null, true);
select test.verifier((test.email('confirmation', 'e-1', 'ct-b')).statut = 'envoye', 'envoyé noté');
select test.verifier((select statut = 'a_valider' and raison like 'Horaire%' from public.suivi_emails where cle = 'test-rappel-sans-horaire'),
                     'bloqué : revient dans « À envoyer » avec la raison');

-- ===== 6. Console =====
set role anon;
select test.doit_echouer('select public.suivi_admin_emails()', 'permission');
select test.doit_echouer('select public.suivi_email_donnees(gen_random_uuid())', 'permission');
select test.doit_echouer('select public.suivi_preparer_emails()', 'permission');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
set role authenticated;
select test.doit_echouer('select public.suivi_admin_emails()', 'administration');
select test.doit_echouer('select public.suivi_admin_page_contact(gen_random_uuid())', 'administration');
reset role;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
set role authenticated;
select test.verifier(jsonb_array_length(public.suivi_admin_emails()->'a_envoyer') >= 3, 'console : emails à envoyer');
select test.verifier(jsonb_array_length(public.suivi_admin_emails()->'envoyes') >= 1, 'console : emails envoyés');
reset role;
select set_config('test.modif', (test.email('modification', 'e-1', 'ct-a')).id::text, false);
select set_config('test.annul', (test.email('annulation', 'e-2', 'ct-a')).id::text, false);
select set_config('test.bloque', (select id from public.suivi_emails where cle = 'test-rappel-sans-horaire')::text, false);
select set_config('test.ctb', (select id from public.suivi_contacts where notion_id = 'ct-b')::text, false);
set role authenticated;
select public.suivi_admin_decider_email(current_setting('test.modif')::uuid, true);
select public.suivi_admin_decider_email(current_setting('test.annul')::uuid, false);
select test.doit_echouer(format('select public.suivi_admin_decider_email(%L, true)', current_setting('test.annul')), 'déjà été traité');
select test.doit_echouer(format('select public.suivi_admin_decider_email(%L, true)', current_setting('test.bloque')), 'Horaire');
select public.suivi_admin_regler_emails(' Reponses@Exemple.be ', 'copie@exemple.be', 'Équipe Exemple');
select test.verifier(public.suivi_admin_emails()->'reglages'->>'repondre_a' = 'reponses@exemple.be', 'réglages : adresse de réponse');
select test.doit_echouer('select public.suivi_admin_regler_emails(''pas une adresse'', null, null)', 'pas valide');
select test.verifier(public.suivi_admin_page_contact(current_setting('test.ctb')::uuid)->>'personne' = 'Sam Leroy',
                     'aperçu admin : la page de la personne');
select test.verifier((public.suivi_admin_page_contact(current_setting('test.ctb')::uuid)->>'peut_se_connecter')::boolean,
                     'aperçu admin : peut se connecter');
select test.verifier(exists (select 1 from jsonb_array_elements(public.suivi_admin_tableau()->'organismes') o
                             cross join jsonb_array_elements(o->'seances') s
                             where jsonb_array_length(s->'contacts') = 2), 'console : les deux contacts d''une séance');
reset role;
select test.verifier((test.email('modification', 'e-1', 'ct-a')).statut = 'programme' and (test.email('modification', 'e-1', 'ct-a')).force,
                     'Envoyer : part tout de suite');
select test.verifier((test.email('annulation', 'e-2', 'ct-a')).statut = 'ecarte', 'Ne pas envoyer : écarté');
select test.verifier(not has_function_privilege('anon', 'public.suivi_admin_reprendre_email(uuid)', 'execute'), 'Remettre à valider : jamais sans compte');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000f3', false);
select test.doit_echouer(format('select public.suivi_admin_reprendre_email(%L)', (test.email('annulation', 'e-2', 'ct-a')).id), 'administrat');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000f', false);
select test.verifier(public.suivi_email_reprenable(test.email('annulation', 'e-2', 'ct-a')), 'annonce d''annulation écartée, séance à venir : peut revenir');
select test.verifier(not public.suivi_email_reprenable(test.email('confirmation', 'e-3', 'ct-a')), 'confirmation d''une séance annulée : ne revient pas');
select test.doit_echouer(format('select public.suivi_admin_reprendre_email(%L)', (test.email('confirmation', 'e-3', 'ct-a')).id), 'ne sert plus');
select public.suivi_admin_reprendre_email((test.email('annulation', 'e-2', 'ct-a')).id);
select test.verifier((test.email('annulation', 'e-2', 'ct-a')).statut = 'a_valider' and not (test.email('annulation', 'e-2', 'ct-a')).force, 'remis à valider, jamais programmé');
select test.doit_echouer(format('select public.suivi_admin_reprendre_email(%L)', (test.email('annulation', 'e-2', 'ct-a')).id), 'déjà été traité');
select public.suivi_admin_decider_email((test.email('annulation', 'e-2', 'ct-a')).id, false);
select test.verifier((select count(*) from public.suivi_connexions c join public.suivi_contacts ct on ct.id = c.contact_id
                      where ct.notion_id = 'ct-b') = 0, 'aperçu admin : aucune connexion créée');
