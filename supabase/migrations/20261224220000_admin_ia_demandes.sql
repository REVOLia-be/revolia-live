-- =============================================================================
-- REVOLia Live — Connecteur d'administration (étape 2 : les demandes à confirmer)
-- =============================================================================
-- Plan validé par JF le 24/12/2026. Voir docs/SPEC-CONNECTEUR-ADMINISTRATION.md.
-- Retirer un participant, changer un responsable ou son accès, inviter ou attribuer un formateur : l'IA dépose une
-- demande, et rien ne change avant un clic de l'administrateur dans REVOLia Live (« Suivi clients », « À confirmer »).
--   * côté connecteur, une seule porte : admin_ia_demander. Elle n'exécute jamais rien ;
--   * côté écran, admin_ia_confirmer_demande exige est_admin(), qui est faux pour une application connectée ;
--   * les phrases que l'administrateur lit sont écrites ici, jamais par l'IA.
-- =============================================================================

create table public.admin_ia_demandes (
  id           uuid primary key default gen_random_uuid(),
  client_id    text not null,
  compte_id    uuid not null references public.formateurs (id) on delete cascade,
  application  text not null default '',
  action       text not null check (action in ('ajouter', 'corriger', 'retirer', 'responsable_ajouter', 'responsable_remplacer', 'acces_couper', 'acces_rendre', 'formateur_inviter', 'formateur_attribuer')),
  organisme_id uuid references public.suivi_organismes (id) on delete cascade,
  seance_id    uuid references public.suivi_seances (id) on delete cascade,
  donnees      jsonb not null,
  resume       text not null,
  -- Ce qui va se passer, une phrase par ligne.
  effets       text[] not null default '{}',
  -- L'état des données au moment de la demande : s'il change, il faut une nouvelle demande.
  etat         text not null,
  cree_le      timestamptz not null default now(),
  -- Effacée dès la décision, ou au bout de deux jours : elle peut contenir des noms.
  expire_le    timestamptz not null default now() + interval '2 days'
);
create index on public.admin_ia_demandes (compte_id, cree_le);
alter table public.admin_ia_demandes enable row level security;
revoke all on public.admin_ia_demandes from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 1. Outils internes
-- -----------------------------------------------------------------------------
create or replace function public.admin_ia_jour(p timestamptz)
returns text language sql stable set search_path = '' as $$
  select coalesce(to_char(p at time zone 'Europe/Brussels', 'DD/MM/YYYY'), 'date à fixer')
$$;

create or replace function public.admin_ia_titre(o public.suivi_organismes, p_seances uuid[])
returns text language sql stable set search_path = '' as $$
  select '« ' || (public.admin_ia_presenter(o, p_seances)->>'titre') || ' » (' || o.nom
    || coalesce(', ' || (select to_char(min(s.debut) at time zone 'Europe/Brussels', 'DD/MM/YYYY') from public.suivi_seances s where s.id = any (p_seances) and not public.suivi_seance_finie(s)), '') || ')'
$$;

-- Une séance qu'on peut encore changer.
create or replace function public.admin_ia_modifiable(s public.suivi_seances)
returns boolean language sql stable set search_path = '' as $$
  select not s.absente_de_notion and s.statut_notion not ilike 'annul%' and (s.debut is null or not public.suivi_seance_finie(s))
$$;

-- Les organismes où une adresse est contact : la coupure vaut pour tous.
create or replace function public.admin_ia_organismes_de(p_email text)
returns text language sql stable set search_path = '' as $$
  select coalesce(string_agg(o.nom, ', ' order by o.nom), '') from public.suivi_organismes o
  where exists (select 1 from public.suivi_seances s join public.suivi_contacts c on c.id = any (s.contact_ids)
                where s.organisme_id = o.id and not s.absente_de_notion and c.email = p_email)
$$;

