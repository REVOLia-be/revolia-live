-- =============================================================================
-- REVOLia Live — Suivi client, jalon 2 : emails aux interlocuteurs
-- =============================================================================
-- Plan validé par JF le 21/12/2026. Cinq emails (vouvoiement, couleurs REVOLia) :
--   confirmation, rappel J-7, rappel J-2, modification, annulation.
-- Chaque organisme a un mode : 'automatique' (confirmation et rappels partent seuls),
-- 'a_valider' (tout attend dans la liste « À envoyer » de la console) ou 'jamais'.
-- Modifications et annulations attendent TOUJOURS la validation de l'administration.
-- La base prépare les emails (suivi_preparer_emails) ; la fonction Edge suivi-emails
-- les met en forme et les envoie via Resend. Chaque email n'est envoyé qu'une fois (clé unique).
-- Aucun lien secret dans les emails : ils renvoient vers suivi.revolia.be.
-- Plusieurs « Contact suivi » sur une commande : chacun reçoit son propre email.
-- Voir docs/SPEC-SUIVI-CLIENT.md.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tables
-- -----------------------------------------------------------------------------
-- Tous les « Contact suivi » d'une séance (contact_id reste le premier, pour l'affichage).
alter table public.suivi_seances
  add column contact_ids uuid[] not null default '{}',
  -- Cases tenues à la main dans Notion : pas de doublon avec un envoi déjà fait (Gmail).
  add column rappel_envoye_notion boolean not null default false,
  add column confirmation_notion boolean not null default false;
update public.suivi_seances set contact_ids = array[contact_id] where contact_id is not null;

