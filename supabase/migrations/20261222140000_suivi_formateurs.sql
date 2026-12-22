-- =============================================================================
-- REVOLia Live — Suivi client : formateur de chaque séance et ses rappels
-- =============================================================================
-- Demande de JF du 22/12/2026. Le formateur vient du champ « Formateurs » de la base Notion
-- « Commandes » (relation vers la base « Formateurs »). Un formateur dont les rappels sont
-- activés reçoit un email 7 jours et 2 jours avant chaque séance confirmée, quel que soit le
-- mode d'emails de l'organisme (un organisme réglé sur « Jamais » ne reçoit toujours rien).
-- Le client ne voit jamais le nom du formateur. Voir docs/SPEC-SUIVI-CLIENT.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Données
-- -----------------------------------------------------------------------------
create table public.suivi_formateurs (
  id               uuid primary key default gen_random_uuid(),
  notion_id        text not null unique,
  nom              text not null default '',
  email            text check (email is null or char_length(email) <= 254),
  -- Rappels par email : éteints tant que l'administration ne les active pas.
  rappels          boolean not null default false,
  absent_de_notion boolean not null default false,
  maj_le           timestamptz not null default now()
);
alter table public.suivi_formateurs enable row level security;
revoke all on public.suivi_formateurs from public, anon, authenticated;

alter table public.suivi_seances add column formateur_ids uuid[] not null default '{}';

-- Un email est destiné à un contact OU à un formateur.
alter table public.suivi_emails
  add column formateur_id uuid references public.suivi_formateurs (id) on delete cascade,
  drop constraint suivi_emails_type_check,
  add constraint suivi_emails_type_check check (type in
    ('confirmation', 'rappel_j7', 'rappel_j2', 'modification', 'annulation', 'formateur_j7', 'formateur_j2')),
  add constraint suivi_emails_formateur_check check ((type in ('formateur_j7', 'formateur_j2')) = (formateur_id is not null));
create index suivi_emails_formateur_id_idx on public.suivi_emails (formateur_id);

-- -----------------------------------------------------------------------------
-- 2. Import : la liste des formateurs et ceux de chaque séance
-- -----------------------------------------------------------------------------
-- L'import existant reste tel quel ; on le complète dans la même transaction.
-- p_donnees.formateurs absent ou null = base « Formateurs » illisible : on ne touche à rien.
alter function public.suivi_importer(jsonb) rename to suivi_importer_avec_contacts;
revoke execute on function public.suivi_importer_avec_contacts(jsonb) from public, anon, authenticated;

