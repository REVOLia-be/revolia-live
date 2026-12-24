-- =============================================================================
-- REVOLia Live — Suivi : lien d'inscription et « Mes formations » (participants, étape 2)
-- =============================================================================
-- Plan validé par JF le 24/12/2026. Voir docs/SPEC-PARTICIPANTS.md.
-- Règle de base : UN PROFIL APPARTIENT À UNE BOÎTE MAIL. Connaître un nom, une adresse ou le lien commun
-- ne donne accès à rien : il faut ouvrir un email reçu dans cette boîte. Il n'y a donc pas de table « comptes » :
-- une connexion porte une adresse prouvée, et montre les inscriptions faites à cette adresse, rien d'autre.
-- Lien commun : un par formation, arrêtable et remplaçable ; il n'ouvre qu'un formulaire vide.
-- =============================================================================

alter table public.suivi_inscrits drop constraint suivi_inscrits_ajoute_role_check;
alter table public.suivi_inscrits add constraint suivi_inscrits_ajoute_role_check
  check (ajoute_role in ('responsable', 'formateur', 'admin', 'participant'));
create index on public.suivi_inscrits (email);
alter table public.suivi_inscrits_journal drop constraint suivi_inscrits_journal_quoi_check;
alter table public.suivi_inscrits_journal add constraint suivi_inscrits_journal_quoi_check
  check (quoi in ('ajout', 'correction', 'retrait', 'retrait_jour', 'remise_jour', 'complete', 'rouverte', 'lien_cree', 'lien_remplace', 'lien_arrete'));

-- Le lien commun. Gardé en clair pour pouvoir être recopié : il n'ouvre qu'un formulaire vide.
create table public.suivi_liens_inscription (
  id           uuid primary key default gen_random_uuid(),
  jeton        text not null unique,
  organisme_id uuid not null references public.suivi_organismes (id) on delete cascade,
  -- Une séance de la formation ; les autres se retrouvent par le parcours.
  seance_id    uuid not null references public.suivi_seances (id) on delete cascade,
  cree_le      timestamptz not null default now(),
  arrete_le    timestamptz
);
create index on public.suivi_liens_inscription (seance_id);
create index on public.suivi_liens_inscription (organisme_id);

-- Inscription demandée, pas encore confirmée : invisible dans la liste, ne prend pas de place, effacée après 2 jours.
create table public.suivi_demandes_inscription (
  id         uuid primary key default gen_random_uuid(),
  lien_id    uuid not null references public.suivi_liens_inscription (id) on delete cascade,
  prenom     text not null check (char_length(prenom) between 1 and 80),
  nom        text not null check (char_length(nom) between 1 and 80),
  email      text not null check (char_length(email) <= 254),
  jeton_hash text not null unique,
  cree_le    timestamptz not null default now(),
  expire_le  timestamptz not null default now() + interval '24 hours',
  utilise_le timestamptz
);
create index on public.suivi_demandes_inscription (email, cree_le desc);
create index on public.suivi_demandes_inscription (lien_id, cree_le desc);

-- Appareil connecté d'un participant : 30 jours. L'adresse a été prouvée par un email ouvert.
create table public.suivi_connexions_participant (
  id                 uuid primary key default gen_random_uuid(),
  email              text not null check (char_length(email) <= 254),
  jeton_hash         text not null unique,
  cree_le            timestamptz not null default now(),
  expire_le          timestamptz not null default now() + interval '30 days',
  derniere_visite_le timestamptz,
  revoquee_le        timestamptz
);
create index on public.suivi_connexions_participant (email);

alter table public.suivi_liens_inscription      enable row level security;
alter table public.suivi_demandes_inscription   enable row level security;
alter table public.suivi_connexions_participant enable row level security;
revoke all on public.suivi_liens_inscription, public.suivi_demandes_inscription, public.suivi_connexions_participant
  from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Outils
-- -----------------------------------------------------------------------------
-- Même personne, écrite un peu autrement : accents, tirets, majuscules et ordre nom/prénom ne comptent pas.
create or replace function public.suivi_cle_personne(p_prenom text, p_nom text)
returns text language sql immutable set search_path = '' as $$
  select coalesce(
    (select string_agg(m, ' ' order by m collate "C")
     from regexp_split_to_table(regexp_replace(lower(regexp_replace(normalize(coalesce(p_prenom, '') || ' ' || coalesce(p_nom, ''), NFD), '[\u0300-\u036f]', '', 'g')), '[^a-z]+', ' ', 'g'), ' ') m
     where m <> ''),
    public.suivi_cle_nom(p_prenom, p_nom))