-- Réglages des emails (une seule ligne). Les adresses ne sont jamais écrites dans le dépôt.
create table public.suivi_reglages (
  id            boolean primary key default true check (id),
  -- Adresse qui reçoit les réponses des clients (en-tête Reply-To).
  repondre_a    text check (repondre_a is null or char_length(repondre_a) <= 254),
  -- Copie cachée de chaque email (l'administration).
  copie_cachee  text check (copie_cachee is null or char_length(copie_cachee) <= 254),
  signature     text not null default 'Jean-François Culot — REVOLia' check (char_length(signature) <= 200),
  -- Rien n'est préparé pour ce qui s'est passé avant la mise en ligne des emails.
  emails_depuis timestamptz not null default now(),
  maj_le        timestamptz not null default now()
);
insert into public.suivi_reglages default values;

create table public.suivi_emails (
  id            uuid primary key default gen_random_uuid(),
  -- Une clé par email possible : on ne prépare jamais deux fois le même.
  cle           text not null unique,
  type          text not null check (type in ('confirmation', 'rappel_j7', 'rappel_j2', 'modification', 'annulation')),
  organisme_id  uuid references public.suivi_organismes (id) on delete cascade,
  contact_id    uuid references public.suivi_contacts (id) on delete cascade,
  seance_ids    uuid[] not null,
  -- a_valider : attend un clic ; programme : partira à envoyer_apres (8 h – 19 h, heure belge) ;
  -- en_cours : pris par l'envoi ; envoye ; erreur (refus de Resend) ; ecarte (« Ne pas envoyer »).
  statut        text not null check (statut in ('a_valider', 'programme', 'en_cours', 'envoye', 'erreur', 'ecarte')),
  envoyer_apres timestamptz not null default now(),
  -- Envoi demandé par l'administration : part tout de suite, même hors des heures d'envoi.
  force         boolean not null default false,
  details       jsonb not null default '{}'::jsonb,
  -- Pourquoi un email programmé a été remis dans « À envoyer » (ex. horaire à confirmer).
  raison        text,
  destinataire  text,
  resend_id     text,
  erreur        text,
  cree_le       timestamptz not null default now(),
  decide_le     timestamptz,
  envoye_le     timestamptz
);
create index on public.suivi_emails (statut, envoyer_apres);
create index on public.suivi_emails (organisme_id);

alter table public.suivi_reglages enable row level security;
alter table public.suivi_emails   enable row level security;
revoke all on public.suivi_reglages, public.suivi_emails from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2. Plusieurs contacts par séance
-- -----------------------------------------------------------------------------
create or replace function public.suivi_organismes_du_contact(p_contact uuid)
returns setof uuid language sql stable set search_path = '' as $$
  select distinct s.organisme_id
  from public.suivi_seances s
  join public.suivi_organismes o on o.id = s.organisme_id and o.suivi_client
  join public.suivi_contacts c on c.id = p_contact
  where p_contact = any (s.contact_ids)
    and not c.acces_coupe
    and coalesce(btrim(c.email), '') <> ''
    and not s.absente_de_notion
$$;

create or replace function public.suivi_alertes(s public.suivi_seances)
returns text[] language plpgsql stable set search_path = '' as $$
declare
  a text[] := '{}';
begin
  if s.organisme_id is null then
    a := a || (case when s.organisme_ambigu then 'organisme_a_verifier' else 'organisme_manquant' end);
  end if;
  if not exists (select 1 from public.suivi_contacts c
                 where c.id = any (s.contact_ids) and coalesce(btrim(c.email), '') <> '') then
    a := a || 'contact_manquant'::text;
  end if;
  if s.debut is null then a := a || 'date_manquante'::text;
  elsif s.horaire_a_confirmer then a := a || 'horaire_manquant'::text; end if;
  if coalesce(s.modalite, '') <> 'en_ligne'
     and (s.lieu is null or btrim(s.lieu) = '' or s.lieu ilike '%confirmer%') then
    a := a || 'lieu_a_confirmer'::text;
  end if;
  return a;
end $$;

-- L'import du jalon 1 reste tel quel ; on le complète dans la même transaction
-- (tous les contacts, cases « Rappel envoyé » / « Email de confirmation »).
alter function public.suivi_importer(jsonb) rename to suivi_importer_seances;
revoke execute on function public.suivi_importer_seances(jsonb) from public, anon, authenticated;

create or replace function public.suivi_importer(p_donnees jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb;
begin
  r := public.suivi_importer_seances(p_donnees);
  update public.suivi_seances s
  set contact_ids = coalesce((
        select array_agg(c.id order by x.n)
        from jsonb_array_elements_text(
               case when jsonb_typeof(l->'contacts') = 'array' then l->'contacts'
                    when coalesce(l->>'contact', '') <> '' then jsonb_build_array(l->>'contact')
                    else '[]'::jsonb end) with ordinality x(v, n)
        join public.suivi_contacts c on c.notion_id = x.v), '{}'),
      rappel_envoye_notion = coalesce((l->>'rappel_envoye')::boolean, false),
      confirmation_notion  = coalesce((l->>'confirmation_envoyee')::boolean, false)
  from jsonb_array_elements(coalesce(p_donnees->'seances', '[]')) l
  where s.notion_id = l->>'notion_id';
  return r;
end $$;
revoke execute on function public.suivi_importer(jsonb) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_importer(jsonb) to service_role;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Page de suivi d'une personne (partagée : connexion du client et aperçu admin)
-- -----------------------------------------------------------------------------
create or replace function public.suivi_page_contact(p_contact uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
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
      where o.id in (select public.suivi_organismes_du_contact(ct.id))), '[]'::jsonb))
  from public.suivi_contacts ct where ct.id = p_contact
$$;
revoke execute on function public.suivi_page_contact(uuid) from public, anon, authenticated;

