-- Liste des participants d'une formation (étape 1). Noms fictifs. S'exécute après 99i_accueil_formateurs.sql.
\set ON_ERROR_STOP 1
\set QUIET 1
\pset tuples_only on

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'fo.un@exemple.be'), ('00000000-0000-0000-0000-0000000000c2', 'fo.deux@exemple.be');
insert into public.formateurs (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'fo.un@exemple.be'), ('00000000-0000-0000-0000-0000000000c2', 'fo.deux@exemple.be');
create function test.li_cmd(p_id text, p_titre text, p_jour int, p_org text, p_contact text, p_formateur text, p_seq text default null, p_statut text default 'Confirmé')
returns jsonb language sql as $$
  select jsonb_build_object('notion_id', p_id, 'titre', p_titre, 'statut', p_statut, 'jour', (current_date + p_jour)::text, 'heure_debut', '09:00', 'heure_fin', '16:00',
    'lieu', 'Rue du Test 1', 'organismes', jsonb_build_array(p_org), 'contacts', jsonb_build_array(p_contact), 'formateurs', jsonb_build_array(p_formateur), 'sequence', p_seq, 'inscriptions_par', 'client') $$;
create function test.li_importer(variadic p_seances jsonb[]) returns void language sql as $$
  select public.suivi_importer(jsonb_build_object('complet', false,
    'organismes', '[{"notion_id":"li-o1","nom":"Organisme Un"},{"notion_id":"li-o2","nom":"Organisme Deux"}]'::jsonb,
    'contacts', '[{"notion_id":"li-c1","nom":"Rita Responsable","email":"rita@exemple.be"},{"notion_id":"li-c2","nom":"Omar Autre","email":"omar@exemple.be"}]'::jsonb,
    'sequences', '[{"notion_id":"li-q1","titre":"Parcours Test"}]'::jsonb,
    'formateurs', '[{"notion_id":"li-f1","nom":"Fo Un","email":"fo.un@exemple.be"},{"notion_id":"li-f2","nom":"Fo Deux","email":"fo.deux@exemple.be"}]'::jsonb,
    'seances', to_jsonb(p_seances))) $$;
select test.li_importer(
  test.li_cmd('li-s1', 'Jour 1', 10, 'li-o1', 'li-c1', 'li-f1', 'li-q1'), test.li_cmd('li-s2', 'Jour 2', 17, 'li-o1', 'li-c1', 'li-f2', 'li-q1'),
  test.li_cmd('li-s3', 'Seule', 20, 'li-o1', 'li-c1', 'li-f1'), test.li_cmd('li-s4', 'Ailleurs', 21, 'li-o2', 'li-c2', 'li-f2'),
  test.li_cmd('li-s5', 'Pas confirmée', 22, 'li-o1', 'li-c1', 'li-f1', null, 'Pre-booking'));
insert into public.suivi_connexions (contact_id, jeton_hash, expire_le)
select id, public.suivi_empreinte('li-' || split_part(email, '@', 1)), now() + interval '30 days' from public.suivi_contacts where notion_id in ('li-c1', 'li-c2');

create function test.li_s(p text) returns uuid language sql stable security definer as $$ select id from public.suivi_seances where notion_id = p $$;
create function test.li_c(p_seance text, p_action text default 'lire', p_donnees jsonb default '{}', p_qui text default 'rita') returns jsonb language sql as $$
  select public.suivi_participants_client('li-' || p_qui, test.li_s(p_seance), p_action, p_donnees) $$;
create function test.li_e(p_seance text, p_admin boolean, p_action text default 'lire', p_donnees jsonb default '{}') returns jsonb language sql as $$
  select public.suivi_participants_equipe(test.li_s(p_seance), p_admin, p_action, p_donnees) $$;
create function test.li_noms(p jsonb) returns text language sql as $$ select coalesce(string_agg((x->>'prenom') || ':' || jsonb_array_length(x->'seances'), ',' order by x->>'prenom'), '') from jsonb_array_elements(p->'inscrits') x $$;
create function test.li_id(p_liste jsonb, p_prenom text) returns text language sql as $$ select x->>'id' from jsonb_array_elements(p_liste->'inscrits') x where x->>'prenom' = p_prenom limit 1 $$;
create function test.li_p(p_prenom text, p_nom text, p_email text default null) returns jsonb language sql as $$ select jsonb_build_object('personnes', jsonb_build_array(jsonb_build_object('prenom', p_prenom, 'nom', p_nom, 'email', p_email))) $$;
grant execute on all functions in schema test to anon, authenticated;

