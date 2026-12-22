-- =============================================================================
-- REVOLia Live — Suivi : « Mon planning » du formateur et son abonnement agenda
-- =============================================================================
-- Demande de JF du 22/12/2026 : l'abonnement agenda est d'abord destiné aux formateurs.
-- Le compte de l'application (public.formateurs, connexion par lien reçu par email) est relié à la
-- fiche « Formateurs » de Notion (public.suivi_formateurs) par l'adresse email, rien d'autre à régler.
-- Le formateur ne voit que les séances confirmées (ou annulées après confirmation) qui lui sont
-- attribuées, jamais un montant, un bon de commande ni un lien de réunion.
-- L'abonnement suit les mêmes règles que celui des organismes (migration suivi_agenda).
-- =============================================================================

-- Un abonnement appartient à un interlocuteur OU à un compte formateur.
alter table public.suivi_agendas
  alter column contact_id drop not null,
  add column compte_id uuid references public.formateurs (id) on delete cascade,
  add constraint suivi_agendas_proprietaire_check check (num_nonnulls(contact_id, compte_id) = 1);
create index suivi_agendas_compte_id_idx on public.suivi_agendas (compte_id);

-- -----------------------------------------------------------------------------
-- Outils
-- -----------------------------------------------------------------------------
-- Fiches Notion d'un compte actif. Compte désactivé ou adresse changée : plus aucune fiche, donc un planning vide.
create or replace function public.suivi_fiches_du_compte(p_compte uuid)
returns uuid[] language sql stable set search_path = '' as $$
  select coalesce(array_agg(f.id), '{}')
  from public.formateurs c
  join public.suivi_formateurs f on f.email = lower(btrim(c.email)) and not f.absent_de_notion
  where c.id = p_compte and c.actif
$$;

create or replace function public.suivi_compte_connecte()
returns uuid language plpgsql stable set search_path = '' as $$
begin
  if not public.est_formateur() then
    raise exception 'Réservé aux formateurs. Reconnecte-toi, puis réessaie.' using errcode = '42501';
  end if;
  return auth.uid();
end $$;

-- Une adresse de réunion encodée à la place du lieu ne sort jamais.
create or replace function public.suivi_en_ligne(s public.suivi_seances)
returns boolean language sql stable set search_path = '' as $$
  select s.modalite is not distinct from 'en_ligne'
    or coalesce(s.lieu, '') ~* 'https?://|www\.|zoom|teams\.|meet\.google'
$$;

revoke execute on function public.suivi_fiches_du_compte(uuid), public.suivi_compte_connecte(),
  public.suivi_en_ligne(public.suivi_seances) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Page « Mon planning » (formateur connecté)
-- -----------------------------------------------------------------------------
create or replace function public.suivi_mon_planning()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  v_fiches uuid[] := public.suivi_fiches_du_compte(v_compte);
begin
  return jsonb_build_object(
    'email', (select email from public.formateurs where id = v_compte),
    'relie', cardinality(v_fiches) > 0,
    'maintenant', now(),
    'mis_a_jour_le', (select max(termine_le) from public.suivi_synchros where reussie),
    'seances', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id,
               'titre', s.titre,
               'organisme', o.nom,
               'statut', public.suivi_statut_client(s),
               'debut', s.debut,
               'fin', s.fin,
               'horaire_a_confirmer', s.horaire_a_confirmer,
               'en_ligne', public.suivi_en_ligne(s),
               'lieu', case when public.suivi_en_ligne(s) then null else s.lieu end,
               'participants_prevus', s.participants_prevus) order by s.debut nulls last, s.titre)
      from public.suivi_seances s
      left join public.suivi_organismes o on o.id = s.organisme_id
      where s.formateur_ids && v_fiches and public.suivi_statut_client(s) is not null), '[]'::jsonb));
end $$;

create or replace function public.suivi_formateur_agendas()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_compte uuid := public.suivi_compte_connecte();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'type', a.type, 'cree_le', a.cree_le, 'derniere_lecture_le', a.derniere_lecture_le)
                     order by a.cree_le)
    from public.suivi_agendas a where a.compte_id = v_compte and public.suivi_agenda_actif(a)), '[]'::jsonb);