create or replace function public.suivi_mon_suivi(p_connexion text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  cnx public.suivi_connexions;
begin
  select * into cnx from public.suivi_connexions
  where jeton_hash = public.suivi_empreinte(p_connexion) and revoquee_le is null and expire_le > now();
  if cnx.id is null or not exists (select 1 from public.suivi_organismes_du_contact(cnx.contact_id)) then
    raise exception 'Votre connexion a expiré. Saisissez à nouveau votre adresse email.' using errcode = 'P0002';
  end if;
  update public.suivi_connexions set derniere_visite_le = now() where id = cnx.id;
  return public.suivi_page_contact(cnx.contact_id);
end $$;

-- Aperçu administrateur : la page exacte de la personne, sans connexion ni visite comptée.
create or replace function public.suivi_admin_page_contact(p_contact uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb;
begin
  perform public.suivi_exiger_admin();
  r := public.suivi_page_contact(p_contact);
  if r is null then raise exception 'Personne introuvable.' using errcode = 'P0002'; end if;
  return r || jsonb_build_object(
    'peut_se_connecter', exists (select 1 from public.suivi_organismes_du_contact(p_contact)));
end $$;
revoke execute on function public.suivi_admin_page_contact(uuid) from public, anon;
grant execute on function public.suivi_admin_page_contact(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 4. Préparation des emails (service_role : fonction Edge suivi-emails, toutes les 15 minutes)
-- -----------------------------------------------------------------------------
-- Jour d'envoi d'un rappel : n jours avant la séance, ramené au vendredi s'il tombe un week-end.
create or replace function public.suivi_jour_rappel(p_jour date, p_jours int)
returns date language sql immutable set search_path = '' as $$
  select case extract(isodow from p_jour - p_jours)
           when 6 then p_jour - p_jours - 1
           when 7 then p_jour - p_jours - 2
           else p_jour - p_jours end
$$;

-- Ajoute un email s'il n'existe pas encore (clé unique). Une confirmation de séquence
-- préparée le même jour regroupe ses séances tant qu'elle n'est pas partie.
create or replace function public.suivi_ajouter_email(
  p_cle text, p_type text, p_org uuid, p_contact uuid, p_seance uuid, p_statut text,
  p_envoyer_apres timestamptz, p_details jsonb default '{}'::jsonb)
returns void language sql volatile set search_path = '' as $$
  insert into public.suivi_emails as e (cle, type, organisme_id, contact_id, seance_ids, statut, envoyer_apres, details)
  values (p_cle, p_type, p_org, p_contact, array[p_seance], p_statut, p_envoyer_apres, p_details)
  on conflict (cle) do update
    set seance_ids = e.seance_ids || p_seance
    where e.statut in ('a_valider', 'programme') and not (p_seance = any (e.seance_ids));
$$;
revoke execute on function public.suivi_ajouter_email(text, text, uuid, uuid, uuid, text, timestamptz, jsonb) from public, anon, authenticated;

create or replace function public.suivi_preparer_emails()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  reg        public.suivi_reglages;
  aujourdhui date := (now() at time zone 'Europe/Brussels')::date;
  avant      int := (select count(*) from public.suivi_emails);
  r          record;
  v_jour     date;
  v_j7       date;
  v_j2       date;
begin
  select * into reg from public.suivi_reglages;

  -- Séances qu'on peut annoncer : organisme connu, page client, mode ≠ jamais ; un email par contact valide.
  create temporary table if not exists pg_temp.cibles (
    seance uuid, org uuid, mode text, contact uuid, jour date, sequence uuid, rappel_fait boolean, confirmation_faite boolean,
    statut text, debut timestamptz) on commit drop;
  truncate pg_temp.cibles;
  insert into pg_temp.cibles
  select s.id, o.id, o.mode_email, c.id, (s.debut at time zone 'Europe/Brussels')::date, s.sequence_id,
         s.rappel_envoye_notion, s.confirmation_notion, public.suivi_statut_client(s), s.debut
  from public.suivi_seances s
  join public.suivi_organismes o on o.id = s.organisme_id and o.suivi_client and o.mode_email <> 'jamais'
  join public.suivi_contacts c on c.id = any (s.contact_ids) and not c.acces_coupe and coalesce(btrim(c.email), '') <> ''
  where not s.absente_de_notion and not s.organisme_ambigu and s.debut > now();

  -- Confirmations : séance confirmée depuis la mise en ligne (journal des 14 derniers jours).
  for r in
    select distinct t.*, (j.cree_le at time zone 'Europe/Brussels')::date as jour_journal
    from pg_temp.cibles t
    join public.suivi_journal j on j.seance_id = t.seance and j.type = 'confirmee'
    where j.cree_le >= reg.emails_depuis and j.cree_le > now() - interval '14 days'
      and t.statut = 'confirmee' and not t.confirmation_faite
  loop
    perform public.suivi_ajouter_email(
      format('confirmation:%s:%s:%s', r.contact, coalesce(r.sequence, r.seance), r.jour_journal),
      'confirmation', r.org, r.contact, r.seance,
      case when r.mode = 'automatique' then 'programme' else 'a_valider' end, now());
  end loop;

  -- Rappels J-7 et J-2 (8 h, jours ouvrables), sauf si « Rappel envoyé » est coché dans Notion.
  for r in select * from pg_temp.cibles t where t.statut = 'confirmee' and not t.rappel_fait loop
    v_j7 := public.suivi_jour_rappel(r.jour, 7);
    v_j2 := public.suivi_jour_rappel(r.jour, 2);
    if aujourdhui between v_j7 and v_j7 + 2 and aujourdhui < v_j2
       and v_j7 >= (reg.emails_depuis at time zone 'Europe/Brussels')::date then
      perform public.suivi_ajouter_email(
        format('rappel_j7:%s:%s', r.seance, r.contact), 'rappel_j7', r.org, r.contact, r.seance,
        case when r.mode = 'automatique' then 'programme' else 'a_valider' end,
        (v_j7 + time '08:00') at time zone 'Europe/Brussels');
    end if;
    if aujourdhui >= v_j2 and aujourdhui < r.jour
       and v_j2 >= (reg.emails_depuis at time zone 'Europe/Brussels')::date then
      perform public.suivi_ajouter_email(
        format('rappel_j2:%s:%s', r.seance, r.contact), 'rappel_j2', r.org, r.contact, r.seance,
        case when r.mode = 'automatique' then 'programme' else 'a_valider' end,
        (v_j2 + time '08:00') at time zone 'Europe/Brussels');
    end if;
  end loop;

  -- Modifications (date, horaire, lieu) et annulations : toujours à valider.
  for r in
    select t.*, j.id as journal_id, j.type as jtype, j.details
    from pg_temp.cibles t
    join public.suivi_journal j on j.seance_id = t.seance and j.type in ('modifiee', 'annulee')
    where j.cree_le >= reg.emails_depuis and j.cree_le > now() - interval '14 days'
      and ((j.type = 'modifiee' and t.statut = 'confirmee') or (j.type = 'annulee' and t.statut = 'annulee'))
  loop
    if r.jtype = 'modifiee' then
      -- Une confirmation pas encore partie donnera déjà les nouvelles informations.
      continue when exists (select 1 from public.suivi_emails e
                            where e.type = 'confirmation' and e.contact_id = r.contact and r.seance = any (e.seance_ids)
                              and e.statut in ('a_valider', 'programme'));
      perform public.suivi_ajouter_email(
        format('modification:%s:%s', r.journal_id, r.contact), 'modification', r.org, r.contact, r.seance,
        'a_valider', now(), coalesce(r.details, '{}'::jsonb));
    else
      perform public.suivi_ajouter_email(
        format('annulation:%s:%s', r.seance, r.contact), 'annulation', r.org, r.contact, r.seance,
        'a_valider', now());
    end if;
  end loop;

  -- Séance annulée : les confirmations et rappels encore en attente n'ont plus de sens.
  update public.suivi_emails e
  set statut = 'ecarte', decide_le = now(), raison = 'Séance annulée avant l''envoi.'
  where e.statut in ('a_valider', 'programme') and e.type <> 'annulation'
    and not exists (select 1 from public.suivi_seances s
                    where s.id = any (e.seance_ids) and coalesce(public.suivi_statut_client(s), '') <> 'annulee');

  return jsonb_build_object('prepares', (select count(*) from public.suivi_emails) - avant);
end $$;

-- -----------------------------------------------------------------------------
-- 5. Contenu d'un email et ce qui l'empêche de partir
-- -----------------------------------------------------------------------------
create or replace function public.suivi_email_blocage(e public.suivi_emails)
returns text language plpgsql stable set search_path = '' as $$
declare
  c public.suivi_contacts;
  o public.suivi_organismes;
  s public.suivi_seances;
  n int := 0;
begin
  select * into c from public.suivi_contacts where id = e.contact_id;
  if c.id is null or coalesce(btrim(c.email), '') = '' then return 'Pas d''adresse email pour cette personne.'; end if;
  if c.acces_coupe then return 'L''accès de cette personne est coupé.'; end if;
  select * into o from public.suivi_organismes where id = e.organisme_id;
  if o.id is null or not o.suivi_client or o.mode_email = 'jamais' then
    return 'Cet organisme ne reçoit pas d''emails.';
  end if;
  for s in select * from public.suivi_seances where id = any (e.seance_ids) loop
    if s.absente_de_notion or s.organisme_id is distinct from e.organisme_id
       or not (c.id = any (s.contact_ids)) then
      continue;
    end if;
    if e.type = 'annulation' then
      if public.suivi_statut_client(s) <> 'annulee' then continue; end if;
    else
      if coalesce(public.suivi_statut_client(s), '') <> 'confirmee' then continue; end if;
      if e.type in ('rappel_j7', 'rappel_j2') and 'horaire_manquant' = any (public.suivi_alertes(s)) then
        return 'Horaire à confirmer dans Notion.';
      end if;
      if e.type in ('rappel_j7', 'rappel_j2') and 'lieu_a_confirmer' = any (public.suivi_alertes(s)) then
        return 'Lieu à confirmer dans Notion.';
      end if;
    end if;
    if s.debut is null or s.debut <= now() then continue; end if;
    n := n + 1;
  end loop;
  if n = 0 then
    return case e.type when 'annulation' then 'La séance n''est plus annulée ou est passée.'
                       else 'La séance n''est plus confirmée, a changé de contact ou est passée.' end;
  end if;
  return null;
end $$;

-- Tout ce qu'il faut pour écrire l'email (fonction Edge, service_role).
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
    'destinataire', (select jsonb_build_object('nom', c.nom, 'email', c.email) from public.suivi_contacts c where c.id = e.contact_id),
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

-- Prend les emails à envoyer maintenant (un seul envoi même si deux appels se croisent).
-- Sans p_ids : ceux dont l'heure est venue, entre 8 h et 19 h (heure belge).
-- Avec p_ids : ceux que l'administration vient de valider (partent tout de suite).
create or replace function public.suivi_emails_reserver(p_ids uuid[] default null)
returns uuid[] language plpgsql volatile security definer set search_path = '' as $$
declare
  heure int := extract(hour from now() at time zone 'Europe/Brussels');
  ids uuid[];
begin
  -- Un envoi resté « en cours » plus de 10 minutes (fonction interrompue) est repris.
  update public.suivi_emails set statut = 'programme' where statut = 'en_cours' and decide_le < now() - interval '10 minutes';
  with pris as (
    select id from public.suivi_emails
    where statut = 'programme'
      and (case when p_ids is null then envoyer_apres <= now() and (force or heure between 8 and 18)
                else id = any (p_ids) end)
    order by envoyer_apres
    limit 50
    for update skip locked),
  maj as (
    update public.suivi_emails e set statut = 'en_cours', decide_le = now()
    from pris where e.id = pris.id
    returning e.id)
  select array_agg(id) into ids from maj;
  return coalesce(ids, '{}');
end $$;

-- Résultat d'un envoi. p_bloque : l'email n'est pas parti et revient dans « À envoyer » avec la raison.
create or replace function public.suivi_email_resultat(p_email uuid, p_ok boolean, p_resend_id text,
  p_erreur text, p_destinataire text, p_bloque boolean default false)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_bloque then
    update public.suivi_emails set statut = 'a_valider', force = false, raison = left(p_erreur, 300)
    where id = p_email and statut = 'en_cours';
  elsif p_ok then
    update public.suivi_emails set statut = 'envoye', envoye_le = now(), resend_id = left(p_resend_id, 100),
      destinataire = left(p_destinataire, 254), erreur = null, raison = null
    where id = p_email and statut = 'en_cours';
  else
    update public.suivi_emails set statut = 'erreur', erreur = left(p_erreur, 500), destinataire = left(p_destinataire, 254)
    where id = p_email and statut = 'en_cours';
  end if;
end $$;

revoke execute on function public.suivi_preparer_emails(), public.suivi_email_blocage(public.suivi_emails),
  public.suivi_email_donnees(uuid), public.suivi_emails_reserver(uuid[]),
  public.suivi_email_resultat(uuid, boolean, text, text, text, boolean) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_preparer_emails(), public.suivi_email_donnees(uuid),
      public.suivi_emails_reserver(uuid[]), public.suivi_email_resultat(uuid, boolean, text, text, text, boolean)
      to service_role;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Console d'administration
-- -----------------------------------------------------------------------------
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
          'organisme', o.nom, 'contact', c.nom, 'email', c.email, 'raison', e.raison,
          'bloque', public.suivi_email_blocage(e),
          'seances', (select jsonb_agg(jsonb_build_object('titre', s.titre, 'debut', s.debut) order by s.debut)
                      from public.suivi_seances s where s.id = any (e.seance_ids))) x
        from public.suivi_emails e
        left join public.suivi_organismes o on o.id = e.organisme_id
        left join public.suivi_contacts c on c.id = e.contact_id
        where e.statut in ('a_valider', 'programme', 'en_cours')) t(x)), '[]'::jsonb),
    'envoyes', coalesce((
      select jsonb_agg(x order by x->>'quand' desc) from (
        select jsonb_build_object(
          'id', e.id, 'type', e.type, 'statut', e.statut,
          'quand', coalesce(e.envoye_le, e.decide_le, e.cree_le),
          'organisme', o.nom, 'contact', c.nom, 'email', coalesce(e.destinataire, c.email), 'erreur', e.erreur,
          'seances', (select jsonb_agg(jsonb_build_object('titre', s.titre, 'debut', s.debut) order by s.debut)
                      from public.suivi_seances s where s.id = any (e.seance_ids))) x
        from public.suivi_emails e
        left join public.suivi_organismes o on o.id = e.organisme_id
        left join public.suivi_contacts c on c.id = e.contact_id
        where e.statut in ('envoye', 'erreur', 'ecarte')
        order by coalesce(e.envoye_le, e.decide_le, e.cree_le) desc
        limit 50) t(x)), '[]'::jsonb));
