-- =============================================================================
-- REVOLia Live — Suivi client : accès par email validé (remplace le lien permanent)
-- =============================================================================
-- Décision de JF (20/12/2026) : un lien permanent qu'on peut transférer n'est pas assez sûr.
-- L'interlocuteur tape son adresse sur suivi.revolia.be. Si elle est validée (une personne
-- mise en « Contact suivi » d'une commande dans Notion, avec un email, accès non coupé),
-- il reçoit un lien valable 15 minutes et utilisable une seule fois. En l'ouvrant, il est
-- connecté sur cet appareil pendant 30 jours. Ni mot de passe, ni compte Supabase.
-- Les jetons ne sont jamais stockés en clair : seule leur empreinte SHA-256 est gardée.
-- Voir docs/SPEC-SUIVI-CLIENT.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Fin des liens permanents
-- -----------------------------------------------------------------------------
update public.suivi_liens set revoque_le = now() where revoque_le is null;
drop function if exists public.suivi_par_jeton(uuid);
drop function if exists public.suivi_admin_nouveau_lien(uuid);
drop function if exists public.suivi_admin_revoquer_lien(uuid);

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
-- Coupure manuelle par l'administration (la personne reste « Contact suivi » dans Notion).
alter table public.suivi_contacts add column acces_coupe boolean not null default false;

-- Lien de connexion envoyé par email : 15 minutes, une seule utilisation.
create table public.suivi_demandes_lien (
  id          uuid primary key default gen_random_uuid(),
  contact_id  uuid references public.suivi_contacts (id) on delete cascade,
  -- Adresse tapée (normalisée), gardée même inconnue, pour limiter les demandes répétées.
  email       text not null check (char_length(email) <= 254),
  jeton_hash  text unique,
  cree_le     timestamptz not null default now(),
  expire_le   timestamptz not null default now() + interval '15 minutes',
  utilise_le  timestamptz
);
create index on public.suivi_demandes_lien (email, cree_le desc);

-- Connexion d'un appareil : 30 jours, révocable.
create table public.suivi_connexions (
  id                 uuid primary key default gen_random_uuid(),
  contact_id         uuid not null references public.suivi_contacts (id) on delete cascade,
  jeton_hash         text not null unique,
  cree_le            timestamptz not null default now(),
  expire_le          timestamptz not null default now() + interval '30 days',
  derniere_visite_le timestamptz,
  revoquee_le        timestamptz
);
create index on public.suivi_connexions (contact_id);

alter table public.suivi_demandes_lien enable row level security;
alter table public.suivi_connexions    enable row level security;
revoke all on public.suivi_demandes_lien, public.suivi_connexions from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Outils
-- -----------------------------------------------------------------------------
-- Jeton aléatoire (2 × 122 bits) et son empreinte.
create or replace function public.suivi_nouveau_jeton()
returns text language sql volatile set search_path = '' as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
$$;

create or replace function public.suivi_empreinte(p_jeton text)
returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(coalesce(p_jeton, ''), 'UTF8')), 'hex')
$$;

-- Organismes qu'une personne peut suivre : ceux des commandes où elle est « Contact suivi »,
-- si l'organisme a le suivi client et si son accès n'est pas coupé.
create or replace function public.suivi_organismes_du_contact(p_contact uuid)
returns setof uuid language sql stable set search_path = '' as $$
  select distinct s.organisme_id
  from public.suivi_seances s
  join public.suivi_organismes o on o.id = s.organisme_id and o.suivi_client
  join public.suivi_contacts c on c.id = s.contact_id
  where s.contact_id = p_contact
    and not c.acces_coupe
    and coalesce(btrim(c.email), '') <> ''
    and not s.absente_de_notion
$$;

