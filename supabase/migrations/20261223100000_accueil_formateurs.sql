-- =============================================================================
-- REVOLia Live — Accueil d'un nouveau formateur : invitation et page « Bien démarrer »
-- =============================================================================
-- Demande de JF du 23/12/2026. L'administration invite une adresse email ; à sa première connexion
-- (lien reçu à cette adresse), la personne devient formateur sans autre intervention.
-- L'application n'envoie aucun email d'invitation : JF met le lien dans son propre message.
-- « Bien démarrer » : cinq étapes cochées d'après ce que la personne a vraiment fait. Aucune note, rien
-- n'est bloqué. Voir docs/SPEC-ACCUEIL-FORMATEURS.md.
-- =============================================================================

create table public.formateurs_invitations (
  id      uuid primary key default gen_random_uuid(),
  email   text not null unique check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  nom     text check (char_length(nom) between 1 and 80),
  cree_le timestamptz not null default now()
);
alter table public.formateurs_invitations enable row level security;
revoke all on public.formateurs_invitations from public, anon, authenticated;

-- Une étape faite le reste : les sessions sont effacées après 90 jours, un quiz peut être supprimé.
create table public.formateurs_accueil (
  compte_id uuid primary key references public.formateurs (id) on delete cascade,
  invite_le timestamptz, -- rempli à la première connexion d'une personne invitée : elle seule voit le rappel
  profil_le timestamptz,
  essai_le  timestamptz,
  quiz_le   timestamptz,
  agenda_le timestamptz,
  jours_le  timestamptz
);
alter table public.formateurs_accueil enable row level security;
revoke all on public.formateurs_accueil from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Première connexion d'une personne invitée
-- -----------------------------------------------------------------------------
-- Vrai si le compte connecté est (devenu) formateur. L'adresse vient du compte, jamais du navigateur,
-- et doit être vérifiée. Un compte désactivé ne se réactive jamais ainsi.
create or replace function public.formateur_accepter_invitation()
returns boolean language plpgsql volatile security definer set search_path = '' as $$
declare
  u auth.users;
  i public.formateurs_invitations;
begin
  select * into u from auth.users
  where id = auth.uid() and not coalesce(is_anonymous, false) and email_confirmed_at is not null;
  if not found then return false; end if;
  delete from public.formateurs_invitations where email = lower(btrim(u.email)) returning * into i;
  if i.id is not null then
    insert into public.formateurs (id, email, nom) values (u.id, u.email, i.nom) on conflict (id) do nothing;
    insert into public.formateurs_accueil (compte_id, invite_le) values (u.id, now())
    on conflict (compte_id) do update set invite_le = excluded.invite_le;
  end if;
  -- Deux onglets ouverts en même temps : le second trouve l'invitation déjà utilisée, mais le compte est prêt.
  return public.est_formateur();
end $$;

-- -----------------------------------------------------------------------------
-- 2. « Bien démarrer »
-- -----------------------------------------------------------------------------
-- Ce qui est fait, d'après les données. Le quiz de démonstration (src/lib/quiz.ts) ne compte pas comme
-- premier quiz : on compte les questions qui ne viennent pas de lui, même s'il a été renommé ou dupliqué.
create or replace function public.accueil_etapes(p_compte uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'profil', a.profil_le is not null,
    'essai', a.essai_le is not null or exists (
      select 1 from public.sessions s where s.formateur_id = c.id and s.etat = 'terminee'
        and exists (select 1 from public.participants p where p.session_id = s.id)),
    'quiz', a.quiz_le is not null or exists (
      select 1 from public.quiz z join public.questions q on q.quiz_id = z.id
      where z.formateur_id = c.id and coalesce(q.enonce, '') not in (
        'Que veut dire « IA » ?', 'Qu''est-ce qu''un « prompt » ?', 'Quelle bonne habitude avoir avec une réponse de l''IA ?')
      group by z.id having count(*) >= 3),
    'agenda', a.agenda_le is not null or exists (
      select 1 from public.suivi_agendas g where g.compte_id = c.id and g.derniere_lecture_le is not null),
    'jours', a.jours_le is not null or exists (
      select 1 from public.suivi_disponibilites d where d.compte_id = c.id))
  from public.formateurs c left join public.formateurs_accueil a on a.compte_id = c.id
  where c.id = p_compte
$$;