$$;

-- Boîte partagée (info@…) : chez un même organisme, seule la première personne inscrite avec l'adresse a l'accès.
create or replace function public.suivi_est_titulaire(i public.suivi_inscrits)
returns boolean language sql stable set search_path = '' as $$
  select i.email is not null and not exists (
    select 1 from public.suivi_inscrits x
    where x.organisme_id = i.organisme_id and x.email = i.email and (x.ajoute_le, x.id) < (i.ajoute_le, i.id)
      and public.suivi_cle_personne(x.prenom, x.nom) <> public.suivi_cle_personne(i.prenom, i.nom))
$$;

-- Les séances d'une adresse prouvée : ses propres inscriptions, chez les organismes qui ont activé les inscriptions.
create or replace function public.suivi_seances_du_participant(p_email text)
returns setof public.suivi_seances language sql stable set search_path = '' as $$
  select s.* from public.suivi_seances s
  where public.suivi_statut_client(s) is not null and exists (
    select 1 from public.suivi_inscrits i
    join public.suivi_inscriptions n on n.inscrit_id = i.id and n.seance_id = s.id
    join public.suivi_organismes o on o.id = i.organisme_id and o.inscriptions
    where i.email = p_email and i.organisme_id = s.organisme_id and public.suivi_est_titulaire(i))
$$;

-- Le lien en cours d'une formation (le plus récent si deux séances ont été regroupées après coup).
create or replace function public.suivi_lien_actif(p_organisme uuid, p_seance uuid)
returns public.suivi_liens_inscription language sql stable set search_path = '' as $$
  select l.* from public.suivi_liens_inscription l
  where l.organisme_id = p_organisme and l.arrete_le is null
    and l.seance_id in (select x.id from public.suivi_seances s join public.suivi_seances x on x.id = s.id or (x.sequence_id = s.sequence_id and x.organisme_id = s.organisme_id) where s.id = p_seance)
  order by l.cree_le desc, l.id limit 1
$$;

-- Ce que le lien permet : séances confirmées et pas terminées. « complet » quand toutes les places sont prises
-- (nombre indiqué dans Notion, sinon 15) ; « ferme » sinon (réglage éteint, liste déclarée complète, formation finie).
create or replace function public.suivi_lien_etat(l public.suivi_liens_inscription, out seances uuid[], out etat text)
language plpgsql stable set search_path = '' as $$
declare v_places int; v_inscrits int;
begin
  select array_agg(x.id order by x.debut nulls last, x.id), coalesce(max(x.participants_prevus) filter (where x.participants_prevus > 0), 15)
  into seances, v_places
  from public.suivi_seances_formation(l.seance_id) x
  join public.suivi_organismes o on o.id = x.organisme_id and o.inscriptions
  where x.organisme_id = l.organisme_id and public.suivi_statut_client(x) = 'confirmee';
  if l.arrete_le is not null or seances is null or exists (select 1 from public.suivi_listes_completes c where c.seance_id = any (seances)) then
    etat := 'ferme';
    return;
  end if;
  select count(distinct n.inscrit_id) into v_inscrits from public.suivi_inscriptions n
  join public.suivi_inscrits i on i.id = n.inscrit_id and i.organisme_id = l.organisme_id where n.seance_id = any (seances);
  etat := case when v_inscrits >= v_places then 'complet' else 'ouvert' end;
end $$;

-- Titre, dates et organisme : tout ce qu'un lien commun a le droit de montrer. Jamais un nom, un nombre ni un lieu.
create or replace function public.suivi_formation_publique(p_organisme uuid, p_seances uuid[])
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'organisme', (select o.nom from public.suivi_organismes o where o.id = p_organisme),
    'titre', (select coalesce(nullif(btrim(q.titre), ''), s.titre) from public.suivi_seances s left join public.suivi_sequences q on q.id = s.sequence_id
              where s.id = any (p_seances) order by s.debut nulls last, s.id limit 1),
    'jours', (select jsonb_agg(jsonb_build_object('titre', s.titre, 'debut', s.debut, 'fin', s.fin, 'horaire_a_confirmer', s.horaire_a_confirmer) order by s.debut nulls last, s.id)
              from public.suivi_seances s where s.id = any (p_seances)))