-- Empreinte de tout ce sur quoi porte une demande (sauf les listes de participants : voir admin_ia_formation).
create or replace function public.admin_ia_empreinte(p_action text, p_seance uuid, d jsonb)
returns text language sql stable set search_path = '' as $$
  select md5(concat_ws('|', p_action,
    (select string_agg(concat_ws(',', s.id, s.organisme_id, s.debut, s.statut_notion, s.absente_de_notion, case when p_action = 'formateur_attribuer' then s.formateur_ids::text end), ';' order by s.id)
     from public.suivi_seances s where s.id = p_seance or d->'seances' ? s.id::text),
    (select string_agg(concat_ws(',', c.id, c.nom, c.email, case when p_action in ('acces_couper', 'acces_rendre') then c.acces_coupe::text || public.admin_ia_organismes_de(c.email) end), ';' order by c.id)
     from public.suivi_contacts c where c.id::text in (d->>'contact', d#>>'{personne,id}')),
    (select concat_ws(',', f.id, f.nom, f.email, f.absent_de_notion) from public.suivi_formateurs f where f.id::text = d->>'formateur')))
$$;

create or replace function public.admin_ia_deposer(
  a public.admin_ia_applications, p_action text, p_organisme uuid, p_seance uuid, p_donnees jsonb, p_resume text, p_effets text[], p_etat text)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('admin_ia:' || a.compte_id::text, 0));
  -- La même demande refaite remplace la précédente.
  delete from public.admin_ia_demandes x where x.expire_le < now()
    or (x.compte_id = a.compte_id and x.action = p_action and x.seance_id is not distinct from p_seance and x.donnees = p_donnees);
  if (select count(*) from public.admin_ia_demandes x where x.compte_id = a.compte_id) >= 20 then
    raise exception 'Il y a déjà 20 demandes à confirmer. Ouvre « À confirmer » dans REVOLia Live, puis réessaie.' using errcode = '22023';
  end if;
  insert into public.admin_ia_demandes (client_id, compte_id, application, action, organisme_id, seance_id, donnees, resume, effets, etat)
  values (a.client_id, a.compte_id, a.nom, p_action, p_organisme, p_seance, p_donnees, p_resume, p_effets, p_etat) returning id into v_id;
  return jsonb_build_object('demande_id', v_id, 'resume', p_resume, 'effets', to_jsonb(p_effets),
    'a_confirmer_ici', 'https://quiz.revolia.be/admin/suivi?vue=confirmer',
    'suite', 'RIEN n''est fait. Montre le résumé et les effets, puis donne le lien : la personne doit confirmer elle-même dans REVOLia Live, dans les deux jours. Tu ne peux pas confirmer à sa place.');
end $$;

-- La personne qui devient responsable : déjà connue (son identifiant), ou prénom, nom et adresse à créer dans Notion.
create or replace function public.admin_ia_personne(p jsonb, out personne jsonb, out nom text, out email text, out remarque text)
language plpgsql stable set search_path = '' as $$
declare
  c public.suivi_contacts;
  n record;
begin
  if nullif(p->>'responsable_id', '') is not null then
    select * into c from public.suivi_contacts x where x.id::text = p->>'responsable_id';
    if c.id is null then raise exception 'Personne introuvable. Relis la liste avec lister_organismes.' using errcode = 'P0002'; end if;
    if c.email is null then raise exception '% n''a pas d''adresse email. Ajoute-la dans Notion, puis recommence.', c.nom using errcode = '22023'; end if;
  else
    n := public.suivi_personne_nette(p);
    if n.email is null then raise exception 'Il faut l''adresse email de cette personne : elle s''en sert pour se connecter.' using errcode = '22023'; end if;
    select * into c from public.suivi_contacts x where x.email = n.email order by x.maj_le desc limit 1;
    if c.id is not null and public.suivi_cle_personne(n.prenom, n.nom) <> public.suivi_cle_personne('', c.nom) then
      remarque := 'Attention : l''adresse ' || n.email || ' est déjà celle de ' || c.nom || ' dans Notion. C''est cette fiche qui servira.';
    end if;
  end if;
  if c.id is not null then
    personne := jsonb_build_object('id', c.id); nom := c.nom; email := c.email;
  else
    personne := jsonb_build_object('prenom', n.prenom, 'nom', n.nom, 'email', n.email); nom := n.prenom || ' ' || n.nom; email := n.email;
  end if;
  if exists (select 1 from public.suivi_contacts x where x.email = admin_ia_personne.email and x.acces_coupe) then
    raise exception 'L''accès de % est coupé. Rends-le d''abord, ou choisis une autre personne.', nom using errcode = '22023';
  end if;
end $$;

-- Participants : le même enregistrement pour un aperçu accepté et pour une demande confirmée.
create or replace function public.admin_ia_enregistrer(p_action text, p_organisme uuid, p_seance uuid, p_donnees jsonb, p_etat text, p_compte uuid, p_application text)
returns jsonb language plpgsql volatile set search_path = '' as $$
declare
  f     record;
  v_par text;
begin
  f := public.admin_ia_formation(p_seance);
  if f.etat <> p_etat or (f.organisme).id <> p_organisme then
    raise exception 'La formation ou ses réglages ont changé depuis. Refais la demande.' using errcode = '22023';
  end if;
  if p_donnees ? 'avant' and not exists (
    select 1 from public.suivi_inscrits i where i.id = (p_donnees->>'id')::uuid and md5(concat_ws('|', i.prenom, i.nom, coalesce(i.email, ''))) = p_donnees->>'avant') then
    raise exception 'Cette fiche a changé depuis. Refais la demande.' using errcode = '22023';
  end if;
  select coalesce(nullif(btrim(c.nom), ''), c.email) || ' (avec ' || coalesce(nullif(p_application, ''), 'une application') || ')' into v_par from public.formateurs c where c.id = p_compte;
  return public.suivi_participants_agir(p_organisme, f.seances, 'admin', v_par, p_action, p_donnees - 'avant');
end $$;

create or replace function public.admin_ia_appliquer(p_apercu uuid, p_resume text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a      public.admin_ia_applications;
  v      public.admin_ia_apercus;
  e      jsonb;
  v_fait jsonb;
begin
  a := public.admin_ia_exiger();
  -- Pris une seule fois : un second appel ne trouve plus rien.
  delete from public.admin_ia_apercus x
  where x.id = p_apercu and x.client_id = a.client_id and x.compte_id = a.compte_id and x.expire_le > now() returning x.* into v;
  if v.id is null then
    raise exception 'Cet aperçu n''existe plus : il a déjà servi, il a expiré ou il a été remplacé. Refais un aperçu.' using errcode = 'P0002';
  end if;
  -- La phrase montrée à la personne au moment d'autoriser doit être celle de l'aperçu.
  if lower(public.suivi_texte_net(p_resume)) is distinct from lower(public.suivi_texte_net(v.resume)) then
    raise exception 'Le résumé ne correspond pas à l''aperçu. Recopie exactement le champ « resume ».' using errcode = '22023';
  end if;
  e := public.admin_ia_enregistrer(v.action, v.organisme_id, v.seance_id, v.donnees, v.etat, a.compte_id, a.nom);
  v_fait := case v.action when 'ajouter' then e->'fait' when 'complete' then v.donnees else '{}'::jsonb end;
  perform public.admin_ia_noter(a, v.action, v.organisme_id, v.seance_id, v_fait);
  return jsonb_build_object('enregistre', true, 'resume', v.resume, 'resultat', v_fait, 'inscrits', jsonb_array_length(e->'inscrits'));
end $$;

-- -----------------------------------------------------------------------------
-- 2. Côté connecteur : déposer une demande, et relire celles qui attendent
-- -----------------------------------------------------------------------------
create or replace function public.admin_ia_demander(p_action text, p_donnees jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a          public.admin_ia_applications;
  o          public.suivi_organismes;
  s          public.suivi_seances;
  c          public.suivi_contacts;
  f          public.suivi_formateurs;
  i          public.suivi_inscrits;
  fo         record;
  p          record;
  d          jsonb;
  e          text[] := '{}';
  v_ids      uuid[];
  v_seance   uuid;
  v_resume   text;
  v_etat     text;
  v_nom      text;
  v_email    text;
  v_ailleurs text;
  n          int;
begin
  a := public.admin_ia_exiger();

  if p_action = 'retirer' then
    v_seance := nullif(p_donnees->>'seance_id', '')::uuid;
    fo := public.admin_ia_formation(v_seance);
    o := fo.organisme;
    if not exists (select 1 from public.suivi_seances x where x.id = any (fo.seances) and not public.suivi_seance_finie(x)) then
      raise exception 'Cette formation est terminée. Corrige sa liste dans REVOLia Live.' using errcode = '22023';
    end if;
    select x.* into i from public.suivi_inscrits x where x.id::text = p_donnees->>'participant_id' and x.organisme_id = o.id
      and exists (select 1 from public.suivi_inscriptions t where t.inscrit_id = x.id and t.seance_id = any (fo.seances));
    if i.id is null then raise exception 'Cette personne n''est pas sur la liste de cette formation. Relis la liste avec lire_participants.' using errcode = 'P0002'; end if;
    d := jsonb_build_object('id', i.id, 'avant', md5(concat_ws('|', i.prenom, i.nom, coalesce(i.email, ''))));
    if coalesce((p_donnees->>'ce_jour_seulement')::boolean, false) and cardinality(fo.seances) > 1 then
      select * into s from public.suivi_seances x where x.id = v_seance;
      if not exists (select 1 from public.suivi_inscriptions t where t.inscrit_id = i.id and t.seance_id = v_seance) then
        raise exception 'Cette personne n''est pas inscrite à ce jour-là.' using errcode = '22023';
      end if;
      d := d || jsonb_build_object('seance', v_seance);
      v_resume := 'Retirer ' || i.prenom || ' ' || i.nom || ' du ' || public.admin_ia_jour(s.debut) || ' : ' || public.admin_ia_titre(o, fo.seances);
      e := array['Cette personne garde ses autres jours.'];
    else
      select count(*) into n from public.suivi_inscriptions t where t.inscrit_id = i.id and t.seance_id = any (fo.seances);
      v_resume := 'Retirer ' || i.prenom || ' ' || i.nom || ' : ' || public.admin_ia_titre(o, fo.seances);
      e := array[case when n > 1 then 'Cette personne est retirée des ' || n || ' jours de la formation.' else 'Cette personne est retirée de la liste.' end];
    end if;
    e := e || 'Aucun email ne la prévient : dis-le-lui toi-même.'::text;
    v_etat := fo.etat;

  elsif p_action in ('responsable_ajouter', 'responsable_remplacer') then
    select * into o from public.suivi_organismes x where x.id::text = p_donnees->>'organisme_id';
    if o.id is null then raise exception 'Organisme introuvable. Relis la liste avec lister_organismes.' using errcode = 'P0002'; end if;
    if not o.suivi_client then raise exception '« % » n''a pas de page client : aucun responsable ne peut y être ajouté.', o.nom using errcode = '22023'; end if;
    if p_action = 'responsable_remplacer' then
      select * into c from public.suivi_contacts x where x.id::text = p_donnees->>'responsable_id';
      if c.id is null then raise exception 'Responsable introuvable. Relis la liste avec lister_organismes.' using errcode = 'P0002'; end if;
      select array_agg(x.id order by x.debut nulls last, x.id) into v_ids from public.suivi_seances x
      where x.organisme_id = o.id and c.id = any (x.contact_ids) and public.admin_ia_modifiable(x);
      if v_ids is null then raise exception '% n''est responsable d''aucune séance à venir de « % ». Demande plutôt de couper son accès.', c.nom, o.nom using errcode = '22023'; end if;
    elsif jsonb_typeof(p_donnees->'seance_ids') = 'array' then
      select array_agg(x.id order by x.debut nulls last, x.id) into v_ids from public.suivi_seances x
      where p_donnees->'seance_ids' ? x.id::text and x.organisme_id = o.id and public.admin_ia_modifiable(x);
      if coalesce(cardinality(v_ids), 0) <> (select count(distinct t) from jsonb_array_elements_text(p_donnees->'seance_ids') t) or v_ids is null then
        raise exception 'Une de ces séances est passée, annulée ou d''un autre organisme. Relis-les avec lister_formations.' using errcode = '22023';
      end if;
    else
      select array_agg(x.id order by x.debut nulls last, x.id) into v_ids from public.suivi_seances x
      where x.organisme_id = o.id and public.admin_ia_modifiable(x) and 'contact_manquant' = any (public.suivi_alertes(x));
      if v_ids is null then raise exception 'Toutes les séances à venir de « % » ont déjà un responsable. Précise les séances à compléter.', o.nom using errcode = '22023'; end if;
    end if;
    if cardinality(v_ids) > 30 then raise exception '30 séances au maximum à la fois. Fais-le dans la fiche de l''organisme, dans REVOLia Live.' using errcode = '22023'; end if;
    p := public.admin_ia_personne(p_donnees->'personne');
    if p.email = c.email then raise exception 'C''est l''adresse de la personne à remplacer. Donne celle de la personne qui prend la suite.' using errcode = '22023'; end if;
    d := jsonb_build_object('personne', p.personne, 'seances', to_jsonb(v_ids)) || case when c.id is null then '{}'::jsonb else jsonb_build_object('contact', c.id) end;
    v_resume := case when c.id is null then 'Ajouter ' || p.nom || ' comme responsable : ' else 'Remplacer ' || c.nom || ' par ' || p.nom || ' : ' end || o.nom;
    e := array_remove(array[p.remarque], null)
      || (p.nom || ' (' || p.email || ') pourra se connecter et voir toutes les séances confirmées de ' || o.nom || '.')
      || case when p.personne ? 'id' then '{}'::text[] else array['Une fiche sera créée dans Notion, « Contacts ».'] end
      || (select 'Séances : ' || string_agg(public.admin_ia_jour(x.debut) || ' ' || x.titre, ' ; ' order by x.debut nulls last, x.id) || '.' from public.suivi_seances x where x.id = any (v_ids))
      || case when not exists (select 1 from public.suivi_seances x where x.id = any (v_ids) and public.suivi_statut_confirme(x.statut_notion)) or o.mode_email = 'jamais' then 'Aucun email ne part.'
              when o.mode_email = 'automatique' then 'Un email de confirmation ou de rappel peut partir tout seul vers ' || p.nom || '.'
              else 'Si un email est préparé pour ' || p.nom || ', il attendra ta validation.' end;
    if c.id is not null and not c.acces_coupe and c.email is not null then
      v_ailleurs := public.admin_ia_organismes_de(c.email);
      e := e || ('L''accès de ' || c.nom || ' est ensuite coupé' || case when v_ailleurs like '%, %' then ', dans tous ses organismes : ' || v_ailleurs else '' end || '.');
    end if;

  elsif p_action in ('acces_couper', 'acces_rendre') then
    select * into c from public.suivi_contacts x where x.id::text = p_donnees->>'responsable_id';
    if c.id is null then raise exception 'Responsable introuvable. Relis la liste avec lister_organismes.' using errcode = 'P0002'; end if;
    if c.email is null then raise exception '% n''a pas d''adresse email : cette personne ne peut pas se connecter.', c.nom using errcode = '22023'; end if;
    if c.acces_coupe = (p_action = 'acces_couper') then
      raise exception 'Rien à changer : l''accès de % est déjà %.', c.nom, case when c.acces_coupe then 'coupé' else 'ouvert' end using errcode = '22023';
    end if;
    d := jsonb_build_object('contact', c.id);
    v_ailleurs := coalesce(nullif(public.admin_ia_organismes_de(c.email), ''), 'aucun organisme');
    if p_action = 'acces_couper' then
      v_resume := 'Couper l''accès de ' || c.nom || ' (' || c.email || ')';
      e := array['La coupure vaut partout : ' || v_ailleurs || '.', 'Ses appareils sont déconnectés, ses agendas s''arrêtent, et ses emails en attente sont effacés.'];
      select count(*) into n from public.suivi_seances x join public.suivi_organismes y on y.id = x.organisme_id and y.suivi_client
      where c.id = any (x.contact_ids) and public.admin_ia_modifiable(x)
        and not exists (select 1 from public.suivi_contacts z where z.id = any (x.contact_ids) and z.email is not null and z.email <> c.email and not z.acces_coupe);
      if n > 0 then e := e || (case when n > 1 then n || ' séances à venir n''auront' else 'Une séance à venir n''aura' end || ' plus personne à prévenir.'); end if;
    else
      v_resume := 'Rendre l''accès à ' || c.nom || ' (' || c.email || ')';
      e := array['Cette personne pourra de nouveau se connecter et recevoir les emails : ' || v_ailleurs || '.', 'Ses anciens appareils et agendas ne sont pas reconnectés.'];
    end if;

  elsif p_action = 'formateur_inviter' then
    if nullif(p_donnees->>'formateur_id', '') is not null then
      select * into f from public.suivi_formateurs x where x.id::text = p_donnees->>'formateur_id' and not x.absent_de_notion;
      if f.id is null then raise exception 'Formateur introuvable. Relis la liste avec lister_formateurs.' using errcode = 'P0002'; end if;
      v_nom := f.nom; v_email := f.email;
      if v_email is null then raise exception 'La fiche de % n''a pas d''adresse email dans Notion. Ajoute-la, puis recommence.', f.nom using errcode = '22023'; end if;
    else
      v_nom := left(public.suivi_texte_net(p_donnees->>'nom'), 80);
      p := public.suivi_personne_nette(jsonb_build_object('prenom', '-', 'nom', v_nom, 'email', p_donnees->>'email'));
      v_email := p.email;
      if v_email is null then raise exception 'Il faut le nom et l''adresse email de la personne à inviter.' using errcode = '22023'; end if;
    end if;
    if exists (select 1 from public.formateurs x where lower(btrim(x.email)) = v_email) then
      raise exception '% a déjà un compte. S''il est désactivé, réactive-le dans REVOLia Live, Administration.', v_nom using errcode = '22023';
    end if;
    if exists (select 1 from public.formateurs_invitations x where x.email = v_email) then
      raise exception '% est déjà invité. Le lien à copier est dans REVOLia Live, Administration.', v_nom using errcode = '22023';
    end if;
    d := jsonb_build_object('nom', v_nom, 'email', v_email) || case when f.id is null then '{}'::jsonb else jsonb_build_object('formateur', f.id) end;
    v_resume := 'Inviter ' || v_nom || ' (' || v_email || ') comme formateur';
    e := array['Cette personne pourra créer des quiz et voir ses séances.', 'Aucun email ne part : tu copieras le lien d''invitation après ta confirmation.'];

  elsif p_action = 'formateur_attribuer' then
    select * into s from public.suivi_seances x where x.id::text = p_donnees->>'seance_id';
    if s.id is null or not public.admin_ia_modifiable(s) then raise exception 'Séance introuvable, passée ou annulée. Cherche-la à nouveau avec lister_formations.' using errcode = 'P0002'; end if;
    v_seance := s.id;
    select * into o from public.suivi_organismes x where x.id = s.organisme_id;
    if cardinality(s.formateur_ids) > 1 then raise exception 'Cette séance a plusieurs formateurs. Change-les directement dans Notion.' using errcode = '22023'; end if;
    select string_agg(x.nom, ', ') into v_nom from public.suivi_formateurs x where x.id = any (s.formateur_ids);
    if nullif(p_donnees->>'formateur_id', '') is not null then
      select * into f from public.suivi_formateurs x where x.id::text = p_donnees->>'formateur_id' and not x.absent_de_notion;
      if f.id is null then raise exception 'Formateur introuvable. Relis la liste avec lister_formateurs.' using errcode = 'P0002'; end if;
    end if;
    if f.id is not distinct from s.formateur_ids[1] then raise exception 'Rien à changer : c''est déjà le cas pour cette séance.' using errcode = '22023'; end if;
    d := jsonb_build_object('formateur', f.id);
    v_resume := case when f.id is null then 'Retirer ' || coalesce(v_nom, 'le formateur') || ' : ' else 'Attribuer ' || f.nom || ' : ' end
      || '« ' || s.titre || ' » (' || concat_ws(', ', o.nom, public.admin_ia_jour(s.debut)) || ')';
    e := array['Le champ « Formateurs » de la commande est modifié dans Notion.'];
    if f.id is not null then
      if v_nom is not null then e := e || (f.nom || ' remplace ' || v_nom || '.'); end if;
      select string_agg(x.titre, ', ' order by x.debut) into v_ailleurs from public.suivi_seances x
      where x.id <> s.id and f.id = any (x.formateur_ids) and public.admin_ia_modifiable(x)
        and (x.debut at time zone 'Europe/Brussels')::date = (s.debut at time zone 'Europe/Brussels')::date;
      if v_ailleurs is not null then e := e || ('Attention : ' || f.nom || ' donne déjà une séance ce jour-là (' || v_ailleurs || ').'); end if;
      e := e || case when f.rappels then f.nom || ' recevra les rappels de cette séance, une fois confirmée.' else 'Les rappels sont éteints pour ' || f.nom || ' : aucun email.' end;
    end if;
    if v_nom is not null then e := e || (v_nom || ' n''est pas prévenu : fais-le toi-même.'); end if;

  else
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;

  return public.admin_ia_deposer(a, p_action, o.id, v_seance, d, v_resume, e, coalesce(v_etat, public.admin_ia_empreinte(p_action, v_seance, d)));
exception when invalid_text_representation then
  raise exception 'Un identifiant n''est pas valable. Relis la liste, puis recommence.' using errcode = '22023';
end $$;

create or replace function public.admin_ia_demandes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare a public.admin_ia_applications;
begin
  a := public.admin_ia_exiger();
  return jsonb_build_object('a_confirmer_ici', 'https://quiz.revolia.be/admin/suivi?vue=confirmer', 'demandes', coalesce((
    select jsonb_agg(jsonb_build_object('demande_id', d.id, 'resume', d.resume, 'deposee_le', public.admin_ia_date(d.cree_le), 'expire_le', public.admin_ia_date(d.expire_le)) order by d.cree_le)
    from public.admin_ia_demandes d where d.compte_id = a.compte_id and d.client_id = a.client_id and d.expire_le > now()), '[]'::jsonb));
end $$;

-- Mêmes lectures qu'à l'étape 1, avec les identifiants nécessaires aux demandes.
create or replace function public.admin_ia_organismes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_ia_exiger();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', o.id, 'nom', o.nom, 'page_client', o.suivi_client, 'emails_organisme', o.mode_email,
      'inscriptions_actives', o.inscriptions, 'participants_accessibles_ia', o.participants_ia, 'emails_participants', o.emails_participants,
      'seances_a_venir', (select count(*) from public.suivi_seances s where s.organisme_id = o.id and not s.absente_de_notion
                          and s.statut_notion is distinct from 'Annulé' and s.debut is not null and not public.suivi_seance_finie(s)),
      -- Contacts professionnels de l'organisme : le nom et l'accès, pas l'adresse.
      'responsables', coalesce((
        select jsonb_agg(jsonb_build_object('responsable_id', c.id, 'nom', c.nom, 'acces', case when c.acces_coupe then 'coupé' when c.email is null then 'impossible, adresse manquante' else 'ouvert' end) order by c.nom)
        from public.suivi_contacts c where exists (select 1 from public.suivi_seances s where c.id = any (s.contact_ids) and s.organisme_id = o.id and not s.absente_de_notion)), '[]'::jsonb)
    ) order by o.nom)
    from public.suivi_organismes o where exists (select 1 from public.suivi_seances s where s.organisme_id = o.id and not s.absente_de_notion)), '[]'::jsonb);