create or replace function public.formateur_accueil()
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  e        jsonb := public.accueil_etapes(v_compte);
begin
  insert into public.formateurs_accueil as a (compte_id, essai_le, quiz_le, agenda_le, jours_le)
  values (v_compte, case when (e->>'essai')::boolean then now() end, case when (e->>'quiz')::boolean then now() end,
          case when (e->>'agenda')::boolean then now() end, case when (e->>'jours')::boolean then now() end)
  on conflict (compte_id) do update set
    essai_le = coalesce(a.essai_le, excluded.essai_le), quiz_le = coalesce(a.quiz_le, excluded.quiz_le),
    agenda_le = coalesce(a.agenda_le, excluded.agenda_le), jours_le = coalesce(a.jours_le, excluded.jours_le);
  return (
    select jsonb_build_object(
      'nom', c.nom,
      'email', c.email,
      'invite', a.invite_le is not null,
      'relie', cardinality(public.suivi_fiches_du_compte(v_compte)) > 0,
      -- Adresse créée mais pas encore lue par l'agenda : la page le dit, au lieu de laisser croire à un oubli.
      'agenda_en_attente', not (e->>'agenda')::boolean and exists (
        select 1 from public.suivi_agendas g where g.compte_id = v_compte and public.suivi_agenda_actif(g)),
      'etapes', e)
    from public.formateurs c join public.formateurs_accueil a on a.compte_id = c.id
    where c.id = v_compte);
end $$;

-- Le nom est celui des rapports envoyés aux participants (« Animé par … »).
create or replace function public.formateur_confirmer_profil(p_nom text)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte uuid := public.suivi_compte_connecte();
  v_nom    text := btrim(coalesce(p_nom, ''));
begin
  if char_length(v_nom) not between 1 and 80 then
    raise exception 'Écris ton prénom et ton nom (80 caractères au maximum).' using errcode = '22023';
  end if;
  update public.formateurs set nom = v_nom where id = v_compte;
  insert into public.formateurs_accueil (compte_id, profil_le) values (v_compte, now())
  on conflict (compte_id) do update set profil_le = excluded.profil_le;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Administration
-- -----------------------------------------------------------------------------
create or replace function public.admin_accueil()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    -- Fiches « Formateurs » de Notion qui n'ont ni compte ni invitation. Sans adresse, on ne peut pas inviter.
    'fiches', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'nom', f.nom, 'email', f.email, 'rappels', f.rappels) order by f.nom)
      from public.suivi_formateurs f
      where not f.absent_de_notion
        and not exists (select 1 from public.formateurs c where lower(btrim(c.email)) = f.email)
        and not exists (select 1 from public.formateurs_invitations i where i.email = f.email)), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'nom', i.nom, 'email', i.email, 'cree_le', i.cree_le) order by i.cree_le desc)
      from public.formateurs_invitations i), '[]'::jsonb),
    -- Où en sont les personnes invitées (les comptes plus anciens n'ont pas suivi ce parcours).
    'parcours', coalesce((
      select jsonb_object_agg(a.compte_id, public.accueil_etapes(a.compte_id))
      from public.formateurs_accueil a where a.invite_le is not null), '{}'::jsonb));
end $$;

-- p_fiche : une fiche Notion (nom et adresse repris). Sinon p_nom et p_email, pour quelqu'un qui n'y est pas.
create or replace function public.admin_inviter_formateur(p_fiche uuid, p_nom text, p_email text, p_rappels boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  f       public.suivi_formateurs;
  v_nom   text := p_nom;
  v_email text := p_email;
begin
  if not public.est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  if p_fiche is not null then
    select * into f from public.suivi_formateurs where id = p_fiche and not absent_de_notion;
    if not found then
      raise exception 'Cette fiche n''existe plus dans Notion. Recharge la page.' using errcode = 'P0002';
    end if;
    v_nom := f.nom;
    v_email := f.email;
  end if;
  v_email := lower(btrim(coalesce(v_email, '')));
  v_nom := nullif(btrim(left(btrim(coalesce(v_nom, '')), 80)), '');
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_email) > 254 then
    raise exception 'Il manque une adresse email valable. Vérifie-la, puis réessaie.' using errcode = '22023';
  end if;
  if exists (select 1 from public.formateurs where lower(btrim(email)) = v_email and actif) then
    raise exception 'Cette personne est déjà formateur.' using errcode = '23505';
  end if;
  if exists (select 1 from public.formateurs where lower(btrim(email)) = v_email) then
    raise exception 'Cette personne a déjà un compte, désactivé. Réactive-le dans la liste.' using errcode = '23505';
  end if;
  insert into public.formateurs_invitations (email, nom) values (v_email, v_nom)
  on conflict (email) do update set nom = excluded.nom;
  if p_fiche is not null and p_rappels is not null then
    update public.suivi_formateurs set rappels = p_rappels where id = p_fiche;
  end if;
end $$;

create or replace function public.admin_annuler_invitation(p_invitation uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  delete from public.formateurs_invitations where id = p_invitation;
end $$;

revoke execute on function public.accueil_etapes(uuid) from public, anon, authenticated;
revoke execute on function public.formateur_accepter_invitation(), public.formateur_accueil(), public.formateur_confirmer_profil(text),
  public.admin_accueil(), public.admin_inviter_formateur(uuid, text, text, boolean), public.admin_annuler_invitation(uuid) from public, anon;
grant execute on function public.formateur_accepter_invitation(), public.formateur_accueil(), public.formateur_confirmer_profil(text),
  public.admin_accueil(), public.admin_inviter_formateur(uuid, text, text, boolean), public.admin_annuler_invitation(uuid) to authenticated;