$$;

-- -----------------------------------------------------------------------------
-- 2. Le lien, côté responsable, formateur et administration
-- -----------------------------------------------------------------------------
create or replace function public.suivi_lien_agir(p_organisme uuid, p_seances uuid[], p_role text, p_par text, p_action text)
returns void language plpgsql volatile set search_path = '' as $$
declare
  v_lien public.suivi_liens_inscription;
  v_ref  uuid;
begin
  if p_action not in ('lien_creer', 'lien_remplacer', 'lien_arreter') then
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('suivi_inscrits:' || p_organisme::text, 0));
  select s.id into v_ref from public.suivi_seances s
  where s.id = any (p_seances) and public.suivi_statut_client(s) = 'confirmee' order by s.debut nulls last, s.id limit 1;
  v_lien := public.suivi_lien_actif(p_organisme, p_seances[1]);
  if p_action = 'lien_arreter' or (p_action = 'lien_remplacer' and v_ref is not null) then
    update public.suivi_liens_inscription l set arrete_le = now()
    where l.organisme_id = p_organisme and l.arrete_le is null and l.seance_id in (
      select x.id from public.suivi_seances s join public.suivi_seances x on x.id = s.id or (x.sequence_id = s.sequence_id and x.organisme_id = s.organisme_id) where s.id = p_seances[1]);
  end if;
  if p_action = 'lien_arreter' then
    if v_lien.id is not null then
      insert into public.suivi_inscrits_journal (seance_id, quoi, role, par) values (coalesce(v_ref, p_seances[1]), 'lien_arrete', p_role, p_par);
    end if;
    return;
  end if;
  if v_ref is null then
    raise exception 'Le lien n''est possible que pour une formation confirmée et pas encore terminée.' using errcode = '22023';
  end if;
  -- Deux clics, ou deux personnes : le lien déjà en cours est gardé.
  if p_action = 'lien_creer' and v_lien.id is not null then return; end if;
  insert into public.suivi_liens_inscription (jeton, organisme_id, seance_id) values (replace(gen_random_uuid()::text, '-', ''), p_organisme, v_ref);
  insert into public.suivi_inscrits_journal (seance_id, quoi, role, par)
  values (v_ref, case when p_action = 'lien_remplacer' then 'lien_remplace' else 'lien_cree' end, p_role, p_par);
end $$;