create or replace function public.suivi_importer(p_donnees jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb;
begin
  r := public.suivi_importer_avec_contacts(p_donnees);
  if jsonb_typeof(p_donnees->'formateurs') is distinct from 'array' then return r; end if;

  insert into public.suivi_formateurs (notion_id, nom, email)
  select x->>'notion_id', left(coalesce(x->>'nom', ''), 200),
         nullif(lower(btrim(left(coalesce(x->>'email', ''), 254))), '')
  from jsonb_array_elements(p_donnees->'formateurs') x
  where coalesce(x->>'notion_id', '') <> ''
  on conflict (notion_id) do update
    set nom = excluded.nom, email = excluded.email, absent_de_notion = false, maj_le = now()
    where (public.suivi_formateurs.nom, public.suivi_formateurs.email, public.suivi_formateurs.absent_de_notion)
          is distinct from (excluded.nom, excluded.email, false);

  update public.suivi_formateurs f set absent_de_notion = true, maj_le = now()
  where not f.absent_de_notion
    and not exists (select 1 from jsonb_array_elements(p_donnees->'formateurs') x where x->>'notion_id' = f.notion_id);

  update public.suivi_seances s
  set formateur_ids = coalesce((
        select array_agg(f.id order by x.n)
        from jsonb_array_elements_text(l->'formateurs') with ordinality x(v, n)
        join public.suivi_formateurs f on f.notion_id = x.v), '{}')
  from jsonb_array_elements(coalesce(p_donnees->'seances', '[]')) l
  where s.notion_id = l->>'notion_id' and jsonb_typeof(l->'formateurs') = 'array';

  -- Fiche supprimée dans Notion et plus utilisée nulle part : rien à garder.
  delete from public.suivi_formateurs f
  where f.absent_de_notion
    and not exists (select 1 from public.suivi_seances s where f.id = any (s.formateur_ids))
    and not exists (select 1 from public.suivi_emails e where e.formateur_id = f.id);
  return r;
end $$;
revoke execute on function public.suivi_importer(jsonb) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Préparation des rappels aux formateurs
-- -----------------------------------------------------------------------------
-- Rappels qui ont un sens aujourd'hui : séance confirmée à venir, formateur attribué et joignable.
-- La date est dans la clé : une séance déplacée redonne droit à ses rappels.
create or replace function public.suivi_rappels_formateurs()
returns table (cle text, type text, organisme_id uuid, formateur_id uuid, seance_id uuid, envoyer_apres timestamptz)
language sql stable set search_path = '' as $$
  with auj as (select (now() at time zone 'Europe/Brussels')::date as d),
  cibles as (
    select s.id as seance, s.organisme_id as org, f.id as formateur, j.jour,
           public.suivi_jour_rappel(j.jour, 7) as j7, public.suivi_jour_rappel(j.jour, 2) as j2
    from public.suivi_seances s
    join public.suivi_formateurs f on f.id = any (s.formateur_ids)
      and f.rappels and not f.absent_de_notion and coalesce(btrim(f.email), '') <> ''
    cross join lateral (select (s.debut at time zone 'Europe/Brussels')::date as jour) j
    where s.debut > now() and not s.absente_de_notion and public.suivi_statut_client(s) = 'confirmee')
  -- Attribué tard, le formateur reçoit quand même son premier rappel, tant que le second n'est pas dû.
  select format('formateur_j7:%s:%s:%s', c.seance, c.formateur, c.jour), 'formateur_j7', c.org, c.formateur, c.seance,
         (c.j7 + time '08:00') at time zone 'Europe/Brussels'
  from cibles c, auj where auj.d >= c.j7 and auj.d < c.j2
  union all
  select format('formateur_j2:%s:%s:%s', c.seance, c.formateur, c.jour), 'formateur_j2', c.org, c.formateur, c.seance,
         (c.j2 + time '08:00') at time zone 'Europe/Brussels'
  from cibles c, auj where auj.d >= c.j2 and auj.d < c.jour
$$;
revoke execute on function public.suivi_rappels_formateurs() from public, anon, authenticated;

alter function public.suivi_preparer_emails() rename to suivi_preparer_emails_clients;
revoke execute on function public.suivi_preparer_emails_clients() from public, anon, authenticated;

create or replace function public.suivi_preparer_emails()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  r  jsonb;
  nb int;
begin
  -- D'abord le ménage : un rappel pas encore parti qui n'a plus de sens (autre formateur, date
  -- changée, séance annulée, rappels éteints) est effacé, et pourra être préparé à nouveau.
  delete from public.suivi_emails e
  where e.formateur_id is not null and e.statut in ('a_valider', 'programme')
    and not exists (select 1 from public.suivi_rappels_formateurs() x where x.cle = e.cle);

  insert into public.suivi_emails (cle, type, organisme_id, formateur_id, seance_ids, statut, envoyer_apres)
  select x.cle, x.type, x.organisme_id, x.formateur_id, array[x.seance_id], 'programme', greatest(x.envoyer_apres, now())
  from public.suivi_rappels_formateurs() x
  on conflict (cle) do nothing;
  get diagnostics nb = row_count;

  r := public.suivi_preparer_emails_clients();
  return jsonb_build_object('prepares', (r->>'prepares')::int + nb);
end $$;
revoke execute on function public.suivi_preparer_emails() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Ce qui empêche un email de partir, et son contenu
-- -----------------------------------------------------------------------------
alter function public.suivi_email_blocage(public.suivi_emails) rename to suivi_email_blocage_client;
revoke execute on function public.suivi_email_blocage_client(public.suivi_emails) from public, anon, authenticated;

create or replace function public.suivi_email_blocage(e public.suivi_emails)
returns text language plpgsql stable set search_path = '' as $$
declare
  f public.suivi_formateurs;
begin
  if e.formateur_id is null then return public.suivi_email_blocage_client(e); end if;
  select * into f from public.suivi_formateurs where id = e.formateur_id;
  if coalesce(btrim(f.email), '') = '' then return 'Pas d''adresse email pour ce formateur dans Notion.'; end if;
  if f.absent_de_notion then return 'Ce formateur n''est plus dans Notion.'; end if;
  if not f.rappels then return 'Les rappels de ce formateur sont désactivés.'; end if;
  if not exists (
    select 1 from public.suivi_seances s
    where s.id = any (e.seance_ids) and f.id = any (s.formateur_ids) and s.debut > now()
      and not s.absente_de_notion and public.suivi_statut_client(s) = 'confirmee') then
    return 'La séance n''est plus confirmée, a changé de formateur ou est passée.';
  end if;
  return null;
end $$;
revoke execute on function public.suivi_email_blocage(public.suivi_emails) from public, anon, authenticated;

-- Identique à la version précédente, sauf le destinataire (contact ou formateur).
create or replace function public.suivi_email_donnees(p_email uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.suivi_emails;
begin
  select * into e from public.suivi_emails where id = p_email;
  if e.id is null then return null; end if;
  return jsonb_build_object(
    'id', e.id,
    'type', e.type,
    'statut', e.statut,
    'details', e.details,
    'bloque', public.suivi_email_blocage(e),
    'destinataire', case when e.formateur_id is null
      then (select jsonb_build_object('nom', c.nom, 'email', c.email) from public.suivi_contacts c where c.id = e.contact_id)
      else (select jsonb_build_object('nom', f.nom, 'email', f.email) from public.suivi_formateurs f where f.id = e.formateur_id) end,
    'organisme', (select o.nom from public.suivi_organismes o where o.id = e.organisme_id),
    'reglages', (select jsonb_build_object('repondre_a', g.repondre_a, 'copie_cachee', g.copie_cachee, 'signature', g.signature)
                 from public.suivi_reglages g),
    'seances', coalesce((
      select jsonb_agg(jsonb_build_object(
        'titre', s.titre,
        'sequence', sq.titre,
        'debut', s.debut,
        'fin', s.fin,
        'horaire_a_confirmer', s.horaire_a_confirmer,
        'lieu', case when s.modalite = 'en_ligne' then null else s.lieu end,
        'en_ligne', s.modalite = 'en_ligne',
        'participants_prevus', s.participants_prevus,
        'numero_po', s.numero_po,
        'inscriptions_par', s.inscriptions_par,
        'participants_remplis', s.participants_remplis
      ) order by s.debut nulls last)
      from public.suivi_seances s
      left join public.suivi_sequences sq on sq.id = s.sequence_id
      where s.id = any (e.seance_ids) and not s.absente_de_notion), '[]'::jsonb));
end $$;
revoke execute on function public.suivi_email_donnees(uuid) from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_importer(jsonb), public.suivi_preparer_emails(),
      public.suivi_email_donnees(uuid) to service_role;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Console d'administration
-- -----------------------------------------------------------------------------
-- Activer ou couper les rappels d'un formateur.
create or replace function public.suivi_admin_regler_formateur(p_formateur uuid, p_rappels boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare f public.suivi_formateurs;
begin
  perform public.suivi_exiger_admin();
  select * into f from public.suivi_formateurs where id = p_formateur;
  if f.id is null then raise exception 'Formateur introuvable. Recharge la page.' using errcode = 'P0002'; end if;
  if p_rappels and coalesce(btrim(f.email), '') = '' then
    raise exception 'Ce formateur n''a pas d''email. Ajoute-le dans sa fiche Notion, synchronise, puis recommence.' using errcode = '22023';
  end if;
  update public.suivi_formateurs set rappels = coalesce(p_rappels, false), maj_le = now() where id = p_formateur;
end $$;

-- Commande Notion visée par un changement de formateur, après contrôles (p_formateur null = aucun).
create or replace function public.suivi_admin_formateur_cible(p_seance uuid, p_formateur uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.suivi_seances;
  f public.suivi_formateurs;
begin
  perform public.suivi_exiger_admin();
  select * into s from public.suivi_seances where id = p_seance and not absente_de_notion;
  if s.id is null then raise exception 'Séance introuvable. Recharge la page.' using errcode = 'P0002'; end if;
  if p_formateur is not null then
    select * into f from public.suivi_formateurs where id = p_formateur and not absent_de_notion;
    if f.id is null then raise exception 'Formateur introuvable. Recharge la page.' using errcode = 'P0002'; end if;
  end if;
  return jsonb_build_object('seance', s.notion_id, 'formateur', f.notion_id);
end $$;

-- Séances, tableau et emails : mêmes fonctions qu'avant, avec les formateurs en plus.
create or replace function public.suivi_admin_seances(p_organisme uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'notion_id', s.notion_id,
      'titre', s.titre,
      'sequence', sq.titre,
      'sequence_id', s.sequence_id,
      'statut_notion', s.statut_notion,
      'statut_client', public.suivi_statut_client(s),
      'debut', s.debut,
      'fin', s.fin,
      'horaire_a_confirmer', s.horaire_a_confirmer,
      'lieu', s.lieu,
      'en_ligne', s.modalite = 'en_ligne',
      'participants_prevus', s.participants_prevus,
      'inscriptions_par', s.inscriptions_par,
      'numero_po', s.numero_po,
      'contact', (select jsonb_build_object('nom', c.nom, 'email', c.email) from public.suivi_contacts c where c.id = s.contact_id),
      'contacts', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nom', c.nom, 'email', c.email) order by c.nom)
                            from public.suivi_contacts c where c.id = any (s.contact_ids)), '[]'::jsonb),
      'formateurs', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'nom', f.nom) order by f.nom)
                              from public.suivi_formateurs f where f.id = any (s.formateur_ids)), '[]'::jsonb),
      'alertes', to_jsonb(public.suivi_alertes(s))
    ) order by s.debut nulls last, s.titre)
    from public.suivi_seances s
    left join public.suivi_sequences sq on sq.id = s.sequence_id
    where not s.absente_de_notion
      and coalesce(s.fin, s.debut, now()) >= now() - interval '1 day'
      and (case when p_organisme is null then s.organisme_id is null else s.organisme_id = p_organisme end)
  ), '[]'::jsonb);
