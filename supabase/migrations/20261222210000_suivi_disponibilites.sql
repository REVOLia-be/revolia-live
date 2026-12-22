-- =============================================================================
-- REVOLia Live — Suivi : jours libres ou réservés à REVOLia, indiqués par chaque formateur
-- =============================================================================
-- Demande de JF du 22/12/2026. Dans « Mon planning », le formateur marque ses jours « Libre » ou
-- « Réservé à REVOLia ». Un jour sans marque veut dire « pas indiqué », jamais « pas disponible ».
-- L'administration voit ces jours quand elle choisit le formateur d'une séance : c'est une aide,
-- rien n'est attribué ni bloqué. Aucun client n'y a accès. Voir docs/SPEC-SUIVI-CLIENT.md.
-- =============================================================================

create table public.suivi_disponibilites (
  compte_id uuid not null references public.formateurs (id) on delete cascade,
  jour      date not null,
  etat      text not null check (etat in ('libre', 'reserve')),
  maj_le    timestamptz not null default now(),
  primary key (compte_id, jour)
);
alter table public.suivi_disponibilites enable row level security;
revoke all on public.suivi_disponibilites from public, anon, authenticated;

create or replace function public.suivi_aujourdhui()
returns date language sql stable set search_path = '' as $$ select (now() at time zone 'Europe/Brussels')::date $$;
revoke execute on function public.suivi_aujourdhui() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Le formateur lit et marque ses jours
-- -----------------------------------------------------------------------------
create or replace function public.suivi_mes_jours()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_compte uuid := public.suivi_compte_connecte();
begin
  return coalesce((select jsonb_object_agg(d.jour, d.etat) from public.suivi_disponibilites d
                   where d.compte_id = v_compte and d.jour >= public.suivi_aujourdhui()), '{}'::jsonb);
end $$;

-- p_etat null = effacer la marque.
create or replace function public.suivi_marquer_jour(p_jour date, p_etat text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_compte uuid := public.suivi_compte_connecte();
begin
  if p_jour is null or p_jour < public.suivi_aujourdhui() or p_jour > public.suivi_aujourdhui() + 730 then
    raise exception 'Choisis un jour entre aujourd''hui et dans deux ans.' using errcode = '22023';
  end if;
  if p_etat is null then
    delete from public.suivi_disponibilites where compte_id = v_compte and jour = p_jour;
    return;
  end if;
  if p_etat not in ('libre', 'reserve') then
    raise exception 'Choisis « Libre » ou « Réservé à REVOLia ».' using errcode = '22023';
  end if;
  if cardinality(public.suivi_fiches_du_compte(v_compte)) = 0 then
    raise exception 'Ton compte n''est pas encore relié à ta fiche de formateur. Demande à JF de vérifier ton adresse email.' using errcode = '22023';
  end if;
  insert into public.suivi_disponibilites (compte_id, jour, etat) values (v_compte, p_jour, p_etat)
  on conflict (compte_id, jour) do update set etat = excluded.etat, maj_le = now();
end $$;

-- -----------------------------------------------------------------------------
-- 2. L'administration, au moment de choisir le formateur d'une séance
-- -----------------------------------------------------------------------------
-- Pour le jour de cette séance : ce que chaque formateur a indiqué, et s'il donne déjà une autre séance
-- (toute séance pas annulée, pré-réservation comprise). Un formateur sans rien à signaler est absent.
create or replace function public.suivi_admin_formateurs_du_jour(p_seance uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_jour date;
begin
  perform public.suivi_exiger_admin();
  select (debut at time zone 'Europe/Brussels')::date into v_jour from public.suivi_seances where id = p_seance;
  return coalesce((
    select jsonb_object_agg(x.id, jsonb_build_object('etat', x.etat, 'occupe', x.occupe))
    from (
      select f.id,
             (select d.etat from public.suivi_disponibilites d join public.formateurs c on c.id = d.compte_id
              where d.jour = v_jour and c.actif and lower(btrim(c.email)) = f.email limit 1) as etat,
             exists (select 1 from public.suivi_seances s
                     where s.id <> p_seance and f.id = any (s.formateur_ids) and not s.absente_de_notion
                       and s.statut_notion is distinct from 'Annulé'
                       and (s.debut at time zone 'Europe/Brussels')::date = v_jour) as occupe
      from public.suivi_formateurs f where not f.absent_de_notion) x
    where x.etat is not null or x.occupe), '{}'::jsonb);
end $$;

revoke execute on function public.suivi_mes_jours(), public.suivi_marquer_jour(date, text),
  public.suivi_admin_formateurs_du_jour(uuid) from public, anon;
grant execute on function public.suivi_mes_jours(), public.suivi_marquer_jour(date, text),
  public.suivi_admin_formateurs_du_jour(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. RGPD : un jour passé depuis 90 jours ne sert plus à rien
-- -----------------------------------------------------------------------------
select cron.schedule('revolia-live-suivi-purge-disponibilites', '47 3 * * *', 'delete from public.suivi_disponibilites where jour < current_date - 90');