-- Nouveautés par rapport à l'étape 1 : « lien », « partage » (adresse déjà utilisée par une autre personne) et « ajoute_par » pour une inscription par le lien.
create or replace function public.suivi_participants_etat(p_organisme uuid, p_seances uuid[], p_role text)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'modifiable', p_role = 'admin' or exists (
      select 1 from public.suivi_seances s where s.id = any (p_seances) and not public.suivi_seance_finie(s)),
    -- Nombre prévu dans Notion ; null = pas indiqué (15 places par défaut).
    'places', (select max(s.participants_prevus) from public.suivi_seances s where s.id = any (p_seances) and s.participants_prevus > 0),
    'complete', (select jsonb_build_object('le', l.le, 'par', case when l.role = 'responsable' or p_role <> 'responsable' then l.par else 'REVOLia' end)
                 from public.suivi_listes_completes l where l.seance_id = any (p_seances) order by l.le limit 1),
    'seances', (select jsonb_agg(jsonb_build_object('id', s.id, 'titre', s.titre, 'debut', s.debut, 'finie', public.suivi_seance_finie(s))
                                 order by s.debut nulls last, s.titre)
                from public.suivi_seances s where s.id = any (p_seances)),
    'lien_possible', exists (select 1 from public.suivi_seances s where s.id = any (p_seances) and public.suivi_statut_client(s) = 'confirmee'),
    'lien', (select jsonb_build_object('jeton', l.jeton, 'cree_le', l.cree_le, 'etat', (public.suivi_lien_etat(l)).etat,
               -- Combien, jamais qui : rien n'est prouvé tant que l'email n'est pas confirmé.
               'en_attente', (select count(distinct d.email) from public.suivi_demandes_inscription d where d.lien_id = l.id and d.expire_le > now()
                              and not exists (select 1 from public.suivi_demandes_inscription u where u.lien_id = l.id and u.email = d.email and u.utilise_le is not null)))
             from public.suivi_lien_actif(p_organisme, p_seances[1]) l where l.id is not null),
    'inscrits', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', i.id, 'prenom', i.prenom, 'nom', i.nom, 'email', i.email, 'seances', x.seances,
               'partage', i.email is not null and not public.suivi_est_titulaire(i),
               'ajoute_le', i.ajoute_le,
               -- Le client ne voit jamais le nom d'un formateur.
               'ajoute_par', case when i.ajoute_role = 'participant' then 'le lien d''inscription'
                                  when i.ajoute_role = 'responsable' or p_role <> 'responsable' then i.ajoute_par else 'REVOLia' end)
             order by lower(i.nom), lower(i.prenom), i.id)
      from public.suivi_inscrits i
      join (select n.inscrit_id, jsonb_agg(n.seance_id) as seances from public.suivi_inscriptions n
            where n.seance_id = any (p_seances) group by n.inscrit_id) x on x.inscrit_id = i.id
      where i.organisme_id = p_organisme), '[]'::jsonb),
    'historique', case when p_role = 'admin' then coalesce((
      select jsonb_agg(to_jsonb(h) order by h.le desc, h.id desc) from (
        select j.id, j.quoi, j.personne, j.role, j.par, j.le, s.debut as jour
        from public.suivi_inscrits_journal j join public.suivi_seances s on s.id = j.seance_id
        where j.seance_id = any (p_seances) order by j.le desc, j.id desc limit 50) h), '[]'::jsonb) end)
$$;

