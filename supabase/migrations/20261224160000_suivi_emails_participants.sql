-- =============================================================================
-- REVOLia Live — Suivi : emails aux participants et liens de réunion (participants, étape 3)
-- =============================================================================
-- Plan validé par JF le 24/12/2026. Voir docs/SPEC-PARTICIPANTS.md.
-- Une ligne de `suivi_emails` = un envoi à un groupe (« Rappel à 12 participants », un seul clic) ; chaque personne reçoit
-- son propre email, et `suivi_envois_participants` garde le résultat personne par personne.
-- Éteint pour tous les organismes au départ. Changements et annulations attendent toujours la validation de l'administration.
-- Le lien de réunion ne sort que vers une personne inscrite : jamais sur le lien commun ni sur la page de l'organisme.
-- =============================================================================

alter table public.suivi_organismes
  add column emails_participants text not null default 'jamais' check (emails_participants in ('jamais', 'a_valider', 'automatique')),
  -- Activés depuis : les personnes déjà inscrites avant ne reçoivent pas l'email d'inscription, seulement les rappels.
  add column emails_participants_depuis timestamptz;

alter table public.suivi_seances add column lien_reunion text
  check (lien_reunion ~ '^https://[^[:space:]<>"]+$' and char_length(lien_reunion) <= 1000);

alter table public.suivi_emails drop constraint suivi_emails_type_check;
alter table public.suivi_emails add constraint suivi_emails_type_check check (type in (
  'confirmation', 'rappel_j7', 'rappel_j2', 'modification', 'annulation',
  'formateur_j7', 'formateur_j2', 'formateur_modification', 'formateur_annulation',
  'participant_inscription', 'participant_j7', 'participant_j2', 'participant_modification', 'participant_annulation'));

-- Un email par personne. « echec » : pas parti, peut être renvoyé. « non_distribue » : l'adresse ne marche pas, on n'insiste plus.
create table public.suivi_envois_participants (
  email_id   uuid not null references public.suivi_emails (id) on delete cascade,
  inscrit_id uuid not null references public.suivi_inscrits (id) on delete cascade,
  adresse    text not null,
  statut     text not null check (statut in ('envoye', 'echec', 'non_distribue', 'ecarte')),
  resend_id  text,
  erreur     text,
  le         timestamptz not null default now(),
  primary key (email_id, inscrit_id)
);
create index on public.suivi_envois_participants (inscrit_id);
create index on public.suivi_envois_participants (resend_id);
create index on public.suivi_envois_participants (adresse) where statut = 'non_distribue';

-- Ce que les participants d'une séance savent déjà : un changement se compare à ceci.
create table public.suivi_annonces_participants (
  seance_id uuid primary key references public.suivi_seances (id) on delete cascade,
  etat      jsonb not null
);

alter table public.suivi_envois_participants   enable row level security;
alter table public.suivi_annonces_participants enable row level security;
revoke all on public.suivi_envois_participants, public.suivi_annonces_participants from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Le lien de réunion (copié de Notion par synchro-notion)
-- -----------------------------------------------------------------------------
alter function public.suivi_importer(jsonb) rename to suivi_importer_avec_formateurs;
revoke execute on function public.suivi_importer_avec_formateurs(jsonb) from public, anon, authenticated;

