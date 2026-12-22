-- =============================================================================
-- REVOLia Live — Suivi client : prévenir le formateur d'une annulation ou d'un déplacement
-- =============================================================================
-- Demande de JF du 22/12/2026. Un formateur qui a déjà reçu un rappel reçoit un email si la
-- séance est ensuite annulée ou si sa date, son horaire ou son lieu change. Cet email part seul,
-- 30 minutes après la détection (le temps de finir ou de corriger la saisie dans Notion).
-- Sans rappel déjà reçu, rien ne part : le prochain rappel donnera les bonnes informations.
-- Voir docs/SPEC-SUIVI-CLIENT.md.
-- =============================================================================

alter table public.suivi_emails
  drop constraint suivi_emails_type_check,
  add constraint suivi_emails_type_check check (type in
    ('confirmation', 'rappel_j7', 'rappel_j2', 'modification', 'annulation',
     'formateur_j7', 'formateur_j2', 'formateur_modification', 'formateur_annulation')),
  drop constraint suivi_emails_formateur_check,
  add constraint suivi_emails_formateur_check check ((type like 'formateur\_%') = (formateur_id is not null));

-- -----------------------------------------------------------------------------
-- 1. Ce que le formateur sait, comparé à la séance actuelle
-- -----------------------------------------------------------------------------
-- Dates en UTC, écrites toujours de la même façon : deux états égaux donnent le même texte.
create or replace function public.suivi_etat_annonce(s public.suivi_seances)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'annulee', coalesce(public.suivi_statut_client(s) = 'annulee', false),
    'debut', to_char(s.debut at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'fin', to_char(s.fin at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
    'horaire_a_confirmer', s.horaire_a_confirmer,
    'lieu', case when s.modalite = 'en_ligne' then null else s.lieu end,
    'modalite', case when s.modalite = 'en_ligne' then 'en_ligne' else 'presentiel' end)
$$;

-- Dernier email parti, par séance et par formateur.
create or replace function public.suivi_dernieres_annonces()
returns table (email_id uuid, seance_id uuid, formateur_id uuid, type text, annonce jsonb, envoye_le timestamptz)
language sql stable set search_path = '' as $$
  select distinct on (e.seance_ids[1], e.formateur_id)
         e.id, e.seance_ids[1], e.formateur_id, e.type, e.details->'annonce', e.envoye_le
  from public.suivi_emails e
  where e.formateur_id is not null and e.statut = 'envoye' and e.details ? 'annonce'
  order by e.seance_ids[1], e.formateur_id, e.envoye_le desc, e.id
$$;

-- Changements à annoncer. La clé contient l'état annoncé : une séance encore modifiée avant
-- l'envoi remplace l'email en attente, et une séance remise comme avant l'efface.
create or replace function public.suivi_changements_formateurs()
returns table (cle text, type text, organisme_id uuid, formateur_id uuid, seance_id uuid, avant jsonb, apres jsonb)
language sql stable set search_path = '' as $$
  select format('formateur_changement:%s:%s', d.email_id, md5(x.etat::text)),
         case when (x.etat->>'annulee')::boolean then 'formateur_annulation' else 'formateur_modification' end,
         s.organisme_id, f.id, s.id, d.annonce, x.etat
  from public.suivi_dernieres_annonces() d
  join public.suivi_seances s on s.id = d.seance_id and not s.absente_de_notion
  join public.suivi_formateurs f on f.id = d.formateur_id and f.id = any (s.formateur_ids)
    and f.rappels and not f.absent_de_notion and coalesce(btrim(f.email), '') <> ''
  cross join lateral (select public.suivi_etat_annonce(s) as etat) x
  where public.suivi_statut_client(s) in ('confirmee', 'annulee')
    and coalesce(s.debut, (d.annonce->>'debut')::timestamptz) > now()
    and x.etat <> d.annonce
    and not ((x.etat->>'annulee')::boolean and (d.annonce->>'annulee')::boolean)
$$;

-- -----------------------------------------------------------------------------
-- 2. Préparation
-- -----------------------------------------------------------------------------
-- Comme avant, sauf qu'un rappel attend si un changement doit d'abord être annoncé, et ne part pas
-- s'il répéterait un changement annoncé le jour du rappel ou après.
create or replace function public.suivi_rappels_formateurs()
returns table (cle text, type text, organisme_id uuid, formateur_id uuid, seance_id uuid, envoyer_apres timestamptz)
language sql stable set search_path = '' as $$
  with auj as (select (now() at time zone 'Europe/Brussels')::date as d),
  cibles as (
    select s.id as seance, s.organisme_id as org, f.id as formateur, j.jour,
           public.suivi_jour_rappel(j.jour, 7) as j7, public.suivi_jour_rappel(j.jour, 2) as j2,
           (select (a.envoye_le at time zone 'Europe/Brussels')::date from public.suivi_dernieres_annonces() a
            where a.seance_id = s.id and a.formateur_id = f.id and a.type = 'formateur_modification'
              and (a.annonce->>'debut')::timestamptz = s.debut) as prevenu
    from public.suivi_seances s
    join public.suivi_formateurs f on f.id = any (s.formateur_ids)
      and f.rappels and not f.absent_de_notion and coalesce(btrim(f.email), '') <> ''
    cross join lateral (select (s.debut at time zone 'Europe/Brussels')::date as jour) j
    where s.debut > now() and not s.absente_de_notion and public.suivi_statut_client(s) = 'confirmee'
      -- Annonce écartée par l'administration ou en erreur : le rappel reprend la main.
      and not exists (select 1 from public.suivi_changements_formateurs() c
                      where c.seance_id = s.id and c.formateur_id = f.id
                        and not exists (select 1 from public.suivi_emails e where e.cle = c.cle and e.statut in ('ecarte', 'erreur'))))
  -- Attribué tard, le formateur reçoit quand même son premier rappel, tant que le second n'est pas dû.
  select format('formateur_j7:%s:%s:%s', c.seance, c.formateur, c.jour), 'formateur_j7', c.org, c.formateur, c.seance,
         (c.j7 + time '08:00') at time zone 'Europe/Brussels'
  from cibles c, auj where auj.d >= c.j7 and auj.d < c.j2 and (c.prevenu is null or c.prevenu < c.j7)
  union all
  select format('formateur_j2:%s:%s:%s', c.seance, c.formateur, c.jour), 'formateur_j2', c.org, c.formateur, c.seance,
         (c.j2 + time '08:00') at time zone 'Europe/Brussels'
  from cibles c, auj where auj.d >= c.j2 and auj.d < c.jour and (c.prevenu is null or c.prevenu < c.j2)
$$;

create or replace function public.suivi_preparer_emails()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  r   jsonb;
  nb  int;
  nb2 int;
begin
  -- D'abord le ménage : un email pas encore parti qui n'a plus de sens (autre formateur, date
  -- changée, séance annulée ou remise comme avant, rappels éteints) est effacé, et pourra être
  -- préparé à nouveau.
  delete from public.suivi_emails e
  where e.formateur_id is not null and e.statut in ('a_valider', 'programme')
    and not exists (select 1 from public.suivi_rappels_formateurs() x where x.cle = e.cle)
    and not exists (select 1 from public.suivi_changements_formateurs() x where x.cle = e.cle);

  insert into public.suivi_emails (cle, type, organisme_id, formateur_id, seance_ids, statut, envoyer_apres)
  select x.cle, x.type, x.organisme_id, x.formateur_id, array[x.seance_id], 'programme', greatest(x.envoyer_apres, now())
  from public.suivi_rappels_formateurs() x
  on conflict (cle) do nothing;
  get diagnostics nb = row_count;

  insert into public.suivi_emails (cle, type, organisme_id, formateur_id, seance_ids, statut, envoyer_apres, details)
  select x.cle, x.type, x.organisme_id, x.formateur_id, array[x.seance_id], 'programme', now() + interval '30 minutes',
         jsonb_build_object('avant', x.avant, 'apres', x.apres)
  from public.suivi_changements_formateurs() x
  on conflict (cle) do nothing;
  get diagnostics nb2 = row_count;

  r := public.suivi_preparer_emails_clients();
  return jsonb_build_object('prepares', (r->>'prepares')::int + nb + nb2);
end $$;

-- Identique à la version précédente, sauf la dernière étape, qui ne touche plus aux emails des formateurs.
create or replace function public.suivi_preparer_emails_clients()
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
  where e.statut in ('a_valider', 'programme') and e.type <> 'annulation' and e.formateur_id is null
    and not exists (select 1 from public.suivi_seances s
                    where s.id = any (e.seance_ids) and coalesce(public.suivi_statut_client(s), '') <> 'annulee');

  return jsonb_build_object('prepares', (select count(*) from public.suivi_emails) - avant);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Envoi
-- -----------------------------------------------------------------------------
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
  if e.type in ('formateur_modification', 'formateur_annulation') then
    if not exists (select 1 from public.suivi_changements_formateurs() c where c.cle = e.cle) then
      return 'La séance a encore changé, a changé de formateur ou est passée.';
    end if;
    return null;
  end if;
  if not exists (
    select 1 from public.suivi_seances s
    where s.id = any (e.seance_ids) and f.id = any (s.formateur_ids) and s.debut > now()
      and not s.absente_de_notion and public.suivi_statut_client(s) = 'confirmee') then
    return 'La séance n''est plus confirmée, a changé de formateur ou est passée.';
  end if;
  return null;
end $$;

-- Identique à la version précédente, plus la mémoire de ce qui a été annoncé au formateur.
create or replace function public.suivi_email_resultat(p_email uuid, p_ok boolean, p_resend_id text,
  p_erreur text, p_destinataire text, p_bloque boolean default false)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if p_bloque then
    update public.suivi_emails set statut = 'a_valider', force = false, raison = left(p_erreur, 300)
    where id = p_email and statut = 'en_cours';
  elsif p_ok then
    update public.suivi_emails set statut = 'envoye', envoye_le = now(), resend_id = left(p_resend_id, 100),
      destinataire = left(p_destinataire, 254), erreur = null, raison = null,
      -- Ce que le formateur sait maintenant : un changement ultérieur sera comparé à ceci.
      details = case when formateur_id is null then details else details || jsonb_build_object('annonce', coalesce(details->'apres',
        (select public.suivi_etat_annonce(s) from public.suivi_seances s where s.id = seance_ids[1]))) end
    where id = p_email and statut = 'en_cours';
  else
    update public.suivi_emails set statut = 'erreur', erreur = left(p_erreur, 500), destinataire = left(p_destinataire, 254)
    where id = p_email and statut = 'en_cours';
  end if;
end $$;

revoke execute on function public.suivi_etat_annonce(public.suivi_seances), public.suivi_dernieres_annonces(),
  public.suivi_changements_formateurs() from public, anon, authenticated;