end $$;

create or replace function public.suivi_admin_tableau()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.suivi_exiger_admin();
  select jsonb_build_object(
    'derniere_synchro', (select to_jsonb(x) from (
        select commence_le, termine_le, reussie, nb_lignes, message
        from public.suivi_synchros order by id desc limit 1) x),
    'derniere_reussie', (select max(termine_le) from public.suivi_synchros where reussie),
    'organismes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id,
        'nom', o.nom,
        'suivi_client', o.suivi_client,
        'mode_email', o.mode_email,
        'contacts', public.suivi_admin_contacts(o.id),
        'seances', public.suivi_admin_seances(o.id)
      ) order by (select min(s.debut) from public.suivi_seances s
                  where s.organisme_id = o.id and s.debut >= now() - interval '1 day' and not s.absente_de_notion) nulls last, o.nom)
      from public.suivi_organismes o
      where exists (select 1 from public.suivi_seances s where s.organisme_id = o.id)), '[]'::jsonb),
    'sans_organisme', public.suivi_admin_seances(null),
    -- Vide tant que la base « Formateurs » de Notion n'est pas partagée avec l'application.
    'formateurs', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'nom', f.nom, 'email', f.email, 'rappels', f.rappels) order by f.nom)
      from public.suivi_formateurs f where not f.absent_de_notion), '[]'::jsonb)
  ) into r;
  return r;