end $$;

-- « Envoyer » (part tout de suite, via la fonction Edge) ou « Ne pas envoyer ».
-- Un email en erreur peut être renvoyé.
create or replace function public.suivi_admin_decider_email(p_email uuid, p_envoyer boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare e public.suivi_emails;
begin
  perform public.suivi_exiger_admin();
  select * into e from public.suivi_emails where id = p_email for update;
  if e.id is null then raise exception 'Email introuvable.' using errcode = 'P0002'; end if;
  if e.statut not in ('a_valider', 'programme', 'erreur') then
    raise exception 'Cet email a déjà été traité. Recharge la page.' using errcode = '22023';
  end if;
  if p_envoyer then
    if public.suivi_email_blocage(e) is not null then
      raise exception '%', public.suivi_email_blocage(e) using errcode = '22023';
    end if;
    update public.suivi_emails set statut = 'programme', force = true, envoyer_apres = now(),
      raison = null, erreur = null, decide_le = now() where id = p_email;
  else
    update public.suivi_emails set statut = 'ecarte', decide_le = now() where id = p_email;
  end if;
end $$;

create or replace function public.suivi_admin_regler_emails(p_repondre_a text, p_copie_cachee text, p_signature text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  ra text := nullif(lower(btrim(coalesce(p_repondre_a, ''))), '');
  cc text := nullif(lower(btrim(coalesce(p_copie_cachee, ''))), '');
begin
  perform public.suivi_exiger_admin();
  if ra is not null and ra !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'L''adresse pour les réponses n''est pas valide.' using errcode = '22023';
  end if;
  if cc is not null and cc !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'L''adresse de copie cachée n''est pas valide.' using errcode = '22023';
  end if;
  update public.suivi_reglages set repondre_a = ra, copie_cachee = cc,
    signature = coalesce(nullif(btrim(left(coalesce(p_signature, ''), 200)), ''), 'REVOLia'), maj_le = now();
end $$;

-- Personnes d'un organisme : tous les « Contact suivi » de ses séances.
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
                  where c.id = any (s.contact_ids) and s.organisme_id = p_organisme and not s.absente_de_notion)
  ), '[]'::jsonb);