end $$;

create or replace function public.admin_ia_formateurs()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admin_ia_exiger();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'formateur_id', f.id, 'nom', f.nom, 'rappels', f.rappels,
      'compte', case when c.id is null then case when exists (select 1 from public.formateurs_invitations i where i.email = f.email) then 'invité, pas encore connecté' else 'aucun' end
                     when c.actif then 'actif' else 'désactivé' end,
      'seances_a_venir', (select count(*) from public.suivi_seances s where f.id = any (s.formateur_ids) and not s.absente_de_notion
                          and s.statut_notion is distinct from 'Annulé' and s.debut is not null and not public.suivi_seance_finie(s))
    ) order by f.nom)
    from public.suivi_formateurs f left join public.formateurs c on lower(btrim(c.email)) = f.email
    where not f.absent_de_notion), '[]'::jsonb);
end $$;

-- Même aperçu qu'à l'étape 1. Seul changement : avec des emails « Automatique », il devient une demande à confirmer.
create or replace function public.admin_ia_preparer(p_action text, p_seance uuid, p_donnees jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  a         public.admin_ia_applications;
  f         record;
  l         jsonb;
  p         record;
  v_i       public.suivi_inscrits;
  v_fait    jsonb;
  v_etat    text;
  v_remarque text;
  v_lignes  jsonb := '[]'::jsonb;
  v_erreurs int := 0;
  v_nouveaux int := 0;
  v_emails  int := 0;
  v_total   int;
  v_places  int;
  v_donnees jsonb;
  v_resume  text;
  v_titre   text;
  v_auto    boolean;
  v_apercu  uuid;
  r         jsonb;
begin
  a := public.admin_ia_exiger();
  if p_action is null or p_action not in ('ajouter', 'corriger', 'complete') then
    raise exception 'Action inconnue.' using errcode = '22023';
  end if;
  f := public.admin_ia_formation(p_seance);
  if not exists (select 1 from public.suivi_seances s where s.id = any (f.seances) and not public.suivi_seance_finie(s)) then
    raise exception 'Cette formation est terminée. Corrige sa liste dans REVOLia Live.' using errcode = '22023';
  end if;
  r := public.admin_ia_presenter(f.organisme, f.seances);
  v_titre := public.admin_ia_titre(f.organisme, f.seances);
  select coalesce(max(s.participants_prevus) filter (where s.participants_prevus > 0), 15) into v_places from public.suivi_seances s where s.id = any (f.seances);
  r := jsonb_build_object('formation', r);

  -- Emails automatiques : enregistrer enverrait un email tout seul. La demande attend donc un clic dans REVOLia Live.
  v_auto := p_action <> 'complete' and (f.organisme).emails_participants = 'automatique';

  if p_action = 'ajouter' then
    if jsonb_typeof(p_donnees->'personnes') is distinct from 'array' or jsonb_array_length(p_donnees->'personnes') not between 1 and 300 then
      raise exception 'Donne entre 1 et 300 personnes, avec prénom et nom.' using errcode = '22023';
    end if;
    begin
      for l in select * from jsonb_array_elements(p_donnees->'personnes') loop
        v_remarque := null;
        begin
          p := public.suivi_personne_nette(l);
          if p.email is null then v_remarque := 'sans adresse email';
          elsif exists (select 1 from public.suivi_inscrits i where i.organisme_id = (f.organisme).id and i.email = p.email
                        and public.suivi_cle_personne(i.prenom, i.nom) <> public.suivi_cle_personne(p.prenom, p.nom)) then
            v_remarque := 'adresse déjà utilisée par une autre personne'; end if;
          if exists (select 1 from public.suivi_inscrits i join public.suivi_inscriptions n on n.inscrit_id = i.id and n.seance_id = any (f.seances)
                     where i.organisme_id = (f.organisme).id and public.suivi_cle_personne(i.prenom, i.nom) = public.suivi_cle_personne(p.prenom, p.nom)
                       and i.email is not null and p.email is not null and i.email <> p.email) then
            v_remarque := 'une personne du même nom est déjà inscrite avec une autre adresse'; end if;
          v_fait := public.suivi_participants_agir((f.organisme).id, f.seances, 'admin', '', 'ajouter', jsonb_build_object('personnes', jsonb_build_array(l)))->'fait';
          v_etat := case when (v_fait->>'ajoutes')::int > 0 then 'à ajouter' when (v_fait->>'emails')::int > 0 then 'déjà inscrite, adresse complétée' else 'déjà inscrite' end;
          v_nouveaux := v_nouveaux + (v_fait->>'ajoutes')::int;
          v_emails := v_emails + (v_fait->>'emails')::int;
          v_lignes := v_lignes || jsonb_build_object('prenom', p.prenom, 'nom', p.nom, 'email', p.email, 'etat', v_etat, 'remarque', v_remarque);
        exception when sqlstate '22023' then
          v_erreurs := v_erreurs + 1;
          v_lignes := v_lignes || jsonb_build_object('prenom', left(l->>'prenom', 80), 'nom', left(l->>'nom', 80), 'etat', 'à corriger', 'remarque', sqlerrm);
        end;
      end loop;
      select count(distinct n.inscrit_id) into v_total from public.suivi_inscriptions n where n.seance_id = any (f.seances);
      raise exception 'aperçu' using errcode = 'IA001';  -- annule l'essai ; les variables, elles, restent
    exception when sqlstate 'IA001' then null;
    end;
    r := r || jsonb_build_object('personnes', v_lignes, 'a_ajouter', v_nouveaux, 'adresses_completees', v_emails, 'a_corriger', v_erreurs,
      'inscrits_apres', v_total, 'places', v_places, 'places_depassees', greatest(v_total - v_places, 0),
      'emails', case (f.organisme).emails_participants when 'automatique' then 'Un email d''inscription partira tout seul vers ces personnes, une heure après l''enregistrement.' when 'a_valider' then 'Un email d''inscription sera préparé pour ces personnes. Il attendra ta validation dans REVOLia Live.' else 'Aucun email ne partira.' end);
    if v_erreurs > 0 then
      return r || jsonb_build_object('apercu_id', null, 'suite', 'Rien ne peut être enregistré : corrige les lignes signalées, ou retire-les avec l''accord de la personne, puis refais l''aperçu.');
    end if;
    if v_nouveaux + v_emails = 0 then
      return r || jsonb_build_object('apercu_id', null, 'suite', 'Rien à enregistrer : tout le monde est déjà sur la liste.');
    end if;
    v_donnees := jsonb_build_object('personnes', (select jsonb_agg(jsonb_build_object('prenom', x->>'prenom', 'nom', x->>'nom', 'email', x->>'email')) from jsonb_array_elements(v_lignes) x));
    v_resume := concat_ws(' et ', case when v_nouveaux > 0 then 'ajouter ' || v_nouveaux || case when v_nouveaux > 1 then ' personnes' else ' personne' end end,
      case when v_emails > 0 then 'compléter ' || v_emails || case when v_emails > 1 then ' adresses' else ' adresse' end end) || ' : ' || v_titre;

  elsif p_action = 'corriger' then
    select i.* into v_i from public.suivi_inscrits i
    where i.id::text = p_donnees->>'participant_id' and i.organisme_id = (f.organisme).id
      and exists (select 1 from public.suivi_inscriptions n where n.inscrit_id = i.id and n.seance_id = any (f.seances));
    if v_i.id is null then raise exception 'Cette personne n''est pas sur la liste de cette formation. Relis la liste avec lire_participants.' using errcode = 'P0002'; end if;
    -- Un champ absent garde sa valeur : l'IA ne voit pas toujours l'adresse, elle ne doit pas pouvoir l'effacer sans le savoir.
    l := jsonb_build_object('id', v_i.id, 'prenom', coalesce(nullif(p_donnees->>'prenom', ''), v_i.prenom), 'nom', coalesce(nullif(p_donnees->>'nom', ''), v_i.nom),
                            'email', coalesce(nullif(p_donnees->>'email', ''), v_i.email));
    p := public.suivi_personne_nette(l);
    if (p.prenom, p.nom) = (v_i.prenom, v_i.nom) and p.email is not distinct from v_i.email then
      return r || jsonb_build_object('apercu_id', null, 'suite', 'Rien à corriger : la fiche contient déjà ces informations.');
    end if;
    v_donnees := jsonb_build_object('id', v_i.id, 'prenom', p.prenom, 'nom', p.nom, 'email', p.email,
      'avant', md5(concat_ws('|', v_i.prenom, v_i.nom, coalesce(v_i.email, ''))));
    r := r || jsonb_build_object(
      'avant', jsonb_build_object('prenom', v_i.prenom, 'nom', v_i.nom), 'apres', jsonb_build_object('prenom', p.prenom, 'nom', p.nom),
      'adresse', case when p.email is not distinct from v_i.email then 'inchangée' when v_i.email is null then 'ajoutée : ' || p.email else 'remplacée par ' || p.email end,
      'remarque', case when v_i.email is not null and p.email is distinct from v_i.email
        then 'Une nouvelle adresse vaut nouvelle inscription : l''ancienne adresse n''ouvre plus cette formation.' end,
      'emails', case when p.email is not distinct from v_i.email or (f.organisme).emails_participants = 'jamais' then 'Aucun email ne partira.'
        when v_auto then 'Un email d''inscription partira tout seul vers la nouvelle adresse, une heure après l''enregistrement.'
        else 'Un email d''inscription pourra être préparé pour la nouvelle adresse. Il attendra ta validation dans REVOLia Live.' end);
    v_resume := 'corriger la fiche de ' || v_i.prenom || ' ' || v_i.nom || ' : ' || v_titre;

  else
    v_donnees := jsonb_build_object('valeur', coalesce((p_donnees->>'complete')::boolean, true));
    if exists (select 1 from public.suivi_listes_completes c where c.seance_id = any (f.seances)) = (v_donnees->>'valeur')::boolean then
      return r || jsonb_build_object('apercu_id', null, 'suite', 'Rien à changer : la liste est déjà dans cet état.');
    end if;
    select count(distinct n.inscrit_id) into v_total from public.suivi_inscriptions n where n.seance_id = any (f.seances);
    r := r || jsonb_build_object('inscrits', v_total, 'places', v_places, 'effet', case when (v_donnees->>'valeur')::boolean
      then 'Le lien d''inscription se ferme, et le rappel à l''organisme ne réclame plus la liste.' else 'La liste redevient ouverte.' end);
    v_resume := case when (v_donnees->>'valeur')::boolean then 'déclarer la liste complète : ' else 'rouvrir la liste : ' end || v_titre;
  end if;

  v_resume := upper(left(v_resume, 1)) || substr(v_resume, 2);
  if v_auto then
    return r || public.admin_ia_deposer(a, p_action, (f.organisme).id, p_seance, v_donnees, v_resume,
      case when p_action = 'ajouter' then array(select concat_ws(' ', x->>'prenom', x->>'nom') || coalesce(', ' || (x->>'email'), '') || ' : ' || (x->>'etat') || coalesce(' (' || (x->>'remarque') || ')', '') from jsonb_array_elements(v_lignes) x)
           else array[concat('Avant : ', r#>>'{avant,prenom}', ' ', r#>>'{avant,nom}', '. Après : ', r#>>'{apres,prenom}', ' ', r#>>'{apres,nom}', '.'), 'Adresse ' || (r->>'adresse') || '.'] end
      || (r->>'emails'), f.etat);
  end if;
  delete from public.admin_ia_apercus x where x.expire_le < now() or (x.client_id = a.client_id and x.compte_id = a.compte_id and x.seance_id = p_seance);
  insert into public.admin_ia_apercus (client_id, compte_id, action, organisme_id, seance_id, donnees, resume, etat)
  values (a.client_id, a.compte_id, p_action, (f.organisme).id, p_seance, v_donnees, v_resume, f.etat) returning id into v_apercu;
  return r || jsonb_build_object('apercu_id', v_apercu, 'resume', v_resume,
    'suite', 'RIEN n''est encore enregistré. Montre cet aperçu à la personne et attends son accord explicite avant enregistrer_apercu. Valable 15 minutes, une seule fois.');
end $$;

-- -----------------------------------------------------------------------------
-- 3. Côté écran : confirmer ou refuser (est_admin est faux pour une application connectée)
-- -----------------------------------------------------------------------------
-- Retirer l'administration à une application efface aussi ses demandes.
create or replace function public.admin_ia_regler_application(p_client text, p_nom text, p_autorisee boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  if coalesce(p_autorisee, false) then
    insert into public.admin_ia_applications (client_id, compte_id, nom)
    values (btrim(p_client), auth.uid(), left(public.suivi_texte_net(p_nom), 40))
    on conflict (client_id, compte_id) do update set nom = excluded.nom;
  else
    delete from public.admin_ia_applications where client_id = btrim(p_client) and compte_id = auth.uid();
    delete from public.admin_ia_apercus where client_id = btrim(p_client) and compte_id = auth.uid();
    delete from public.admin_ia_demandes where client_id = btrim(p_client) and compte_id = auth.uid();
  end if;
end $$;

create or replace function public.admin_ia_etat()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.suivi_exiger_admin();
  return jsonb_build_object(
    'applications', coalesce((select jsonb_agg(a.client_id) from public.admin_ia_applications a where a.compte_id = auth.uid()), '[]'::jsonb),
    'organismes', coalesce((select jsonb_agg(o.id) from public.suivi_organismes o where o.participants_ia), '[]'::jsonb),
    'demandes', coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'action', d.action, 'application', d.application, 'resume', d.resume, 'effets', to_jsonb(d.effets),
        'cree_le', d.cree_le, 'expire_le', d.expire_le, 'organisme', d.organisme_id, 'seance', d.seance_id) order by d.cree_le)
      from public.admin_ia_demandes d where d.compte_id = auth.uid() and d.expire_le > now()), '[]'::jsonb));