end $$;

-- Renvoie le jeton de l'adresse : montré une seule fois, il n'est gardé nulle part en clair.
create or replace function public.suivi_formateur_creer_agenda(p_type text)
returns text language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  v_jeton  text;
begin
  if p_type is null or p_type not in ('google', 'outlook', 'apple', 'autre') then
    raise exception 'Choisis d''abord ton agenda.' using errcode = '22023';
  end if;
  if cardinality(public.suivi_fiches_du_compte(v_compte)) = 0 then
    raise exception 'Ton compte n''est pas encore relié à ta fiche de formateur. Demande à JF de vérifier ton adresse email.' using errcode = '22023';
  end if;
  -- Une création à la fois par compte : la limite tient même si l'on clique deux fois.
  perform 1 from public.formateurs where id = v_compte for update;
  if (select count(*) from public.suivi_agendas a where a.compte_id = v_compte and public.suivi_agenda_actif(a)) >= 5 then
    raise exception 'Tu as déjà 5 agendas synchronisés. Arrêtes-en un pour en ajouter un autre.' using errcode = '22023';
  end if;
  v_jeton := public.suivi_nouveau_jeton();
  insert into public.suivi_agendas (compte_id, type, jeton_hash) values (v_compte, p_type, public.suivi_empreinte(v_jeton));
  return v_jeton;
end $$;

create or replace function public.suivi_formateur_arreter_agenda(p_agenda uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v_compte uuid := public.suivi_compte_connecte();
begin
  update public.suivi_agendas set arrete_le = now() where id = p_agenda and compte_id = v_compte and arrete_le is null;
end $$;

revoke execute on function public.suivi_mon_planning(), public.suivi_formateur_agendas(),
  public.suivi_formateur_creer_agenda(text), public.suivi_formateur_arreter_agenda(uuid) from public, anon;
grant execute on function public.suivi_mon_planning(), public.suivi_formateur_agendas(),
  public.suivi_formateur_creer_agenda(text), public.suivi_formateur_arreter_agenda(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 2. Lecture par l'agenda : mêmes règles, selon le propriétaire de l'abonnement
-- -----------------------------------------------------------------------------
-- Pour un formateur, chaque séance porte en plus « formateur » (vrai) et le nom de l'organisme.
create or replace function public.suivi_agenda_flux(p_jeton text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a        public.suivi_agendas;
  v_fiches uuid[] := '{}';
begin
  select * into a from public.suivi_agendas where jeton_hash = public.suivi_empreinte(p_jeton);
  if a.id is null then return null; end if;
  if not public.suivi_agenda_actif(a) then return '[]'::jsonb; end if;
  -- Une écriture par heure au plus : certains agendas relisent très souvent.
  update public.suivi_agendas set derniere_lecture_le = now()
  where id = a.id and (derniere_lecture_le is null or derniere_lecture_le < now() - interval '1 hour');
  if a.compte_id is not null then v_fiches := public.suivi_fiches_du_compte(a.compte_id); end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id,
             'titre', s.titre,
             'annulee', public.suivi_statut_client(s) = 'annulee',
             'debut', s.debut,
             'fin', s.fin,
             'horaire_a_confirmer', s.horaire_a_confirmer,
             'en_ligne', public.suivi_en_ligne(s),
             'lieu', case when public.suivi_en_ligne(s) then null else s.lieu end,
             'modifie_le', coalesce(s.notion_modifie_le, s.cree_le))
           || case when a.compte_id is null then '{}'::jsonb
                   else jsonb_build_object('formateur', true, 'organisme', o.nom) end
           order by s.debut, s.titre)
    from public.suivi_seances s
    left join public.suivi_organismes o on o.id = s.organisme_id
    where (case when a.compte_id is null then s.organisme_id in (select public.suivi_organismes_du_contact(a.contact_id))
                else s.formateur_ids && v_fiches end)
      and s.debut >= now() - interval '3 months'
      and public.suivi_statut_client(s) is not null), '[]'::jsonb);
end $$;
