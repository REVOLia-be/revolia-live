-- =============================================================================
-- REVOLia Live — Suivi client : abonnement agenda (Google Agenda, Outlook, Apple…)
-- =============================================================================
-- Décision de JF du 22/12/2026. Un agenda ne sait pas se connecter par email : il lui faut une
-- adresse secrète qui fonctionne en permanence. Elle est réservée à l'agenda :
--   - créée seulement si la personne connectée la demande, une adresse par agenda (5 au plus) ;
--   - elle ne donne que titre, date, horaire et lieu des séances confirmées (ou annulées après
--     confirmation) ; jamais la page de suivi, un montant, un lien de réunion ni un nom ;
--   - arrêtée par la personne, par l'administration, quand l'accès de la personne est coupé, ou
--     toute seule après 90 jours sans lecture.
-- Seule l'empreinte de l'adresse est gardée. Voir docs/SPEC-SUIVI-CLIENT.md.
-- =============================================================================

create table public.suivi_agendas (
  id                   uuid primary key default gen_random_uuid(),
  contact_id           uuid not null references public.suivi_contacts (id) on delete cascade,
  type                 text not null check (type in ('google', 'outlook', 'apple', 'autre')),
  jeton_hash           text not null unique,
  cree_le              timestamptz not null default now(),
  derniere_lecture_le  timestamptz,
  arrete_le            timestamptz
);
create index on public.suivi_agendas (contact_id);
alter table public.suivi_agendas enable row level security;
revoke all on public.suivi_agendas from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Outils
-- -----------------------------------------------------------------------------
create or replace function public.suivi_agenda_actif(a public.suivi_agendas)
returns boolean language sql stable set search_path = '' as $$
  select a.arrete_le is null and coalesce(a.derniere_lecture_le, a.cree_le) > now() - interval '90 days'
$$;

-- Personne connectée à la page de suivi (même contrôle que suivi_mon_suivi).
create or replace function public.suivi_contact_connecte(p_connexion text)
returns uuid language plpgsql stable set search_path = '' as $$
declare v uuid;
begin
  select contact_id into v from public.suivi_connexions
  where jeton_hash = public.suivi_empreinte(p_connexion) and revoquee_le is null and expire_le > now();
  if v is null or not exists (select 1 from public.suivi_organismes_du_contact(v)) then
    raise exception 'Votre connexion a expiré. Saisissez à nouveau votre adresse email.' using errcode = 'P0002';
  end if;
  return v;
end $$;

revoke execute on function public.suivi_agenda_actif(public.suivi_agendas), public.suivi_contact_connecte(text)
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Page de suivi : voir, créer, arrêter ses abonnements (navigateur connecté, anon)
-- -----------------------------------------------------------------------------
create or replace function public.suivi_mes_agendas(p_connexion text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_contact uuid := public.suivi_contact_connecte(p_connexion);
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'type', a.type, 'cree_le', a.cree_le, 'derniere_lecture_le', a.derniere_lecture_le)
                     order by a.cree_le)
    from public.suivi_agendas a where a.contact_id = v_contact and public.suivi_agenda_actif(a)), '[]'::jsonb);
end $$;