revoke execute on function public.suivi_nouveau_jeton(), public.suivi_empreinte(text),
  public.suivi_organismes_du_contact(uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Demande de lien (fonction Edge suivi-acces, service_role uniquement)
-- -----------------------------------------------------------------------------
-- Renvoie le jeton à envoyer par email, ou null (adresse inconnue, coupée, ou trop de demandes).
-- La fonction Edge répond toujours la même chose au navigateur : on ne peut pas deviner qui est client.
create or replace function public.suivi_demander_lien(p_email text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email   text := lower(btrim(left(coalesce(p_email, ''), 254)));
  v_contact public.suivi_contacts;
  v_jeton   text;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return null;
  end if;
  -- Limites : 3 demandes par adresse et par heure, 60 en tout par heure.
  if (select count(*) from public.suivi_demandes_lien
      where email = v_email and cree_le > now() - interval '1 hour') >= 3
     or (select count(*) from public.suivi_demandes_lien
         where cree_le > now() - interval '1 hour') >= 60 then
    return null;
  end if;

  select c.* into v_contact
  from public.suivi_contacts c
  where c.email = v_email
    and exists (select 1 from public.suivi_organismes_du_contact(c.id))
  order by c.maj_le desc
  limit 1;

  if v_contact.id is null then
    insert into public.suivi_demandes_lien (email) values (v_email);
    return null;
  end if;

  v_jeton := public.suivi_nouveau_jeton();
  insert into public.suivi_demandes_lien (contact_id, email, jeton_hash)
  values (v_contact.id, v_email, public.suivi_empreinte(v_jeton));
  return jsonb_build_object('jeton', v_jeton, 'email', v_contact.email, 'nom', v_contact.nom);
end $$;

revoke execute on function public.suivi_demander_lien(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_demander_lien(text) to service_role;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. Ouverture du lien reçu (navigateur, anon) → connexion de 30 jours
-- -----------------------------------------------------------------------------
create or replace function public.suivi_ouvrir_lien(p_jeton text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  d       public.suivi_demandes_lien;
  v_cnx   text;
begin
  select * into d from public.suivi_demandes_lien
  where jeton_hash = public.suivi_empreinte(p_jeton)
  for update;
  if d.id is null or d.utilise_le is not null or d.expire_le < now() or d.contact_id is null
     or not exists (select 1 from public.suivi_organismes_du_contact(d.contact_id)) then
    raise exception 'Ce lien n''est plus valable. Demandez-en un nouveau avec votre adresse email.' using errcode = 'P0002';
  end if;
  update public.suivi_demandes_lien set utilise_le = now() where id = d.id;
  v_cnx := public.suivi_nouveau_jeton();
  insert into public.suivi_connexions (contact_id, jeton_hash) values (d.contact_id, public.suivi_empreinte(v_cnx));
  return v_cnx;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Page de suivi (navigateur connecté, anon) : séances confirmées de ses organismes
-- -----------------------------------------------------------------------------
create or replace function public.suivi_mon_suivi(p_connexion text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  cnx public.suivi_connexions;
  ct  public.suivi_contacts;
begin
  select * into cnx from public.suivi_connexions
  where jeton_hash = public.suivi_empreinte(p_connexion) and revoquee_le is null and expire_le > now();
  if cnx.id is null or not exists (select 1 from public.suivi_organismes_du_contact(cnx.contact_id)) then
    raise exception 'Votre connexion a expiré. Saisissez à nouveau votre adresse email.' using errcode = 'P0002';
  end if;
  update public.suivi_connexions set derniere_visite_le = now() where id = cnx.id;
  select * into ct from public.suivi_contacts where id = cnx.contact_id;

  return jsonb_build_object(
    'personne', ct.nom,
    'email', ct.email,
    'maintenant', now(),
    'mis_a_jour_le', (select max(termine_le) from public.suivi_synchros where reussie),
    'organismes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'nom', o.nom,
        'seances', coalesce((
          select jsonb_agg(jsonb_build_object(
                   'id', s.id,
                   'titre', s.titre,
                   'sequence', sq.titre,
                   'sequence_id', s.sequence_id,
                   'statut', public.suivi_statut_client(s),
                   'debut', s.debut,
                   'fin', s.fin,
                   'horaire_a_confirmer', s.horaire_a_confirmer,
                   -- En ligne : jamais le lien de connexion, seulement « En ligne ».
                   'lieu', case when s.modalite = 'en_ligne' then null else s.lieu end,
                   'en_ligne', s.modalite = 'en_ligne',
                   'participants_prevus', s.participants_prevus,
                   'inscriptions_par', s.inscriptions_par,
                   'numero_po', s.numero_po
                 ) order by s.debut nulls last, s.titre)
          from public.suivi_seances s
          left join public.suivi_sequences sq on sq.id = s.sequence_id
          where s.organisme_id = o.id and public.suivi_statut_client(s) is not null), '[]'::jsonb)
      ) order by o.nom)
      from public.suivi_organismes o
      where o.id in (select public.suivi_organismes_du_contact(cnx.contact_id))), '[]'::jsonb));
end $$;

-- Déconnexion de cet appareil.
create or replace function public.suivi_se_deconnecter(p_connexion text)
returns void language sql volatile security definer set search_path = '' as $$
  update public.suivi_connexions set revoquee_le = now()
  where jeton_hash = public.suivi_empreinte(p_connexion) and revoquee_le is null;
$$;

revoke execute on function public.suivi_ouvrir_lien(text), public.suivi_mon_suivi(text),
  public.suivi_se_deconnecter(text) from public;
grant execute on function public.suivi_ouvrir_lien(text), public.suivi_mon_suivi(text),
  public.suivi_se_deconnecter(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4. Administration : personnes ayant accès, connexions, coupure
-- -----------------------------------------------------------------------------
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
                             where x.contact_id = c.id and x.revoquee_le is null and x.expire_le > now())
    ) order by c.nom)
    from public.suivi_contacts c
    where exists (select 1 from public.suivi_seances s
                  where s.contact_id = c.id and s.organisme_id = p_organisme and not s.absente_de_notion)
  ), '[]'::jsonb);