create or replace function public.suivi_importer(p_donnees jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare r jsonb;
begin
  r := public.suivi_importer_avec_formateurs(p_donnees);
  update public.suivi_seances s set lien_reunion = x.lien
  from (select l->>'notion_id' as notion_id,
               case when l->>'lien_reunion' ~ '^https://[^[:space:]<>"]+$' and char_length(l->>'lien_reunion') <= 1000 then l->>'lien_reunion' end as lien
        from jsonb_array_elements(coalesce(p_donnees->'seances', '[]')) l where l ? 'lien_reunion') x
  where s.notion_id = x.notion_id and s.lien_reunion is distinct from x.lien;
  return r;
end $$;

-- Service de réunion reconnu. Une autre adresse attend un regard de l'administration avant de partir.
create or replace function public.suivi_lien_connu(p text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p ~* '^https://([a-z0-9-]+\.)*(zoom\.us|zoom\.com|teams\.microsoft\.com|teams\.live\.com|teams\.cloud\.microsoft|meet\.google\.com|webex\.com|circle\.so|revolia\.be)([/?#]|$)', false)
$$;

create or replace function public.suivi_lien_reunion(s public.suivi_seances)
returns text language sql stable set search_path = '' as $$
  select case when public.suivi_en_ligne(s) then s.lien_reunion end
$$;

-- Le lien peut-il être montré aux inscrits ? Service reconnu, ou ce lien-là est déjà parti dans un email.
create or replace function public.suivi_lien_participant(s public.suivi_seances)
returns text language sql stable set search_path = '' as $$
  select l from public.suivi_lien_reunion(s) l
  where public.suivi_lien_connu(l) or exists (select 1 from public.suivi_annonces_participants a where a.seance_id = s.id and a.etat->>'lien' = l)
$$;

-- -----------------------------------------------------------------------------
-- 2. À qui, et quand
-- -----------------------------------------------------------------------------
-- L'état d'une séance comparé à ce qui est déjà annoncé. Le lien ne compte qu'une fois envoyé (rappel J-2).
create or replace function public.suivi_etat_participants(s public.suivi_seances, p_connu jsonb)
returns jsonb language sql stable set search_path = '' as $$
  select case when public.suivi_statut_client(s) = 'annulee' then coalesce(p_connu, '{}'::jsonb) || '{"annulee": true}'::jsonb
    else jsonb_build_object(
      'annulee', false,
      'debut', to_char(s.debut at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'fin', to_char(s.fin at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      'horaire_a_confirmer', s.horaire_a_confirmer,
      'lieu', case when not public.suivi_en_ligne(s) then s.lieu end,
      'modalite', case when public.suivi_en_ligne(s) then 'en_ligne' else 'presentiel' end)
      || case when p_connu ? 'lien' then jsonb_build_object('lien', coalesce(public.suivi_lien_reunion(s), p_connu->>'lien')) else '{}'::jsonb end end
$$;

-- Les personnes à qui cet envoi doit encore partir, avec leurs propres séances.
create or replace function public.suivi_destinataires(e public.suivi_emails)
returns table (inscrit_id uuid, prenom text, nom text, adresse text, seances uuid[])
language sql stable set search_path = '' as $$
  select i.id, i.prenom, i.nom, i.email, array_agg(s.id order by s.debut nulls last, s.id)
  from public.suivi_inscrits i
  join public.suivi_organismes o on o.id = i.organisme_id
  join public.suivi_inscriptions n on n.inscrit_id = i.id and n.seance_id = any (e.seance_ids)
  join public.suivi_seances s on s.id = n.seance_id and s.organisme_id = i.organisme_id
  left join lateral (
    select max(v.le) as le, max(v.le) filter (where v.statut = 'envoye') as recu from public.suivi_envois_participants v join public.suivi_emails m on m.id = v.email_id
    where v.inscrit_id = i.id and m.type = 'participant_inscription' and m.id is distinct from e.id) deja on true
  where i.organisme_id = e.organisme_id and i.email is not null
    and not exists (select 1 from public.suivi_envois_participants v where v.email_id = e.id and v.inscrit_id = i.id and v.statut <> 'echec')
    and not exists (select 1 from public.suivi_envois_participants v where v.adresse = i.email and v.statut = 'non_distribue')
    and case e.type
      -- Une heure pour corriger une erreur de saisie.
      when 'participant_inscription' then deja.le is null and i.ajoute_le >= o.emails_participants_depuis and i.ajoute_le <= now() - interval '1 hour'
      -- Inscrite à l'instant, elle vient de recevoir les mêmes informations.
      when 'participant_j7' then deja.recu is null or deja.recu < now() - interval '2 days'
      -- Inscrite depuis le jour du rappel : son email d'inscription contenait déjà le lien.
      when 'participant_j2' then deja.recu is null or (deja.recu at time zone 'Europe/Brussels')::date < public.suivi_jour_rappel((s.debut at time zone 'Europe/Brussels')::date, 2)
      -- Pas encore prévenue de son inscription : cet email-là donnera déjà les nouvelles informations.
      when 'participant_modification' then i.ajoute_le < e.cree_le and (deja.le is not null or i.ajoute_le < o.emails_participants_depuis)
      else true end
  group by i.id
$$;

-- Tous les emails aux participants qui ont un sens en ce moment. Mêmes jours que les organismes : J-7 et J-2 à 8 h, en semaine.
create or replace function public.suivi_emails_participants_voulus()
returns table (cle text, type text, organisme_id uuid, seance_ids uuid[], statut text, envoyer_apres timestamptz, details jsonb)
language sql stable set search_path = '' as $$
  with auj as (select (now() at time zone 'Europe/Brussels')::date as d),
  orgs as (select o.* from public.suivi_organismes o where o.inscriptions and o.emails_participants <> 'jamais'),
  se as (
    select s.id, s.organisme_id as org, coalesce(s.sequence_id, s.id) as formation, o.emails_participants as mode, o.emails_participants_depuis as depuis,
           public.suivi_statut_client(s) as etape, a.etat as connu, public.suivi_etat_participants(s, a.etat) as etat, j.jour,
           public.suivi_jour_rappel(j.jour, 7) as j7, public.suivi_jour_rappel(j.jour, 2) as j2, public.suivi_lien_reunion(s) as lien
    from public.suivi_seances s
    join orgs o on o.id = s.organisme_id
    left join public.suivi_annonces_participants a on a.seance_id = s.id
    cross join lateral (select (s.debut at time zone 'Europe/Brussels')::date as jour) j
    where not s.absente_de_notion and coalesce(s.debut, (a.etat->>'debut')::timestamptz) > now()
      and exists (select 1 from public.suivi_inscriptions n where n.seance_id = s.id)),
  attente as (
    select se.org, se.formation, se.mode, array_agg(distinct se.id) as seances, (array_agg(i.id order by i.ajoute_le, i.id))[1] as premier
    from se
    join public.suivi_inscriptions n on n.seance_id = se.id
    join public.suivi_inscrits i on i.id = n.inscrit_id and i.organisme_id = se.org and i.email is not null
      and i.ajoute_le >= se.depuis and i.ajoute_le <= now() - interval '1 hour'
    where se.etape = 'confirmee' and not exists (
      select 1 from public.suivi_envois_participants v join public.suivi_emails m on m.id = v.email_id where v.inscrit_id = i.id and m.type = 'participant_inscription')
    group by se.org, se.formation, se.mode),
  voulus as (
    select format('participant_inscription:%s:%s', formation, premier) as cle, 'participant_inscription' as type, org, seances,
           mode = 'automatique' as seul, now() as quand, '{}'::jsonb as details
    from attente
    union all
    select format('participant_j7:%s:%s', id, jour), 'participant_j7', org, array[id], mode = 'automatique', (j7 + time '08:00') at time zone 'Europe/Brussels', '{}'::jsonb
    from se, auj where etape = 'confirmee' and d >= j7 and d < j2 and j7 >= (depuis at time zone 'Europe/Brussels')::date
    union all
    select format('participant_j2:%s:%s', id, jour), 'participant_j2', org, array[id], mode = 'automatique' and (lien is null or public.suivi_lien_connu(lien)),
           (j2 + time '08:00') at time zone 'Europe/Brussels', '{}'::jsonb
    from se, auj where etape = 'confirmee' and d >= j2 and d < jour
    union all
    select format('participant_changement:%s:%s', id, md5((connu - 'lien')::text || (case when etat->'lien' is not distinct from connu->'lien' then etat - 'lien' else etat end)::text)),
           case when etape = 'annulee' then 'participant_annulation' else 'participant_modification' end, org, array[id], false, now(),
           jsonb_build_object('avant', connu, 'apres', etat)
    from se where etape in ('confirmee', 'annulee') and etat <> connu)
  select v.cle, v.type, v.org, v.seances, case when v.seul then 'programme' else 'a_valider' end, v.quand, v.details
  from voulus v
  left join public.suivi_emails e on e.cle = v.cle
  where exists (select 1 from public.suivi_destinataires(jsonb_populate_record(null::public.suivi_emails, jsonb_build_object(
    'id', e.id, 'type', v.type, 'organisme_id', v.org, 'seance_ids', v.seances, 'cree_le', coalesce(e.cree_le, now())))))
$$;

create or replace function public.suivi_preparer_emails_participants()
returns int language plpgsql volatile set search_path = '' as $$
declare nb int;
begin
  perform pg_advisory_xact_lock(hashtextextended('suivi_emails_participants', 0));
  -- Point de départ : ce que les inscrits savent déjà. Ensuite, seul un email envoyé le change.
  insert into public.suivi_annonces_participants (seance_id, etat)
  select s.id, public.suivi_etat_participants(s, null)
  from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id and o.inscriptions and o.emails_participants <> 'jamais'
  where public.suivi_statut_client(s) = 'confirmee' and s.debut > now()
    and exists (select 1 from public.suivi_inscriptions n where n.seance_id = s.id)
  on conflict (seance_id) do nothing;

  -- Pas encore parti et plus de sens (date changée, plus personne à prévenir, réglage éteint…) : effacé.
  delete from public.suivi_emails e
  where e.type like 'participant\_%' and e.statut in ('a_valider', 'programme')
    and not exists (select 1 from public.suivi_emails_participants_voulus() v where v.cle = e.cle);

  insert into public.suivi_emails as e (cle, type, organisme_id, seance_ids, statut, envoyer_apres, details)
  select v.cle, v.type, v.organisme_id, v.seance_ids, v.statut, greatest(v.envoyer_apres, now()), v.details
  from public.suivi_emails_participants_voulus() v
  on conflict (cle) do nothing;
  get diagnostics nb = row_count;

  -- Séances ajoutées au parcours, ou organisme repassé à « À valider » (ce que l'administration a déjà validé reste validé).
  update public.suivi_emails e
  set seance_ids = v.seance_ids, statut = case when v.statut = 'a_valider' and not e.force then 'a_valider' else e.statut end
  from public.suivi_emails_participants_voulus() v
  where v.cle = e.cle and e.statut in ('a_valider', 'programme')
    and (e.seance_ids <> v.seance_ids or (e.statut = 'programme' and v.statut = 'a_valider' and not e.force));
  return nb;
end $$;

-- Pourquoi cet envoi ne peut pas partir (null : il peut).
create or replace function public.suivi_email_blocage_participants(e public.suivi_emails)
returns text language plpgsql stable set search_path = '' as $$
declare
  s     public.suivi_seances;
  v_j2  boolean;
begin
  if not exists (select 1 from public.suivi_organismes o where o.id = e.organisme_id and o.inscriptions and o.emails_participants <> 'jamais') then
    return 'Les emails aux participants sont éteints pour cet organisme.';
  end if;
  if e.type <> 'participant_inscription' and not exists (select 1 from public.suivi_emails_participants_voulus() v where v.cle = e.cle) then
    return 'La séance a encore changé, est passée, ou plus personne n''est à prévenir.';
  end if;
  if not exists (select 1 from public.suivi_destinataires(e)) then return 'Plus personne n''est à prévenir.'; end if;
  if e.type = 'participant_annulation' then return null; end if;
  for s in select x.* from public.suivi_seances x where x.id = any (e.seance_ids) loop
    if public.suivi_statut_client(s) is distinct from 'confirmee' or s.debut <= now() then
      -- Un parcours : les autres jours suffisent.
      if e.type = 'participant_inscription' and exists (select 1 from public.suivi_seances x where x.id = any (e.seance_ids) and public.suivi_statut_client(x) = 'confirmee' and x.debut > now()) then continue; end if;
      return 'La séance n''est plus confirmée ou est passée.';
    end if;
    v_j2 := (now() at time zone 'Europe/Brussels')::date >= public.suivi_jour_rappel((s.debut at time zone 'Europe/Brussels')::date, 2);
    if e.type in ('participant_j7', 'participant_j2') and s.horaire_a_confirmer then return 'Horaire à confirmer dans Notion.'; end if;
    if e.type in ('participant_j7', 'participant_j2') and not public.suivi_en_ligne(s)
       and (coalesce(btrim(s.lieu), '') = '' or s.lieu ilike '%confirmer%') then return 'Lieu à confirmer dans Notion.'; end if;
    if public.suivi_en_ligne(s) and public.suivi_lien_reunion(s) is null
       and (e.type = 'participant_j2' or (e.type = 'participant_inscription' and v_j2)) then
      return 'Lien de réunion manquant dans Notion (champ « url Zoom », pour tous les services).';
    end if;
  end loop;
  return null;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Raccord avec les emails existants (organismes et formateurs)
-- -----------------------------------------------------------------------------
-- Une seule ligne ajoutée au début, le reste est identique à la version précédente.
CREATE OR REPLACE FUNCTION public.suivi_email_blocage(e suivi_emails)
 RETURNS text
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  f public.suivi_formateurs;
begin
  if e.type like 'participant\_%' then return public.suivi_email_blocage_participants(e); end if;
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
end $function$;

-- Seule la dernière condition de la dernière mise à jour change : elle ne touche plus que les emails aux organismes.
CREATE OR REPLACE FUNCTION public.suivi_preparer_emails_clients()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  where e.statut in ('a_valider', 'programme') and e.type <> 'annulation' and e.contact_id is not null
    and not exists (select 1 from public.suivi_seances s
                    where s.id = any (e.seance_ids) and coalesce(public.suivi_statut_client(s), '') <> 'annulee');

  return jsonb_build_object('prepares', (select count(*) from public.suivi_emails) - avant);
end $function$;

-- Les emails aux participants s'ajoutent à la fin.
CREATE OR REPLACE FUNCTION public.suivi_preparer_emails()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  return jsonb_build_object('prepares', (r->>'prepares')::int + nb + nb2 + public.suivi_preparer_emails_participants());
end $function$;

-- Pour un envoi à des participants : « 12 participants » à la place du nom, jamais d'adresse, et le nombre d'adresses qui ne marchent pas.
create or replace function public.suivi_nombre_participants(e public.suivi_emails)
returns text language sql stable set search_path = '' as $$
  select case when e.type like 'participant\_%' then n || case when n > 1 then ' participants' else ' participant' end end
  from (select case when e.statut in ('envoye', 'ecarte')
    then (select count(*) from public.suivi_envois_participants v where v.email_id = e.id and v.statut in ('envoye', 'ecarte'))
    else (select count(*) from public.suivi_destinataires(e)) end as n) x
$$;
CREATE OR REPLACE FUNCTION public.suivi_admin_emails()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
          'organisme', o.nom, 'contact', coalesce(f.nom, c.nom, public.suivi_nombre_participants(e)), 'email', coalesce(f.email, c.email), 'raison', e.raison,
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
          'organisme', o.nom, 'contact', coalesce(f.nom, c.nom, public.suivi_nombre_participants(e)), 'email', coalesce(e.destinataire, f.email, c.email), 'erreur', e.erreur,
          'injoignables', (select count(*) from public.suivi_envois_participants v where v.email_id = e.id and v.statut = 'non_distribue'),
          'seances', (select jsonb_agg(jsonb_build_object('titre', s.titre, 'debut', s.debut) order by s.debut)
                      from public.suivi_seances s where s.id = any (e.seance_ids))) x
        from public.suivi_emails e
        left join public.suivi_organismes o on o.id = e.organisme_id
        left join public.suivi_contacts c on c.id = e.contact_id
        left join public.suivi_formateurs f on f.id = e.formateur_id
        where e.statut in ('envoye', 'erreur', 'ecarte')
        order by coalesce(e.envoye_le, e.decide_le, e.cree_le) desc
        limit 50) t(x)), '[]'::jsonb));