end $$;


-- Séances de la console : tous les contacts (le premier reste dans `contact`).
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
      'contacts', coalesce((select jsonb_agg(jsonb_build_object('nom', c.nom, 'email', c.email) order by c.nom)
                            from public.suivi_contacts c where c.id = any (s.contact_ids)), '[]'::jsonb),
      'alertes', to_jsonb(public.suivi_alertes(s))
    ) order by s.debut nulls last, s.titre)
    from public.suivi_seances s
    left join public.suivi_sequences sq on sq.id = s.sequence_id
    where not s.absente_de_notion
      and coalesce(s.fin, s.debut, now()) >= now() - interval '1 day'
      and (case when p_organisme is null then s.organisme_id is null else s.organisme_id = p_organisme end)
  ), '[]'::jsonb);
end $$;

revoke execute on function public.suivi_admin_emails(), public.suivi_admin_decider_email(uuid, boolean),
  public.suivi_admin_regler_emails(text, text, text) from public, anon;
grant execute on function public.suivi_admin_emails(), public.suivi_admin_decider_email(uuid, boolean),
  public.suivi_admin_regler_emails(text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. RGPD : emails gardés 5 ans comme les séances ; contacts sans séance supprimés
-- -----------------------------------------------------------------------------
create or replace function public.suivi_purger()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare nb_seances int; nb_contacts int; nb_synchros int; nb_demandes int; nb_connexions int; nb_emails int;
begin
  delete from public.suivi_seances
  where coalesce(fin, debut, cree_le) < now() - interval '5 years';
  get diagnostics nb_seances = row_count;
  delete from public.suivi_emails where cree_le < now() - interval '5 years';
  get diagnostics nb_emails = row_count;
  delete from public.suivi_contacts c
  where not exists (select 1 from public.suivi_seances s where c.id = any (s.contact_ids) or s.contact_id = c.id);
  get diagnostics nb_contacts = row_count;
  delete from public.suivi_synchros where commence_le < now() - interval '30 days';
  get diagnostics nb_synchros = row_count;
  delete from public.suivi_demandes_lien where cree_le < now() - interval '30 days';
  get diagnostics nb_demandes = row_count;
  delete from public.suivi_connexions where least(expire_le, coalesce(revoquee_le, expire_le)) < now() - interval '90 days';
  get diagnostics nb_connexions = row_count;
  return jsonb_build_object('seances', nb_seances, 'contacts', nb_contacts, 'synchros', nb_synchros,
                            'demandes', nb_demandes, 'connexions', nb_connexions, 'emails', nb_emails);
end $$;
revoke execute on function public.suivi_purger() from public, anon, authenticated;