end $$;

create or replace function public.admin_ia_demande(p_demande uuid)
returns public.admin_ia_demandes language plpgsql volatile set search_path = '' as $$
declare v public.admin_ia_demandes;
begin
  select * into v from public.admin_ia_demandes d where d.id = p_demande and d.compte_id = auth.uid() and d.expire_le > now() for update;
  if v.id is null then raise exception 'Cette demande n''existe plus : elle a déjà été traitée, ou elle a expiré.' using errcode = 'P0002'; end if;
  return v;
end $$;

-- Efface la demande et garde une trace, sans nom ni adresse. p_faite faux : refusée.
create or replace function public.admin_ia_clore_demande(p_demande uuid, p_faite boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare v public.admin_ia_demandes;
begin
  perform public.suivi_exiger_admin();
  v := public.admin_ia_demande(p_demande);
  delete from public.admin_ia_demandes where id = v.id;
  insert into public.admin_ia_journal (compte_id, application, action, organisme_id, seance_id, details)
  values (v.compte_id, v.application, v.action, v.organisme_id, v.seance_id, jsonb_build_object('confirmee', coalesce(p_faite, false))
    || case when v.action = 'ajouter' then jsonb_build_object('ajoutes', jsonb_array_length(v.donnees->'personnes')) else '{}'::jsonb end);
end $$;

-- Le clic. Ce qui vit dans la base est fait ici, en une fois. Ce qui s'écrit dans Notion est rendu à l'écran, qui passe par
-- les mêmes fonctions que ses propres boutons, puis appelle admin_ia_clore_demande. Interrompu, on peut recliquer.
create or replace function public.admin_ia_confirmer_demande(p_demande uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  v public.admin_ia_demandes;
  d jsonb;
  c public.suivi_contacts;
begin
  perform public.suivi_exiger_admin();
  v := public.admin_ia_demande(p_demande);
  d := v.donnees;
  if v.action in ('ajouter', 'corriger', 'retirer') then
    perform public.admin_ia_enregistrer(v.action, v.organisme_id, v.seance_id, d, v.etat, v.compte_id, v.application);
  elsif public.admin_ia_empreinte(v.action, v.seance_id, d) <> v.etat then
    raise exception 'Quelque chose a changé depuis cette demande. Refuse-la, puis refais-la dans la conversation.' using errcode = '22023';
  elsif v.action in ('acces_couper', 'acces_rendre') then
    perform public.suivi_admin_regler_contact((d->>'contact')::uuid, v.action = 'acces_rendre');
  elsif v.action = 'formateur_inviter' then
    perform public.admin_inviter_formateur((d->>'formateur')::uuid, d->>'nom', d->>'email', null);
  elsif v.action = 'formateur_attribuer' then
    return jsonb_build_object('fait', false, 'seance', v.seance_id, 'formateur', d->'formateur');
  else
    select * into c from public.suivi_contacts x where x.id = (d->>'contact')::uuid;
    return jsonb_build_object('fait', false, 'organisme', v.organisme_id, 'seances', d->'seances', 'personne', d->'personne',
      'ancien', case when c.id is null then null else jsonb_build_object('id', c.id, 'nom', c.nom, 'a_couper', not c.acces_coupe and c.email is not null) end);
  end if;
  perform public.admin_ia_clore_demande(v.id, true);
  return jsonb_build_object('fait', true) || case when v.action = 'formateur_inviter' then jsonb_build_object('invite', d->>'email') else '{}'::jsonb end;
end $$;

create or replace function public.admin_ia_purger()
returns void language sql volatile security definer set search_path = '' as $$
  delete from public.admin_ia_apercus where expire_le < now();
  delete from public.admin_ia_demandes where expire_le < now();
  delete from public.admin_ia_journal where le < now() - interval '12 months';
$$;

-- -----------------------------------------------------------------------------
-- 4. Droits
-- -----------------------------------------------------------------------------
revoke execute on function public.admin_ia_jour(timestamptz), public.admin_ia_titre(public.suivi_organismes, uuid[]), public.admin_ia_modifiable(public.suivi_seances),
  public.admin_ia_empreinte(text, uuid, jsonb), public.admin_ia_organismes_de(text), public.admin_ia_personne(jsonb), public.admin_ia_demande(uuid),
  public.admin_ia_deposer(public.admin_ia_applications, text, uuid, uuid, jsonb, text, text[], text),
  public.admin_ia_enregistrer(text, uuid, uuid, jsonb, text, uuid, text)
  from public, anon, authenticated;
revoke execute on function public.admin_ia_demander(text, jsonb), public.admin_ia_demandes(), public.admin_ia_clore_demande(uuid, boolean), public.admin_ia_confirmer_demande(uuid) from public, anon;
grant execute on function public.admin_ia_demander(text, jsonb), public.admin_ia_demandes(), public.admin_ia_clore_demande(uuid, boolean), public.admin_ia_confirmer_demande(uuid) to authenticated;