-- Renvoie le jeton de l'adresse : montré une seule fois, il n'est gardé nulle part en clair.
create or replace function public.suivi_creer_agenda(p_connexion text, p_type text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact uuid := public.suivi_contact_connecte(p_connexion);
  v_jeton   text;
begin
  if p_type is null or p_type not in ('google', 'outlook', 'apple', 'autre') then
    raise exception 'Choisissez d''abord votre agenda.' using errcode = '22023';
  end if;
  -- Une création à la fois par personne : la limite tient même si l'on clique deux fois.
  perform 1 from public.suivi_contacts where id = v_contact for update;
  if (select count(*) from public.suivi_agendas a where a.contact_id = v_contact and public.suivi_agenda_actif(a)) >= 5 then
    raise exception 'Vous avez déjà 5 agendas synchronisés. Arrêtez-en un pour en ajouter un autre.' using errcode = '22023';
  end if;
  v_jeton := public.suivi_nouveau_jeton();
  insert into public.suivi_agendas (contact_id, type, jeton_hash) values (v_contact, p_type, public.suivi_empreinte(v_jeton));
  return v_jeton;
end $$;

create or replace function public.suivi_arreter_agenda(p_connexion text, p_agenda uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_contact uuid := public.suivi_contact_connecte(p_connexion);
begin
  update public.suivi_agendas set arrete_le = now() where id = p_agenda and contact_id = v_contact and arrete_le is null;
end $$;

revoke execute on function public.suivi_mes_agendas(text), public.suivi_creer_agenda(text, text),
  public.suivi_arreter_agenda(text, uuid) from public;
grant execute on function public.suivi_mes_agendas(text), public.suivi_creer_agenda(text, text),
  public.suivi_arreter_agenda(text, uuid) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Lecture par l'agenda (fonction Edge suivi-agenda, service_role uniquement)
-- -----------------------------------------------------------------------------
-- null = adresse inconnue. Abonnement arrêté ou accès coupé : une liste vide, pour que les
-- séances disparaissent de l'agenda (une erreur y laisserait les anciennes).
create or replace function public.suivi_agenda_flux(p_jeton text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare a public.suivi_agendas;
begin
  select * into a from public.suivi_agendas where jeton_hash = public.suivi_empreinte(p_jeton);
  if a.id is null then return null; end if;
  if not public.suivi_agenda_actif(a) then return '[]'::jsonb; end if;
  -- Une écriture par heure au plus : certains agendas relisent très souvent.
  update public.suivi_agendas set derniere_lecture_le = now()
  where id = a.id and (derniere_lecture_le is null or derniere_lecture_le < now() - interval '1 hour');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', x.id,
             'titre', x.titre,
             'annulee', x.statut = 'annulee',
             'debut', x.debut,
             'fin', x.fin,
             'horaire_a_confirmer', x.horaire_a_confirmer,
             'en_ligne', x.en_ligne,
             'lieu', case when x.en_ligne then null else x.lieu end,
             'modifie_le', x.modifie_le) order by x.debut, x.titre)
    from (
      select s.id, s.titre, s.debut, s.fin, s.horaire_a_confirmer, s.lieu,
             public.suivi_statut_client(s) as statut,
             -- Une adresse de réunion encodée à la place du lieu ne sort jamais.
             (s.modalite is not distinct from 'en_ligne'
               or coalesce(s.lieu, '') ~* 'https?://|www\.|zoom|teams\.|meet\.google') as en_ligne,
             coalesce(s.notion_modifie_le, s.cree_le) as modifie_le
      from public.suivi_seances s
      where s.organisme_id in (select public.suivi_organismes_du_contact(a.contact_id))
        and s.debut >= now() - interval '3 months') x
    where x.statut is not null), '[]'::jsonb);
end $$;
revoke execute on function public.suivi_agenda_flux(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_agenda_flux(text) to service_role;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Administration : agendas de chaque personne, arrêt
-- -----------------------------------------------------------------------------
create or replace function public.suivi_admin_arreter_agendas(p_contact uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  update public.suivi_agendas set arrete_le = now() where contact_id = p_contact and arrete_le is null;
end $$;
revoke execute on function public.suivi_admin_arreter_agendas(uuid) from public, anon;
grant execute on function public.suivi_admin_arreter_agendas(uuid) to authenticated;

-- Couper l'accès arrête aussi les agendas, pour de bon : rendre l'accès ne les rallume pas.
create or replace function public.suivi_admin_regler_contact(p_contact uuid, p_acces boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  update public.suivi_contacts set acces_coupe = not p_acces where id = p_contact;
  if not found then raise exception 'Personne introuvable.' using errcode = 'P0002'; end if;
  if not p_acces then
    update public.suivi_connexions set revoquee_le = now() where contact_id = p_contact and revoquee_le is null;
    update public.suivi_agendas set arrete_le = now() where contact_id = p_contact and arrete_le is null;
  end if;
end $$;

-- Comme avant, avec le nombre d'agendas synchronisés et leur dernière lecture.
create or replace function public.suivi_admin_contacts(p_organisme uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id,
      'nom', c.nom,
      'email', c.email,
      'acces_coupe', c.acces_coupe,
      'derniere_visite_le', (select max(coalesce(x.derniere_visite_le, x.cree_le)) from public.suivi_connexions x where x.contact_id = c.id),
      'connexions_actives', (select count(*) from public.suivi_connexions x
                             where x.contact_id = c.id and x.revoquee_le is null and x.expire_le > now()),
      'agendas_actifs', (select count(*) from public.suivi_agendas a where a.contact_id = c.id and public.suivi_agenda_actif(a)),
      'agenda_lu_le', (select max(a.derniere_lecture_le) from public.suivi_agendas a where a.contact_id = c.id and public.suivi_agenda_actif(a))
    ) order by c.nom)
    from public.suivi_contacts c
    where exists (select 1 from public.suivi_seances s
                  where c.id = any (s.contact_ids) and s.organisme_id = p_organisme and not s.absente_de_notion)
  ), '[]'::jsonb);
end $$;

-- -----------------------------------------------------------------------------
-- 4. RGPD : abonnements effacés 90 jours après leur fin (la purge existante reste telle quelle)
-- -----------------------------------------------------------------------------
create or replace function public.suivi_purger_agendas()
returns int language plpgsql volatile security definer set search_path = '' as $$
declare nb int;
begin
  delete from public.suivi_agendas
  where least(coalesce(arrete_le, 'infinity'), coalesce(derniere_lecture_le, cree_le) + interval '90 days') < now() - interval '90 days';
  get diagnostics nb = row_count;
  return nb;
end $$;
revoke execute on function public.suivi_purger_agendas() from public, anon, authenticated;
select cron.schedule('revolia-live-suivi-purge-agendas', '37 3 * * *', 'select public.suivi_purger_agendas()');