end $function$;

-- « Ne pas envoyer » un email d'inscription : ces personnes ne seront plus proposées.
CREATE OR REPLACE FUNCTION public.suivi_admin_decider_email(p_email uuid, p_envoyer boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    if e.type like 'participant\_%' then
      insert into public.suivi_envois_participants (email_id, inscrit_id, adresse, statut)
      select e.id, d.inscrit_id, d.adresse, 'ecarte' from public.suivi_destinataires(e) d
      on conflict (email_id, inscrit_id) do update set statut = 'ecarte', le = now();
    end if;
    update public.suivi_emails set statut = 'ecarte', decide_le = now() where id = p_email;
  end if;
end $function$;

-- -----------------------------------------------------------------------------
-- 4. Envoi (fonction Edge suivi-emails, service_role uniquement)
-- -----------------------------------------------------------------------------
-- Tout ce qu'il faut pour écrire à chacun. Les réponses vont au responsable de l'organisme, sinon à l'administration.
create or replace function public.suivi_email_participants(p_email uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare e public.suivi_emails;
begin
  select * into e from public.suivi_emails where id = p_email and type like 'participant\_%';
  if e.id is null then return null; end if;
  return jsonb_build_object(
    'repondre_a', coalesce(
      (select c.email from public.suivi_seances s
       join public.suivi_organismes o on o.id = s.organisme_id and o.suivi_client
       cross join lateral unnest(s.contact_ids) with ordinality u(id, rang)
       join public.suivi_contacts c on c.id = u.id and not c.acces_coupe and coalesce(btrim(c.email), '') <> ''
       where s.id = any (e.seance_ids) order by s.debut nulls last, s.id, u.rang limit 1),
      (select g.repondre_a from public.suivi_reglages g)),
    'seances', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'titre', s.titre, 'sequence', q.titre, 'debut', s.debut, 'fin', s.fin, 'horaire_a_confirmer', s.horaire_a_confirmer,
        'lieu', case when not public.suivi_en_ligne(s) then s.lieu end, 'en_ligne', public.suivi_en_ligne(s),
        'lien', case e.type
          when 'participant_j2' then public.suivi_lien_reunion(s)
          when 'participant_modification' then e.details->'apres'->>'lien'
          when 'participant_inscription' then case when (now() at time zone 'Europe/Brussels')::date >= public.suivi_jour_rappel((s.debut at time zone 'Europe/Brussels')::date, 2)
            then public.suivi_lien_reunion(s) end end) order by s.debut nulls last, s.id)
      from public.suivi_seances s left join public.suivi_sequences q on q.id = s.sequence_id
      where s.id = any (e.seance_ids) and not s.absente_de_notion
        and (e.type = 'participant_annulation' or public.suivi_statut_client(s) = 'confirmee' or e.statut in ('envoye', 'ecarte'))), '[]'::jsonb),
    'destinataires', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.inscrit_id, 'prenom', d.prenom, 'nom', d.nom, 'email', d.adresse, 'seances', d.seances,
        -- Accepté puis perdu en route : le nouvel essai doit compter comme un autre email chez Resend.
        'refait', (select v.resend_id from public.suivi_envois_participants v where v.email_id = e.id and v.inscrit_id = d.inscrit_id)) order by lower(d.nom), lower(d.prenom), d.inscrit_id)
      from public.suivi_destinataires(e) d where e.statut not in ('envoye', 'ecarte')), '[]'::jsonb),
    'envois', coalesce((
      select jsonb_agg(jsonb_build_object('nom', i.prenom || ' ' || i.nom, 'email', v.adresse, 'statut', v.statut, 'erreur', v.erreur) order by lower(i.nom), lower(i.prenom), i.id)
      from public.suivi_envois_participants v join public.suivi_inscrits i on i.id = v.inscrit_id where v.email_id = e.id), '[]'::jsonb));
