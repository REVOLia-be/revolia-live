-- Données FICTIVES des captures du guide. Le dépôt est public : jamais de vrai nom, client ou lieu de formation ici.
create or replace function auth.uid() returns uuid language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
                     nullif(current_setting('request.jwt.claims', true), '')::json->>'sub')::uuid $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login password 'banc' noinherit;
  end if;
end $$;
grant anon, authenticated to authenticator;

\set f '00000000-0000-0000-0000-0000000000f1'
insert into auth.users (id, email, is_anonymous) values (:'f', 'camille@exemple.be', false);
insert into public.formateurs (id, email, nom, actif) values (:'f', 'camille@exemple.be', 'Camille Exemple', true)
  on conflict (id) do update set nom = excluded.nom, actif = true;

-- Quiz principal : un exemple de chaque grand type de question.
insert into public.quiz (id, formateur_id, titre, description, code) values
  ('d0000000-0000-0000-0000-000000000001', :'f', 'Premiers pas avec l''IA', 'Quiz de la première demi-journée.', 'IA26');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes, explication) values
  ('d0000000-0000-0000-0000-000000000001', 1, 'qcm', 'Avant d''utiliser une réponse de l''IA, que vérifier en premier ?',
   '{"La longueur du texte","Les faits et les sources","Le ton employé","La rapidité de la réponse"}', 1, 60,
   'Une réponse peut être bien écrite et contenir des erreurs. On vérifie d''abord les faits.');
insert into public.questions (quiz_id, ordre, type, enonce, choix, duree_secondes) values
  ('d0000000-0000-0000-0000-000000000001', 2, 'sondage', 'À quoi te sert surtout l''IA aujourd''hui ?',
   '{"Écrire des e-mails","Résumer des documents","Chercher des idées","Je ne l''utilise pas encore"}', 60);
insert into public.questions (quiz_id, ordre, type, enonce, duree_secondes, max_reponses) values
  ('d0000000-0000-0000-0000-000000000001', 3, 'ouverte', 'Une idée pour utiliser l''IA dès lundi ?', 90, 2);
insert into public.questions (id, quiz_id, ordre, type, enonce, explication) values
  ('d0000000-0000-0000-0000-0000000000a4', 'd0000000-0000-0000-0000-000000000001', 4, 'atelier', 'Écrire ton premier prompt', 'Suis les étapes sur ton téléphone, à ton rythme.');
insert into public.etapes_atelier (question_id, ordre, titre, consigne, prompts, rendu_attendu) values
  ('d0000000-0000-0000-0000-0000000000a4', 1, 'Lire l''exemple', 'Lis le prompt d''exemple, puis copie-le dans ton IA.',
   '[{"titre":"Résumer un e-mail","texte":"Résume cet e-mail en trois phrases, puis liste ce que je dois faire."}]'::jsonb, false),
  ('d0000000-0000-0000-0000-0000000000a4', 2, 'Écrire le tien', 'Écris un prompt pour une tâche que tu fais chaque semaine.', '[]'::jsonb, true),
  ('d0000000-0000-0000-0000-0000000000a4', 3, 'Améliorer', 'Demande une réponse plus courte et compare.', '[]'::jsonb, false);
insert into public.questions (quiz_id, ordre, type, enonce, duree_secondes) values
  ('d0000000-0000-0000-0000-000000000001', 5, 'nuage', 'Un mot pour résumer la journée ?', 60);

insert into public.quiz (id, formateur_id, titre, code) values
  ('d0000000-0000-0000-0000-000000000002', :'f', 'Repérer une arnaque par e-mail', 'ARNAQUE');
insert into public.questions (quiz_id, ordre, type, enonce, choix, bonne_reponse, duree_secondes) values
  ('d0000000-0000-0000-0000-000000000002', 1, 'qcm', 'Un fournisseur t''annonce un nouveau compte bancaire. Que fais-tu ?',
   '{"Je l''appelle au numéro que je connais","Je paie sans attendre","Je réponds au message"}', 0, 45);

-- Sessions passées, pour la page « Sessions ».
insert into public.sessions (id, formateur_id, quiz_id, titre, code, etat, cree_le, terminee_le) values
  ('e0000000-0000-0000-0000-000000000001', :'f', 'd0000000-0000-0000-0000-000000000001', 'Premiers pas avec l''IA', 'IA26', 'terminee', now() - interval '6 days', now() - interval '6 days' + interval '3 hours'),
  ('e0000000-0000-0000-0000-000000000002', :'f', 'd0000000-0000-0000-0000-000000000002', 'Repérer une arnaque par e-mail', 'ARNAQUE', 'terminee', now() - interval '13 days', now() - interval '13 days' + interval '1 hour');
with p as (
  select s, gen_random_uuid() u, 'Personne ' || g pseudo from
    (values ('e0000000-0000-0000-0000-000000000001'::uuid, 14), ('e0000000-0000-0000-0000-000000000002'::uuid, 9)) v(s, n), generate_series(1, v.n) g
), u as (insert into auth.users (id, is_anonymous) select u, true from p returning id)
insert into public.participants (session_id, utilisateur_id, pseudo) select s, u, pseudo from p;

-- Planning : dates calculées à partir d'aujourd'hui, pour rester « à venir » à chaque nouvelle série de captures.
insert into public.suivi_organismes (notion_id, nom) values ('o1', 'Centre Exemple'), ('o2', 'Institut Modèle');
insert into public.suivi_formateurs (notion_id, nom, email) values ('f1', 'Camille Exemple', 'camille@exemple.be');
insert into public.suivi_seances (notion_id, organisme_id, titre, statut_notion, debut, fin, horaire_a_confirmer, lieu, modalite, participants_prevus, deja_confirmee, formateur_ids)
select v.n, o.id, v.titre, v.statut,
       (current_date + v.jours + time '09:00') at time zone 'Europe/Brussels', (current_date + v.jours + v.fin) at time zone 'Europe/Brussels',
       false, v.lieu, v.modalite, v.nb, true, array(select id from public.suivi_formateurs)
from (values
  ('s1', 'o1', 'Premiers pas avec l''IA, jour 1', 'Confirmé', 13, time '12:00', 'Rue de l''Exemple 1, Namur', 'presentiel', 12),
  ('s2', 'o1', 'Premiers pas avec l''IA, jour 2', 'Confirmé', 20, time '12:00', 'Rue de l''Exemple 1, Namur', 'presentiel', 12),
  ('s3', 'o2', 'Écrire de bons prompts', 'Confirmé', 28, time '16:00', null, 'en_ligne', 15),
  ('s4', 'o2', 'Découvrir l''IA au bureau', 'Annulé', 34, time '12:00', 'Avenue du Modèle 5, Liège', 'presentiel', 10)
) v(n, org, titre, statut, jours, fin, lieu, modalite, nb) join public.suivi_organismes o on o.notion_id = v.org;