-- ===== 1. Éteint par défaut, réservé à qui de droit =====
set role anon;
select test.verifier(test.li_c('li-s1') is null, 'réglage éteint : rien');
select test.doit_echouer('select test.li_c(''li-s1'', ''ajouter'', test.li_p(''Ana'', ''Test''))', 'accessible');
select test.doit_echouer('select public.suivi_participants_equipe(gen_random_uuid(), false)', 'permission');
select test.doit_echouer('select public.suivi_admin_inscriptions()', 'permission');
select test.doit_echouer('select * from public.suivi_inscrits', 'permission');
reset role;
select test.pf_qui('c1');
set role authenticated;
select test.doit_echouer('select public.suivi_admin_regler_inscriptions(gen_random_uuid(), true)', 'administration');
select test.doit_echouer('select test.li_e(''li-s1'', true)', 'administration');
select test.doit_echouer('select public.suivi_participants_agir(gen_random_uuid(), array[gen_random_uuid()], ''admin'', '''', ''lire'', ''{}'')', 'permission');
select test.doit_echouer('select * from public.suivi_inscrits_journal', 'permission');
select test.pf_qui('0f');
select public.suivi_admin_regler_inscriptions((select organisme_id from public.suivi_admin_tableau() t, lateral (select (o->>'id')::uuid as organisme_id from jsonb_array_elements(t->'organismes') o where o->>'nom' = 'Organisme Un') x), true);
reset role;

-- ===== 2. Le responsable remplit sa liste =====
set role anon;
select test.verifier(jsonb_array_length(test.li_c('li-s1')->'seances') = 2, 'parcours : les deux jours');
select test.verifier(test.li_c('li-s1', 'ajouter', '{"personnes":[{"prenom":" Ana ","nom":"De  Test","email":" ANA@Exemple.be "},{"prenom":"Bob","nom":"Sans Email"},{"prenom":"ana","nom":"de test","email":"ana@exemple.be"}]}')->'fait' = '{"ajoutes":2,"deja":1,"emails":0}', 'deux ajouts, un doublon dans le fichier');
select test.verifier(test.li_noms(test.li_c('li-s2')) = 'Ana:2,Bob:2', 'inscrites à tout le parcours');
select test.verifier(test.li_c('li-s1')->'inscrits' @> '[{"nom":"De Test","email":"ana@exemple.be","ajoute_par":"Rita Responsable"}]', 'espaces et majuscules nettoyés');
select test.verifier(test.li_c('li-s1', 'ajouter', test.li_p('Bob', 'Sans Email', 'bob@exemple.be'))->'fait' = '{"ajoutes":0,"deja":0,"emails":1}', 'adresse complétée au second import');
select test.verifier(test.li_c('li-s1', 'ajouter', test.li_p('Cleo', 'Test', 'ana@exemple.be'))->'fait'->>'ajoutes' = '1', 'boîte partagée acceptée');
select test.doit_echouer('select test.li_c(''li-s1'', ''ajouter'', test.li_p(''Dan'', ''Test'', ''pas-une-adresse''))', 'correcte');
select test.doit_echouer('select test.li_c(''li-s1'', ''ajouter'', test.li_p('' '', ''Test''))', 'prénom');
select test.doit_echouer('select test.li_c(''li-s1'', ''ajouter'', ''{"personnes":[]}'')', 'Aucune');
select test.doit_echouer('select test.li_c(''li-s1'', ''pirater'')', 'inconnue');
select test.verifier(test.li_noms(test.li_c('li-s3')) = '', 'autre formation du même organisme : liste à part');

-- Un seul jour retiré, puis remis.
select test.verifier(test.li_noms(test.li_c('li-s1', 'retirer', jsonb_build_object('id', test.li_id(test.li_c('li-s1'), 'Ana'), 'seance', test.li_s('li-s2')))) = 'Ana:1,Bob:2,Cleo:2', 'retirée d''un jour');
select test.verifier(test.li_c('li-s1', 'ajouter', test.li_p('Ana', 'De Test', 'ana@exemple.be'))->'fait'->>'deja' = '1' and test.li_noms(test.li_c('li-s1')) = 'Ana:1,Bob:2,Cleo:2', 'réimporter ne remet pas le jour retiré');
select test.verifier(test.li_noms(test.li_c('li-s1', 'remettre', jsonb_build_object('id', test.li_id(test.li_c('li-s1'), 'Ana'), 'seance', test.li_s('li-s2')))) = 'Ana:2,Bob:2,Cleo:2', 'remise');
select test.doit_echouer('select test.li_c(''li-s1'', ''remettre'', jsonb_build_object(''id'', test.li_id(test.li_c(''li-s1''), ''Ana''), ''seance'', test.li_s(''li-s4'')))', 'ne peut plus');

-- Changer l'adresse crée une nouvelle inscription ; corriger le nom garde la même.
create temp table li_avant as select test.li_id(test.li_c('li-s1'), 'Cleo') as cleo, test.li_id(test.li_c('li-s1'), 'Ana') as ana;
select test.li_c('li-s1', 'corriger', jsonb_build_object('id', (select cleo from li_avant), 'prenom', 'Cleo', 'nom', 'Test', 'email', 'cleo@exemple.be'));
select test.li_c('li-s1', 'corriger', jsonb_build_object('id', (select ana from li_avant), 'prenom', 'Anna', 'nom', 'De Test', 'email', 'ana@exemple.be'));
select test.verifier(test.li_id(test.li_c('li-s1'), 'Cleo') <> (select cleo from li_avant) and test.li_id(test.li_c('li-s1'), 'Anna') = (select ana from li_avant), 'adresse changée : nouvelle inscription');
select test.doit_echouer('select test.li_c(''li-s1'', ''retirer'', jsonb_build_object(''id'', (select cleo from li_avant)))', 'plus sur la liste');

-- ===== 3. Les autres ne voient ni ne touchent rien =====
select test.verifier(test.li_c('li-s1', 'lire', '{}', 'omar') is null, 'autre organisme : rien');
select test.doit_echouer('select test.li_c(''li-s1'', ''ajouter'', test.li_p(''Eve'', ''Pirate''), ''omar'')', 'accessible');
select test.doit_echouer('select test.li_c(''li-s1'', ''lire'', ''{}'', ''faux'')', 'expiré');
select test.verifier(test.li_c('li-s5') is null, 'avant confirmation : rien pour le responsable');
select test.verifier(test.li_c('li-s1')->'historique' = 'null', 'historique réservé à l''administration');
create temp table li_ids as select test.li_id(test.li_c('li-s1'), 'Bob') as bob;
grant select on li_ids to authenticated;
select test.doit_echouer('select test.li_c(''li-s3'', ''retirer'', jsonb_build_object(''id'', (select bob from li_ids)))', 'plus sur la liste');
reset role;
update public.suivi_organismes set inscriptions = true where notion_id = 'li-o2';
set role anon;
select test.doit_echouer('select test.li_c(''li-s4'', ''retirer'', jsonb_build_object(''id'', (select bob from li_ids)), ''omar'')', 'plus sur la liste');
reset role;

-- ===== 4. Le formateur : ses séances seulement =====
select test.pf_qui('c1');
set role authenticated;
select test.verifier(jsonb_array_length(test.li_e('li-s1', false)->'seances') = 1 and test.li_noms(test.li_e('li-s1', false)) = 'Anna:1,Bob:1,Cleo:1', 'parcours partagé : son jour seulement');
select test.verifier(test.li_e('li-s2', false) is null and test.li_e('li-s4', false) is null and test.li_e('li-s5', false) is null, 'séance d''un autre, ou pas confirmée : rien');
select test.doit_echouer('select test.li_e(''li-s2'', false, ''ajouter'', test.li_p(''Eve'', ''Pirate''))', 'accessible');
select test.verifier(test.li_noms(test.li_e('li-s1', false, 'ajouter', test.li_p('Dora', 'Test'))) = 'Anna:1,Bob:1,Cleo:1,Dora:1', 'ajout par le formateur');
select test.pf_qui('');
select test.doit_echouer('select test.li_e(''li-s1'', false)', 'formateurs');
reset role;
set role anon;
select test.verifier(test.li_noms(test.li_c('li-s1')) = 'Anna:2,Bob:2,Cleo:2,Dora:1' and test.li_c('li-s1')::text !~ 'Fo Un', 'le responsable la voit, sans le nom du formateur');

-- ===== 5. Liste complète, console, rappel J-7 =====
select test.verifier(test.li_c('li-s2', 'complete')->'complete'->>'par' = 'Rita Responsable', 'complète');
reset role;
select test.pf_qui('0f');
set role authenticated;
select test.verifier(public.suivi_admin_inscriptions()->'seances'->test.li_s('li-s1')::text @> '{"inscrits":4,"complete":true}', 'console : nombre et liste complète');
select test.verifier(jsonb_array_length(test.li_e('li-s1', true)->'historique') >= 8 and test.li_e('li-s1', true)->'historique'->0->>'quoi' = 'complete', 'historique');
select test.verifier(test.li_noms(test.li_e('li-s5', true, 'ajouter', test.li_p('Finn', 'Test'))) = 'Finn:1', 'l''administration inscrit avant confirmation');
reset role;
insert into public.suivi_emails (cle, type, organisme_id, contact_id, seance_ids, statut, envoyer_apres)
select 'li-test-' || s.notion_id, 'rappel_j7', s.organisme_id, s.contact_ids[1], array[s.id], 'a_valider', now() from public.suivi_seances s where s.notion_id in ('li-s1', 'li-s3');
create function test.li_remplis(p text) returns boolean language sql as $$ select (public.suivi_email_donnees(id)->'seances'->0->>'participants_remplis')::boolean from public.suivi_emails where cle = 'li-test-' || p $$;
select test.verifier(test.li_remplis('li-s1') and not test.li_remplis('li-s3'), 'le rappel ne réclame plus une liste complète');
update public.suivi_organismes set inscriptions = false where notion_id = 'li-o1';
select test.verifier(not test.li_remplis('li-s1') and test.li_c('li-s1') is null and exists (select 1 from public.suivi_inscrits), 'éteint : caché, pas effacé');
update public.suivi_organismes set inscriptions = true where notion_id = 'li-o1';
delete from public.suivi_emails where cle like 'li-test-%';

-- ===== 6. Notion change : regroupement, organisme, annulation =====
select test.li_c('li-s3', 'ajouter', '{"personnes":[{"prenom":"Bob","nom":"Sans Email","email":"bob@exemple.be"},{"prenom":"Gus","nom":"Test"}]}');
select test.li_importer(test.li_cmd('li-s3', 'Jour 3', 20, 'li-o1', 'li-c1', 'li-f1', 'li-q1'), test.li_cmd('li-s6', 'Jour 4', 27, 'li-o1', 'li-c1', 'li-f1', 'li-q1'));
select test.verifier(test.li_noms(test.li_c('li-s1')) = 'Anna:3,Bob:4,Cleo:3,Dora:2,Gus:2', 'séance rattachée : Bob fusionné, nouveau jour pour tous');
select test.li_importer(test.li_cmd('li-s6', 'Jour 4', 27, 'li-o1', 'li-c1', 'li-f1', 'li-q1', 'Annulé'));
select test.verifier(jsonb_array_length(test.li_c('li-s1')->'seances') = 3, 'jour annulé : sorti de la liste');
select test.li_importer(test.li_cmd('li-s3', 'Jour 3', 20, 'li-o2', 'li-c2', 'li-f1', 'li-q1'));
select test.verifier(test.li_noms(test.li_c('li-s3', 'lire', '{}', 'omar')) = '', 'séance passée à un autre organisme : aucun nom ne suit');

-- ===== 7. Jours passés et fin de formation =====
update public.suivi_seances set debut = now() - interval '2 days', fin = now() - interval '47 hours' where notion_id = 'li-s1';
select test.verifier(test.li_noms(test.li_c('li-s2', 'retirer', jsonb_build_object('id', test.li_id(test.li_c('li-s2'), 'Cleo')))) = 'Anna:2,Bob:2,Cleo:1,Dora:1', 'retrait en cours de parcours : le jour passé reste');
select test.verifier(test.li_c('li-s2', 'ajouter', test.li_p('Cleo', 'Test', 'cleo@exemple.be'))->'fait'->>'ajoutes' = '1' and test.li_noms(test.li_c('li-s2')) ~ 'Cleo:2', 'elle peut revenir');
update public.suivi_seances set debut = now() - interval '2 days', fin = now() - interval '47 hours' where notion_id = 'li-s2';
select test.verifier(not (test.li_c('li-s2')->>'modifiable')::boolean, 'terminée : lecture seule');
select test.doit_echouer('select test.li_c(''li-s2'', ''ajouter'', test.li_p(''Tard'', ''Test''))', 'terminée');
select test.pf_qui('0f');
select test.verifier(test.li_noms(test.li_e('li-s2', true, 'retirer', jsonb_build_object('id', test.li_id(test.li_e('li-s2', true), 'Cleo')))) !~ 'Cleo', 'l''administration corrige encore');
select test.pf_qui('');

-- ===== 8. Accès coupé, effacement après 12 mois =====
update public.suivi_contacts set acces_coupe = true where notion_id = 'li-c1';
select test.doit_echouer('select test.li_c(''li-s2'')', 'expiré');
update public.suivi_contacts set acces_coupe = false where notion_id = 'li-c1';
select public.suivi_purger_inscrits();
select test.verifier(exists (select 1 from public.suivi_inscrits where prenom = 'Anna'), 'moins de 12 mois : gardé');
update public.suivi_seances set debut = now() - interval '13 months', fin = now() - interval '13 months' + interval '7 hours' where notion_id in ('li-s1', 'li-s2', 'li-s3', 'li-s6');
update public.suivi_inscrits_journal set le = now() - interval '13 months' where true;
select public.suivi_purger_inscrits();
select test.verifier(not exists (select 1 from public.suivi_inscrits where prenom <> 'Finn') and exists (select 1 from public.suivi_inscrits where prenom = 'Finn')
  and (select count(*) from public.suivi_inscrits_journal) = 1, 'après 12 mois : noms et historique effacés, les autres gardés');