end $$;

-- Résultats, au fur et à mesure : une coupure ne fait jamais écrire deux fois à la même personne.
create or replace function public.suivi_envois_noter(p_email uuid, p_resultats jsonb)
returns void language sql volatile security definer set search_path = '' as $$
  insert into public.suivi_envois_participants (email_id, inscrit_id, adresse, statut, resend_id, erreur)
  select p_email, i.id, left(r->>'email', 254), r->>'statut', left(r->>'resend_id', 100), left(r->>'erreur', 300)
  from jsonb_array_elements(p_resultats) r join public.suivi_inscrits i on i.id = (r->>'id')::uuid
  on conflict (email_id, inscrit_id) do update set statut = excluded.statut, resend_id = coalesce(excluded.resend_id, public.suivi_envois_participants.resend_id), erreur = excluded.erreur, le = now()
$$;

create or replace function public.suivi_email_participants_fin(p_email uuid)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  e         public.suivi_emails;
  nb_partis int;
  nb_echecs int;
  v_erreur  text;
begin
  select * into e from public.suivi_emails where id = p_email and statut = 'en_cours' and type like 'participant\_%' for update;
  if e.id is null then return 'introuvable'; end if;
  select count(*) filter (where statut = 'envoye'), count(*) filter (where statut = 'echec'), max(erreur) filter (where statut = 'echec')
  into nb_partis, nb_echecs, v_erreur from public.suivi_envois_participants where email_id = e.id;
  update public.suivi_emails set
    statut = case when nb_echecs > 0 then 'erreur' else 'envoye' end, envoye_le = now(), raison = null,
    erreur = case when nb_echecs > 0 then left(format('%s sur %s pas partis. %s', nb_echecs, nb_partis + nb_echecs, v_erreur), 500) end
  where id = e.id;
  -- Ce que les participants savent maintenant.
  if nb_partis > 0 and e.type in ('participant_modification', 'participant_annulation') then
    update public.suivi_annonces_participants set etat = e.details->'apres' where seance_id = e.seance_ids[1];
  elsif nb_partis > 0 and e.type in ('participant_j2', 'participant_inscription') then
    -- Le lien envoyé (rappel J-2, ou inscription à partir de ce jour-là) : s'il change ensuite, on prévient.
    update public.suivi_annonces_participants a set etat = a.etat || jsonb_build_object('lien', public.suivi_lien_reunion(s))
    from public.suivi_seances s where s.id = a.seance_id and s.id = any (e.seance_ids) and public.suivi_lien_reunion(s) is not null
      and (now() at time zone 'Europe/Brussels')::date >= public.suivi_jour_rappel((s.debut at time zone 'Europe/Brussels')::date, 2);
  end if;
  return case when nb_echecs > 0 then 'erreur' else 'envoye' end;