end $$;

-- Tableau de la console : la liste des personnes remplace le lien de l'organisme.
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
    'sans_organisme', public.suivi_admin_seances(null)
  ) into r;
  return r;
end $$;

-- Couper ou rendre l'accès d'une personne. Couper la déconnecte aussi de tous ses appareils.
create or replace function public.suivi_admin_regler_contact(p_contact uuid, p_acces boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  update public.suivi_contacts set acces_coupe = not p_acces where id = p_contact;
  if not found then raise exception 'Personne introuvable.' using errcode = 'P0002'; end if;
  if not p_acces then
    update public.suivi_connexions set revoquee_le = now() where contact_id = p_contact and revoquee_le is null;
  end if;
end $$;

-- Déconnecter une personne de tous ses appareils (elle peut redemander un lien).
create or replace function public.suivi_admin_deconnecter(p_contact uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  update public.suivi_connexions set revoquee_le = now() where contact_id = p_contact and revoquee_le is null;
end $$;

revoke execute on function public.suivi_admin_contacts(uuid), public.suivi_admin_tableau(),
  public.suivi_admin_regler_contact(uuid, boolean), public.suivi_admin_deconnecter(uuid) from public, anon;
grant execute on function public.suivi_admin_tableau(), public.suivi_admin_regler_contact(uuid, boolean),
  public.suivi_admin_deconnecter(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. RGPD : demandes gardées 30 jours, connexions 90 jours après leur fin
-- -----------------------------------------------------------------------------
create or replace function public.suivi_purger()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare nb_seances int; nb_contacts int; nb_synchros int; nb_demandes int; nb_connexions int;
begin
  delete from public.suivi_seances
  where coalesce(fin, debut, cree_le) < now() - interval '5 years';
  get diagnostics nb_seances = row_count;
  delete from public.suivi_contacts c
  where not exists (select 1 from public.suivi_seances s where s.contact_id = c.id);
  get diagnostics nb_contacts = row_count;
  delete from public.suivi_synchros where commence_le < now() - interval '30 days';
  get diagnostics nb_synchros = row_count;
  delete from public.suivi_demandes_lien where cree_le < now() - interval '30 days';
  get diagnostics nb_demandes = row_count;
  delete from public.suivi_connexions where least(expire_le, coalesce(revoquee_le, expire_le)) < now() - interval '90 days';
  get diagnostics nb_connexions = row_count;
  return jsonb_build_object('seances', nb_seances, 'contacts', nb_contacts, 'synchros', nb_synchros,
                            'demandes', nb_demandes, 'connexions', nb_connexions);
end $$;
revoke execute on function public.suivi_purger() from public, anon, authenticated;