end $$;

create or replace function public.suivi_admin_emails()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return jsonb_build_object(
    'reglages', (select jsonb_build_object('repondre_a', g.repondre_a, 'copie_cachee', g.copie_cachee,
                                           'signature', g.signature, 'emails_depuis', g.emails_depuis)
                 from public.suivi_reglages g),
    'a_envoyer', coalesce((
      select jsonb_agg(x order by x->>'envoyer_apres') from (
        select jsonb_build_object(
          'id', e.id, 'type', e.type, 'statut', e.statut, 'envoyer_apres', e.envoyer_apres,
          'organisme', o.nom, 'contact', coalesce(f.nom, c.nom), 'email', coalesce(f.email, c.email), 'raison', e.raison,
          'bloque', public.suivi_email_blocage(e),
          'seances', (select jsonb_agg(jsonb_build_object('titre', s.titre, 'debut', s.debut) order by s.debut)
                      from public.suivi_seances s where s.id = any (e.seance_ids))) x
        from public.suivi_emails e
        left join public.suivi_organismes o on o.id = e.organisme_id
        left join public.suivi_contacts c on c.id = e.contact_id
        left join public.suivi_formateurs f on f.id = e.formateur_id
        where e.statut in ('a_valider', 'programme', 'en_cours')) t(x)), '[]'::jsonb),
    'envoyes', coalesce((
      select jsonb_agg(x order by x->>'quand' desc) from (
        select jsonb_build_object(
          'id', e.id, 'type', e.type, 'statut', e.statut,
          'quand', coalesce(e.envoye_le, e.decide_le, e.cree_le),
          'organisme', o.nom, 'contact', coalesce(f.nom, c.nom), 'email', coalesce(e.destinataire, f.email, c.email), 'erreur', e.erreur,
          'seances', (select jsonb_agg(jsonb_build_object('titre', s.titre, 'debut', s.debut) order by s.debut)
                      from public.suivi_seances s where s.id = any (e.seance_ids))) x
        from public.suivi_emails e
        left join public.suivi_organismes o on o.id = e.organisme_id
        left join public.suivi_contacts c on c.id = e.contact_id
        left join public.suivi_formateurs f on f.id = e.formateur_id
        where e.statut in ('envoye', 'erreur', 'ecarte')
        order by coalesce(e.envoye_le, e.decide_le, e.cree_le) desc
        limit 50) t(x)), '[]'::jsonb));
end $$;

revoke execute on function public.suivi_admin_regler_formateur(uuid, boolean), public.suivi_admin_formateur_cible(uuid, uuid)
  from public, anon;
grant execute on function public.suivi_admin_regler_formateur(uuid, boolean), public.suivi_admin_formateur_cible(uuid, uuid)
  to authenticated;