end $$;

-- Retour de Resend après coup : adresse qui n'existe pas, email signalé comme indésirable, ou envoi échoué.
create or replace function public.suivi_retour_email(p_resend_id text, p_adresse_perdue boolean, p_raison text)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
begin
  update public.suivi_envois_participants
  set statut = case when p_adresse_perdue then 'non_distribue' else 'echec' end, erreur = left(p_raison, 300), le = now()
  where resend_id = p_resend_id and statut in ('envoye', 'echec', 'non_distribue');
  return found;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Écrans : réglage, fiche d'une séance, « Mes formations »
-- -----------------------------------------------------------------------------
create or replace function public.suivi_admin_regler_emails_participants(p_organisme uuid, p_mode text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare o public.suivi_organismes;
begin
  perform public.suivi_exiger_admin();
  if p_mode is null or p_mode not in ('jamais', 'a_valider', 'automatique') then raise exception 'Choix inconnu.' using errcode = '22023'; end if;
  select * into o from public.suivi_organismes where id = p_organisme for update;
  if o.id is null then raise exception 'Organisme introuvable.' using errcode = 'P0002'; end if;
  if p_mode <> 'jamais' and not o.inscriptions then
    raise exception 'Active d''abord « Inscriptions dans REVOLia Live » pour cet organisme.' using errcode = '22023';
  end if;
  if o.emails_participants = 'jamais' and p_mode <> 'jamais' then
    -- On repart de la situation d'aujourd'hui : rien d'ancien n'est annoncé.
    delete from public.suivi_annonces_participants a using public.suivi_seances s where s.id = a.seance_id and s.organisme_id = p_organisme;
    update public.suivi_organismes set emails_participants_depuis = now() where id = p_organisme;
  end if;
  update public.suivi_organismes set emails_participants = p_mode, maj_le = now() where id = p_organisme;
  perform public.suivi_preparer_emails_participants();
end $$;

-- Éteindre les inscriptions éteint aussi les emails : il faudra les rallumer exprès.
create or replace function public.suivi_admin_regler_inscriptions(p_organisme uuid, p_actif boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  if not coalesce(p_actif, false) then perform public.suivi_admin_regler_emails_participants(p_organisme, 'jamais'); end if;
  update public.suivi_organismes set inscriptions = coalesce(p_actif, false), maj_le = now() where id = p_organisme;
  if not found then raise exception 'Organisme introuvable.' using errcode = 'P0002'; end if;
end $$;

-- Nouveautés : le mode des emails par organisme et le lien de réunion de chaque séance en ligne (administration seulement).
create or replace function public.suivi_admin_inscriptions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return jsonb_build_object(
    'organismes', coalesce((select jsonb_agg(id) from public.suivi_organismes where inscriptions), '[]'::jsonb),
    'emails', coalesce((select jsonb_object_agg(id, emails_participants) from public.suivi_organismes where inscriptions), '{}'::jsonb),
    -- Séances à venir seulement : nombre d'inscrits et liste déclarée complète.
    'seances', coalesce((
      select jsonb_object_agg(s.id, jsonb_build_object(
        'inscrits', (select count(*) from public.suivi_inscriptions n join public.suivi_inscrits i on i.id = n.inscrit_id
                     where n.seance_id = s.id and i.organisme_id = s.organisme_id),
        'complete', exists (select 1 from public.suivi_listes_completes l where l.seance_id = s.id),
        'en_ligne', public.suivi_en_ligne(s), 'lien', public.suivi_lien_reunion(s), 'lien_connu', public.suivi_lien_connu(public.suivi_lien_reunion(s))))
      from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id and o.inscriptions
      where not s.absente_de_notion and s.statut_notion is distinct from 'Annulé' and not public.suivi_seance_finie(s)), '{}'::jsonb));
end $$;

-- La fiche des participants, complétée : emails partis et adresses qui ne marchent pas. Seulement les séances que la personne peut voir.
alter function public.suivi_participants_etat(uuid, uuid[], text) rename to suivi_participants_liste;
create or replace function public.suivi_participants_etat(p_organisme uuid, p_seances uuid[], p_role text)
returns jsonb language sql stable set search_path = '' as $$
  select public.suivi_participants_liste(p_organisme, p_seances, p_role) || jsonb_build_object(
    'emails_actifs', (select o.emails_participants <> 'jamais' from public.suivi_organismes o where o.id = p_organisme),
    'injoignables', coalesce((
      select jsonb_agg(i.id) from public.suivi_inscrits i
      where i.organisme_id = p_organisme and exists (select 1 from public.suivi_inscriptions n where n.inscrit_id = i.id and n.seance_id = any (p_seances))
        and exists (select 1 from public.suivi_envois_participants v join public.suivi_emails e on e.id = v.email_id
                    where v.adresse = i.email and v.statut = 'non_distribue' and e.organisme_id = p_organisme)), '[]'::jsonb),
    'envois', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.le desc) from (
        select e.type, max(v.le) as le, count(distinct v.inscrit_id) as nombre,
               case when e.type <> 'participant_inscription' then (select s.debut from public.suivi_seances s where s.id = e.seance_ids[1]) end as jour
        from public.suivi_emails e
        join public.suivi_envois_participants v on v.email_id = e.id and v.statut = 'envoye'
        join public.suivi_inscriptions n on n.inscrit_id = v.inscrit_id and n.seance_id = any (p_seances) and n.seance_id = any (e.seance_ids)
        where e.organisme_id = p_organisme and e.type like 'participant\_%'
        group by e.id order by 2 desc limit 30) x), '[]'::jsonb))