-- Les deux portes d'entrée de l'étape 1 : mêmes droits, seule la dernière ligne change (actions du lien).
create or replace function public.suivi_participants_client(p_connexion text, p_seance uuid, p_action text default 'lire', p_donnees jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_contact public.suivi_contacts;
  v_org     uuid;
  v_actif   boolean;
  v_seances uuid[];
begin
  select c.* into v_contact from public.suivi_connexions x join public.suivi_contacts c on c.id = x.contact_id
  where x.jeton_hash = public.suivi_empreinte(p_connexion) and x.revoquee_le is null and x.expire_le > now();
  if v_contact.id is null or not exists (select 1 from public.suivi_organismes_du_contact(v_contact.id)) then
    raise exception 'Votre connexion a expiré. Saisissez à nouveau votre adresse email.' using errcode = '28000';
  end if;
  select s.organisme_id, o.inscriptions into v_org, v_actif
  from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id
  where s.id = p_seance and public.suivi_statut_client(s) in ('confirmee', 'realisee')
    and s.organisme_id in (select public.suivi_organismes_du_contact(v_contact.id));
  if v_org is not null and v_actif then
    select array_agg(x.id) into v_seances from public.suivi_seances_formation(p_seance) x
    where public.suivi_statut_client(x) in ('confirmee', 'realisee');
  end if;
  if v_seances is null then
    if p_action = 'lire' then return null; end if;
    raise exception 'Cette liste n''est pas accessible.' using errcode = '42501';
  end if;
  if p_action like 'lien\_%' then
    perform public.suivi_lien_agir(v_org, v_seances, 'responsable', v_contact.nom, p_action);
    return public.suivi_participants_etat(v_org, v_seances, 'responsable');
  end if;
  return public.suivi_participants_agir(v_org, v_seances, 'responsable', v_contact.nom, p_action, p_donnees);
end $$;

create or replace function public.suivi_participants_equipe(p_seance uuid, p_admin boolean, p_action text default 'lire', p_donnees jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_compte  uuid := public.suivi_compte_connecte();
  v_role    text := case when coalesce(p_admin, false) then 'admin' else 'formateur' end;
  v_fiches  uuid[];
  v_org     uuid;
  v_seances uuid[];
  v_par     text;
begin
  if coalesce(p_admin, false) then perform public.suivi_exiger_admin(); end if;
  v_fiches := public.suivi_fiches_du_compte(v_compte);
  select array_agg(x.id) into v_seances from public.suivi_seances_formation(p_seance) x
  where coalesce(p_admin, false) or (x.formateur_ids && v_fiches and public.suivi_statut_client(x) in ('confirmee', 'realisee'));
  select o.id into v_org from public.suivi_seances s join public.suivi_organismes o on o.id = s.organisme_id and o.inscriptions
  where s.id = p_seance;
  if v_org is null or v_seances is null or not (p_seance = any (v_seances)) then
    if p_action = 'lire' then return null; end if;
    raise exception 'Cette liste n''est pas accessible.' using errcode = '42501';
  end if;
  select coalesce((select f.nom from public.suivi_formateurs f where f.id = any (v_fiches) limit 1), c.email) into v_par
  from public.formateurs c where c.id = v_compte;
  if p_action like 'lien\_%' then
    perform public.suivi_lien_agir(v_org, v_seances, v_role, coalesce(v_par, ''), p_action);
    return public.suivi_participants_etat(v_org, v_seances, v_role);
  end if;
  return public.suivi_participants_agir(v_org, v_seances, v_role, coalesce(v_par, ''), p_action, p_donnees);
end $$;

-- -----------------------------------------------------------------------------
-- 3. Le lien, côté participant
-- -----------------------------------------------------------------------------
create or replace function public.suivi_lien_du_jeton(p_jeton text)
returns public.suivi_liens_inscription language plpgsql stable set search_path = '' as $$
declare l public.suivi_liens_inscription;
begin
  select * into l from public.suivi_liens_inscription where jeton = p_jeton and arrete_le is null;
  if l.id is null then
    raise exception 'Ce lien d''inscription n''est plus actif. Demandez le nouveau lien à votre organisme de formation.' using errcode = 'P0002';
  end if;
  return l;
end $$;

-- Page du lien commun (sans connexion). Fermé : aucun détail.
create or replace function public.suivi_inscription_lire(p_jeton text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare l public.suivi_liens_inscription := public.suivi_lien_du_jeton(p_jeton); e record;
begin
  select * into e from public.suivi_lien_etat(l);
  if e.etat = 'ferme' then return jsonb_build_object('etat', 'ferme'); end if;
  return jsonb_build_object('etat', e.etat) || public.suivi_formation_publique(l.organisme_id, e.seances);
end $$;

-- Demande d'inscription (fonction Edge suivi-acces, service_role uniquement). Rien n'est ajouté à la liste.
-- Les refus ne dépendent jamais de l'adresse : null = limite atteinte, et la page affiche le même message que d'habitude.
create or replace function public.suivi_demander_inscription(p_jeton text, p_prenom text, p_nom text, p_email text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  l       public.suivi_liens_inscription := public.suivi_lien_du_jeton(p_jeton);
  e       record;
  p       record;
  v_jeton text;
begin
  select * into e from public.suivi_lien_etat(l);
  if e.etat <> 'ouvert' then
    raise exception '%', case when e.etat = 'complet' then 'Cette formation est complète. Contactez votre organisme de formation.'
      else 'Les inscriptions à cette formation sont closes. Contactez votre organisme de formation.' end using errcode = '22023';
  end if;
  p := public.suivi_personne_nette(jsonb_build_object('prenom', p_prenom, 'nom', p_nom, 'email', p_email));
  if p.email is null then raise exception 'Indiquez votre adresse email.' using errcode = '22023'; end if;
  -- Un nom n'est pas une publicité : ni adresse web, ni chiffre.
  if (p.prenom || ' ' || p.nom) ~ '[0-9/:@<>{}\[\]_#?&=%\\|]|\.[^ ]' then
    raise exception 'Le prénom et le nom ne peuvent contenir que des lettres.' using errcode = '22023';
  end if;

  -- Un seul calcul à la fois par lien, puis par adresse : des demandes simultanées ne contournent pas les limites.
  perform pg_advisory_xact_lock(hashtextextended('suivi_lien:' || l.id::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('suivi_mail:' || p.email, 0));
  -- Par adresse (tous liens confondus) : 3 par heure, 5 par jour. Par lien : 60 par heure, 200 par jour. En tout : 300 par heure.
  if (select count(*) from public.suivi_demandes_inscription d where d.email = p.email and d.cree_le > now() - interval '1 hour') >= 3
     or (select count(*) from public.suivi_demandes_inscription d where d.email = p.email and d.cree_le > now() - interval '1 day') >= 5
     or (select count(*) from public.suivi_demandes_inscription d where d.lien_id = l.id and d.cree_le > now() - interval '1 hour') >= 60
     or (select count(*) from public.suivi_demandes_inscription d where d.lien_id = l.id and d.cree_le > now() - interval '1 day') >= 200
     or (select count(*) from public.suivi_demandes_inscription d where d.cree_le > now() - interval '1 hour') >= 300 then
    return null;
  end if;
  v_jeton := public.suivi_nouveau_jeton();
  insert into public.suivi_demandes_inscription (lien_id, prenom, nom, email, jeton_hash)
  values (l.id, p.prenom, p.nom, p.email, public.suivi_empreinte(v_jeton));
  return jsonb_build_object('jeton', v_jeton, 'email', p.email) || public.suivi_formation_publique(l.organisme_id, e.seances);
end $$;

-- Email ouvert : ce qui va être confirmé (le nom a été tapé par quelqu'un, la personne le relit avant de valider).
create or replace function public.suivi_demande_du_jeton(p_jeton text)
returns public.suivi_demandes_inscription language plpgsql volatile set search_path = '' as $$
declare d public.suivi_demandes_inscription;
begin
  select * into d from public.suivi_demandes_inscription where jeton_hash = public.suivi_empreinte(p_jeton) for update;
  if d.id is null or d.utilise_le is not null or d.expire_le < now() then
    raise exception 'Ce lien n''est plus valable : il sert une seule fois, pendant 24 heures.' using errcode = 'P0002';
  end if;
  return d;
end $$;

create or replace function public.suivi_inscription_relire(p_jeton text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d public.suivi_demandes_inscription := public.suivi_demande_du_jeton(p_jeton);
  l public.suivi_liens_inscription;
  e record;
begin
  select * into l from public.suivi_liens_inscription where id = d.lien_id;
  select * into e from public.suivi_lien_etat(l);
  if e.etat = 'ferme' then
    raise exception 'Les inscriptions à cette formation sont closes. Contactez votre organisme de formation.' using errcode = '22023';
  end if;
  return jsonb_build_object('prenom', d.prenom, 'nom', d.nom, 'email', d.email) || public.suivi_formation_publique(l.organisme_id, e.seances);
end $$;

-- Confirmation : c'est seulement ici que la personne entre dans la liste.
-- Renvoie la connexion à « Mes formations », ou null si l'adresse est déjà celle d'une autre personne (boîte partagée).
create or replace function public.suivi_inscription_confirmer(p_jeton text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d         public.suivi_demandes_inscription := public.suivi_demande_du_jeton(p_jeton);
  l         public.suivi_liens_inscription;
  e         record;
  v_inscrit public.suivi_inscrits;
  v_cnx     text;
begin
  select * into l from public.suivi_liens_inscription where id = d.lien_id;
  -- Même verrou que la liste : deux confirmations simultanées ne prennent pas la même dernière place.
  perform pg_advisory_xact_lock(hashtextextended('suivi_inscrits:' || l.organisme_id::text, 0));
  select * into l from public.suivi_liens_inscription where id = d.lien_id;
  select * into e from public.suivi_lien_etat(l);
  if e.etat = 'ferme' then
    raise exception 'Les inscriptions à cette formation sont closes. Contactez votre organisme de formation.' using errcode = '22023';
  end if;

  -- Déjà sur la liste : même adresse et même personne, ou même personne notée sans adresse par l'organisme.
  select i.* into v_inscrit from public.suivi_inscrits i
  where i.organisme_id = l.organisme_id and (i.email = d.email or i.email is null)
    and public.suivi_cle_personne(i.prenom, i.nom) = public.suivi_cle_personne(d.prenom, d.nom)
    and exists (select 1 from public.suivi_inscriptions n where n.inscrit_id = i.id and n.seance_id = any (e.seances))
  order by (i.email is not null) desc, i.ajoute_le, i.id limit 1;

  if v_inscrit.id is null then
    if e.etat = 'complet' then
      raise exception 'Cette formation est complète. Contactez votre organisme de formation.' using errcode = '22023';
    end if;
    insert into public.suivi_inscrits (organisme_id, prenom, nom, email, ajoute_role)
    values (l.organisme_id, d.prenom, d.nom, d.email, 'participant') returning * into v_inscrit;
    insert into public.suivi_inscriptions (inscrit_id, seance_id) select v_inscrit.id, unnest(e.seances);
    insert into public.suivi_inscrits_journal (seance_id, quoi, personne, role, par)
    values (e.seances[1], 'ajout', d.prenom || ' ' || d.nom, 'participant', 'le lien d''inscription');
  elsif v_inscrit.email is null then
    update public.suivi_inscrits set email = d.email where id = v_inscrit.id returning * into v_inscrit;
    insert into public.suivi_inscrits_journal (seance_id, quoi, personne, role, par)
    values (e.seances[1], 'correction', v_inscrit.prenom || ' ' || v_inscrit.nom, 'participant', 'le lien d''inscription');
  end if;
  update public.suivi_demandes_inscription set utilise_le = now() where id = d.id;

  if public.suivi_est_titulaire(v_inscrit) then
    v_cnx := public.suivi_nouveau_jeton();
    insert into public.suivi_connexions_participant (email, jeton_hash) values (d.email, public.suivi_empreinte(v_cnx));
  end if;
  return jsonb_build_object('connexion', v_cnx);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Connexion par email : la même page pour un responsable et un participant
-- -----------------------------------------------------------------------------
-- Changements : les participants sont reconnus ; une rafale d'adresses inconnues ne bloque plus les vraies personnes.
create or replace function public.suivi_demander_lien(p_email text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v_email       text := lower(btrim(left(coalesce(p_email, ''), 254)));
  v_contact     public.suivi_contacts;
  v_participant boolean;
  v_jeton       text;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('suivi_mail:' || v_email, 0));
  -- 3 demandes par adresse et par heure.
  if (select count(*) from public.suivi_demandes_lien
      where email = v_email and cree_le > now() - interval '1 hour') >= 3 then
    return null;
  end if;

  select c.* into v_contact
  from public.suivi_contacts c
  where c.email = v_email
    and exists (select 1 from public.suivi_organismes_du_contact(c.id))
  order by c.maj_le desc
  limit 1;
  v_participant := exists (select 1 from public.suivi_seances_du_participant(v_email));

  if v_contact.id is null and not v_participant then
    if (select count(*) from public.suivi_demandes_lien where jeton_hash is null and cree_le > now() - interval '1 hour') < 200 then
      insert into public.suivi_demandes_lien (email) values (v_email);
    end if;
    return null;
  end if;
  -- Emails envoyés par heure : 60 aux responsables, 200 aux participants. L'un n'épuise pas l'autre.
  if (select count(*) from public.suivi_demandes_lien
      where jeton_hash is not null and (contact_id is null) = (v_contact.id is null) and cree_le > now() - interval '1 hour')
     >= (case when v_contact.id is null then 200 else 60 end) then
    return null;
  end if;

  v_jeton := public.suivi_nouveau_jeton();
  insert into public.suivi_demandes_lien (contact_id, email, jeton_hash)
  values (v_contact.id, v_email, public.suivi_empreinte(v_jeton));
  return jsonb_build_object('jeton', v_jeton, 'email', v_email, 'nom', v_contact.nom);
end $$;

-- Ouvre le ou les espaces de l'adresse : suivi de l'organisme, « Mes formations », ou les deux.
create or replace function public.suivi_ouvrir_acces(p_jeton text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  d             public.suivi_demandes_lien;
  v_responsable text;
  v_participant text;
begin
  select * into d from public.suivi_demandes_lien where jeton_hash = public.suivi_empreinte(p_jeton) for update;
  if d.id is not null and d.utilise_le is null and d.expire_le >= now() then
    if d.contact_id is not null and exists (select 1 from public.suivi_organismes_du_contact(d.contact_id)) then
      v_responsable := public.suivi_nouveau_jeton();
      insert into public.suivi_connexions (contact_id, jeton_hash) values (d.contact_id, public.suivi_empreinte(v_responsable));
    end if;
    if exists (select 1 from public.suivi_seances_du_participant(d.email)) then
      v_participant := public.suivi_nouveau_jeton();
      insert into public.suivi_connexions_participant (email, jeton_hash) values (d.email, public.suivi_empreinte(v_participant));
    end if;
  end if;
  if v_responsable is null and v_participant is null then
    raise exception 'Ce lien n''est plus valable. Demandez-en un nouveau avec votre adresse email.' using errcode = 'P0002';
  end if;
  update public.suivi_demandes_lien set utilise_le = now() where id = d.id;
  return jsonb_build_object('responsable', v_responsable, 'participant', v_participant);
end $$;

-- « Mes formations » : seulement ses propres séances. Rien sur les autres inscrits, ni montant, ni formateur, ni bon de commande.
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
             -- Un lien de réunion écrit dans « Lieu » n'est pas un lieu : il viendra avec les rappels (étape 3).
             'lieu', case when s.modalite = 'en_ligne' or s.lieu ~* '(https?://|www\.)' then null else s.lieu end,
             'en_ligne', s.modalite = 'en_ligne' or coalesce(s.lieu ~* '(https?://|www\.)', false)) order by s.debut nulls last, s.titre)
    from public.suivi_seances_du_participant(c.email) s
    join public.suivi_organismes o on o.id = s.organisme_id
    left join public.suivi_sequences q on q.id = s.sequence_id), '[]'::jsonb));
end $$;

create or replace function public.suivi_participant_se_deconnecter(p_connexion text)
returns void language sql volatile security definer set search_path = '' as $$
  update public.suivi_connexions_participant set revoquee_le = now()
  where jeton_hash = public.suivi_empreinte(p_connexion) and revoquee_le is null;
$$;

-- -----------------------------------------------------------------------------
-- 5. RGPD : demandes effacées après 2 jours, connexions 30 jours après leur fin, liens après 12 mois
-- -----------------------------------------------------------------------------
create or replace function public.suivi_purger_inscrits()
returns int language plpgsql volatile security definer set search_path = '' as $$
declare nb int;
begin
  delete from public.suivi_inscrits i
  where not exists (select 1 from public.suivi_inscriptions n join public.suivi_seances s on s.id = n.seance_id
                    where n.inscrit_id = i.id and coalesce(s.fin, s.debut, s.cree_le) >= now() - interval '12 months');
  get diagnostics nb = row_count;
  delete from public.suivi_inscrits_journal j
  using public.suivi_seances s
  where s.id = j.seance_id and greatest(j.le, coalesce(s.fin, s.debut, s.cree_le)) < now() - interval '12 months';
  delete from public.suivi_demandes_inscription where cree_le < now() - interval '2 days';
  delete from public.suivi_connexions_participant where least(expire_le, coalesce(revoquee_le, expire_le)) < now() - interval '30 days';
  delete from public.suivi_liens_inscription l using public.suivi_seances s
  where s.id = l.seance_id and greatest(l.cree_le, coalesce(s.fin, s.debut, s.cree_le)) < now() - interval '12 months';
  return nb;
end $$;

-- -----------------------------------------------------------------------------
-- 6. Droits
-- -----------------------------------------------------------------------------
revoke execute on function public.suivi_cle_personne(text, text), public.suivi_est_titulaire(public.suivi_inscrits),
  public.suivi_seances_du_participant(text), public.suivi_lien_actif(uuid, uuid), public.suivi_lien_etat(public.suivi_liens_inscription),
  public.suivi_formation_publique(uuid, uuid[]), public.suivi_lien_agir(uuid, uuid[], text, text, text), public.suivi_lien_du_jeton(text),
  public.suivi_demande_du_jeton(text), public.suivi_demander_inscription(text, text, text, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.suivi_demander_inscription(text, text, text, text) to service_role;
  end if;
end $$;
revoke execute on function public.suivi_inscription_lire(text), public.suivi_inscription_relire(text), public.suivi_inscription_confirmer(text),
  public.suivi_ouvrir_acces(text), public.suivi_mes_formations(text), public.suivi_participant_se_deconnecter(text) from public;
grant execute on function public.suivi_inscription_lire(text), public.suivi_inscription_relire(text), public.suivi_inscription_confirmer(text),
  public.suivi_ouvrir_acces(text), public.suivi_mes_formations(text), public.suivi_participant_se_deconnecter(text) to anon, authenticated;