$$;

-- « Mes formations » : le lien de réunion en plus, pour une séance en ligne confirmée et pas encore terminée.
create or replace function public.suivi_mes_formations(p_connexion text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare c public.suivi_connexions_participant;
begin
  select * into c from public.suivi_connexions_participant
  where jeton_hash = public.suivi_empreinte(p_connexion) and revoquee_le is null and expire_le > now();
  if c.id is null then
    raise exception 'Votre connexion a expiré. Saisissez à nouveau votre adresse email.' using errcode = 'P0002';
  end if;
  update public.suivi_connexions_participant set derniere_visite_le = now() where id = c.id;
  return jsonb_build_object('email', c.email, 'seances', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'titre', s.titre, 'sequence', q.titre, 'organisme', o.nom, 'statut', public.suivi_statut_client(s),
             'debut', s.debut, 'fin', s.fin, 'horaire_a_confirmer', s.horaire_a_confirmer,
             -- Un lien de réunion écrit dans « Lieu » n'est pas un lieu.
             'lieu', case when public.suivi_en_ligne(s) then null else s.lieu end,
             'en_ligne', public.suivi_en_ligne(s),
             'lien', case when public.suivi_statut_client(s) = 'confirmee' then public.suivi_lien_participant(s) end) order by s.debut nulls last, s.titre)
    from public.suivi_seances_du_participant(c.email) s
    join public.suivi_organismes o on o.id = s.organisme_id
    left join public.suivi_sequences q on q.id = s.sequence_id), '[]'::jsonb));
end $$;

-- -----------------------------------------------------------------------------
-- 6. Droits
-- -----------------------------------------------------------------------------
revoke execute on function public.suivi_importer(jsonb), public.suivi_lien_connu(text), public.suivi_lien_reunion(public.suivi_seances),
  public.suivi_lien_participant(public.suivi_seances), public.suivi_etat_participants(public.suivi_seances, jsonb), public.suivi_destinataires(public.suivi_emails),
  public.suivi_emails_participants_voulus(), public.suivi_preparer_emails_participants(), public.suivi_email_blocage_participants(public.suivi_emails),
  public.suivi_nombre_participants(public.suivi_emails), public.suivi_email_participants(uuid), public.suivi_envois_noter(uuid, jsonb),
  public.suivi_email_participants_fin(uuid), public.suivi_retour_email(text, boolean, text),
  public.suivi_participants_etat(uuid, uuid[], text), public.suivi_participants_liste(uuid, uuid[], text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_importer(jsonb), public.suivi_email_participants(uuid), public.suivi_envois_noter(uuid, jsonb),
      public.suivi_email_participants_fin(uuid), public.suivi_retour_email(text, boolean, text) to service_role;
  end if;
end $$;
revoke execute on function public.suivi_admin_regler_emails_participants(uuid, text) from public, anon;
grant execute on function public.suivi_admin_regler_emails_participants(uuid, text) to authenticated;
