-- =============================================================================
-- Chartes graphiques (autres centres de formation) — voir docs/SPEC-CHARTES.md
--
--   * public.chartes / public.chartes_formateurs : l'admin crée les chartes et les
--     attribue aux formateurs ; REVOLia reste la charte intégrée (quiz.charte_id null) ;
--   * quiz.charte_id : charte choisie pour le quiz (contrôle : attribuée, ou admin) ;
--   * sessions.charte : copie FIGÉE au lancement (modifier ou supprimer la charte
--     ensuite ne change pas une session déjà lancée) ;
--   * etat_session / infos_session renvoient `charte` ; charte_par_code(p_code) sert
--     à habiller l'écran « le quiz n'a pas encore commencé » ;
--   * bucket de stockage PUBLIC « chartes » (logos et polices importés), écriture admin.
--
-- URL PUBLIQUES : contrairement aux photos (la base garde le chemin, le client
-- construit l'adresse), le contrat des chartes veut des adresses COMPLÈTES dans
-- sessions.charte. Elles sont construites par UNE seule fonction,
-- public.url_publique_stockage(bucket, chemin), à base fixe (projet Supabase de
-- production). Si le projet change : modifier cette fonction (une ligne).
-- Les FICHIERS du bucket ne sont jamais supprimés par la base : une session déjà
-- lancée y fait référence (le client ne doit pas les effacer non plus).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Adresses publiques du stockage
-- -----------------------------------------------------------------------------
create or replace function public.url_publique_stockage(p_bucket text, p_chemin text)
returns text language sql immutable set search_path = '' as $$
  select case when p_chemin is null then null
              else 'https://igwnzxyraxxyaprdkkvu.supabase.co/storage/v1/object/public/' || p_bucket || '/' || p_chemin end;
$$;
revoke execute on function public.url_publique_stockage(text, text) from public, anon;
grant execute on function public.url_publique_stockage(text, text) to authenticated;

create or replace function public.chemin_charte_valide(p text, p_extensions text)
returns boolean language sql immutable set search_path = '' as $$
  select p ~ ('^[0-9a-f-]{36}/[0-9a-f-]{36}\.(' || p_extensions || ')$');
$$;
revoke execute on function public.chemin_charte_valide(text, text) from public, anon;
grant execute on function public.chemin_charte_valide(text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.chartes (
  id                 uuid primary key default gen_random_uuid(),
  nom                text not null check (char_length(btrim(nom)) between 1 and 60),
  adresse            text not null default 'tu' check (adresse in ('tu', 'vous')),
  couleur_principale text not null check (couleur_principale ~ '^#[0-9a-fA-F]{6}$'),
  couleur_foncee     text not null check (couleur_foncee ~ '^#[0-9a-fA-F]{6}$'),
  couleur_accent     text not null check (couleur_accent ~ '^#[0-9a-fA-F]{6}$'),
  couleur_fond       text not null check (couleur_fond ~ '^#[0-9a-fA-F]{6}$'),
  logo_clair         text check (logo_clair is null or public.chemin_charte_valide(logo_clair, 'svg|png')),
  logo_fonce         text check (logo_fonce is null or public.chemin_charte_valide(logo_fonce, 'svg|png')),
  police_titres      jsonb not null check (jsonb_typeof(police_titres) = 'object'),
  police_texte       jsonb not null check (jsonb_typeof(police_texte) = 'object'),
  graisse_titres     smallint not null default 400 check (graisse_titres in (300, 400, 500, 600, 700, 800, 900)),
  cree_le            timestamptz not null default now(),
  maj_le             timestamptz not null default now(),
  check (logo_clair is not null or logo_fonce is not null)
);
create unique index chartes_nom_unique on public.chartes (lower(btrim(nom)));

create table public.chartes_formateurs (
  charte_id    uuid not null references public.chartes (id) on delete cascade,
  formateur_id uuid not null references public.formateurs (id) on delete cascade,
  primary key (charte_id, formateur_id)
);
create index on public.chartes_formateurs (formateur_id);

create or replace function public.chartes_maj_le()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.maj_le := now();
  return new;
end $$;
create trigger chartes_maj before update on public.chartes
  for each row execute function public.chartes_maj_le();

alter table public.quiz
  add column charte_id uuid references public.chartes (id) on delete set null;
create index on public.quiz (charte_id);
alter table public.sessions add column charte jsonb;

-- -----------------------------------------------------------------------------
-- Sécurité : RLS partout. L'écriture passe par les RPC admin_* (validation complète) ;
-- aucun droit d'écriture direct sur les tables.
-- -----------------------------------------------------------------------------
alter table public.chartes enable row level security;
alter table public.chartes_formateurs enable row level security;

create policy "admin lit les chartes" on public.chartes
  for select to authenticated using (public.est_admin());
create policy "formateur lit ses chartes" on public.chartes
  for select to authenticated
  using (public.est_formateur() and exists (
    select 1 from public.chartes_formateurs cf where cf.charte_id = id and cf.formateur_id = auth.uid()));
create policy "admin lit les attributions" on public.chartes_formateurs
  for select to authenticated using (public.est_admin());
create policy "formateur lit ses attributions" on public.chartes_formateurs
  for select to authenticated using (formateur_id = auth.uid() and public.est_formateur());

revoke all on public.chartes, public.chartes_formateurs from public, anon;
grant select on public.chartes, public.chartes_formateurs to authenticated;

-- -----------------------------------------------------------------------------
-- Contrôle de quiz.charte_id : charte attribuée au propriétaire du quiz, ou appelant admin
-- -----------------------------------------------------------------------------
create or replace function public.verifier_charte_quiz()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.charte_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.charte_id is not distinct from old.charte_id then return new; end if;
  if public.est_admin() then return new; end if;
  if exists (select 1 from public.chartes_formateurs
             where charte_id = new.charte_id and formateur_id = new.formateur_id) then
    return new;
  end if;
  raise exception 'Cette charte graphique ne t''est pas attribuée.' using errcode = '42501';
end $$;
create trigger quiz_verifier_charte before insert or update of charte_id on public.quiz
  for each row execute function public.verifier_charte_quiz();

-- -----------------------------------------------------------------------------
-- Formats JSON (internes)
-- -----------------------------------------------------------------------------
-- Police avec l'adresse publique de chaque fichier (le chemin est conservé).
create or replace function public.police_avec_urls(p jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p->>'source' = 'fichiers' then
    jsonb_set(p, '{fichiers}', coalesce((
      select jsonb_agg(f || jsonb_build_object('url', public.url_publique_stockage('chartes', f->>'chemin')) order by o)
      from jsonb_array_elements(p->'fichiers') with ordinality as t(f, o)), '[]'::jsonb))
    else p end;
$$;
revoke execute on function public.police_avec_urls(jsonb) from public, anon, authenticated;

-- Copie « format session » (celle qui est figée dans sessions.charte)
create or replace function public.charte_format_session(p_charte uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'nom',            c.nom,
    'adresse',        c.adresse,
    'couleurs',       jsonb_build_object('principale', c.couleur_principale, 'foncee', c.couleur_foncee,
                                         'accent', c.couleur_accent, 'fond', c.couleur_fond),
    'logo_clair',     public.url_publique_stockage('chartes', c.logo_clair),
    'logo_fonce',     public.url_publique_stockage('chartes', c.logo_fonce),
    'police_titres',  public.police_avec_urls(c.police_titres),
    'police_texte',   public.police_avec_urls(c.police_texte),
    'graisse_titres', c.graisse_titres)
  from public.chartes c where c.id = p_charte;
$$;
revoke execute on function public.charte_format_session(uuid) from public, anon, authenticated;

-- Validation d'une police ; renvoie la police normalisée
create or replace function public.valider_police(p jsonb, p_charte uuid, p_role text)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_famille text;
  v_fichiers jsonb := '[]'::jsonb;
  f jsonb;
  v_graisse int;
  v_style text;
  v_droit boolean;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'La police des % est obligatoire.', p_role using errcode = '22023';
  end if;
  v_famille := btrim(coalesce(p->>'famille', ''));
  if p->>'source' = 'liste' then
    if v_famille not in ('Poppins', 'Rubik', 'Montserrat', 'Lato', 'Open Sans', 'Nunito', 'Source Sans 3', 'Merriweather') then
      raise exception 'La police des % doit être choisie dans la liste proposée.', p_role using errcode = '22023';
    end if;
    return jsonb_build_object('source', 'liste', 'famille', v_famille);
  elsif p->>'source' = 'fichiers' then
    if char_length(v_famille) not between 1 and 60 then
      raise exception 'Le nom de la police des % doit faire de 1 à 60 caractères.', p_role using errcode = '22023';
    end if;
    if jsonb_typeof(p->'fichiers') <> 'array' or jsonb_array_length(p->'fichiers') not between 1 and 8 then
      raise exception 'La police importée pour les % demande de 1 à 8 fichiers.', p_role using errcode = '22023';
    end if;
    -- Droit d'usage web : au niveau de la police, ou confirmé sur chaque fichier
    v_droit := coalesce(p->'droit_web' = 'true'::jsonb, false)
               or (select bool_and(coalesce(x->'droit_web' = 'true'::jsonb, false)) from jsonb_array_elements(p->'fichiers') x);
    if not coalesce(v_droit, false) then
      raise exception 'Confirme que tu as le droit d''utiliser la police des % sur le web avant de l''importer.', p_role
        using errcode = '22023';
    end if;
    for f in select * from jsonb_array_elements(p->'fichiers') loop
      if jsonb_typeof(f) <> 'object' or not public.chemin_charte_valide(f->>'chemin', 'woff2|ttf|otf')
         or (f->>'chemin') not like p_charte::text || '/%' then
        raise exception 'Un fichier de la police des % n''est pas valide. Importe-le à nouveau.', p_role using errcode = '22023';
      end if;
      if coalesce(f->>'graisse', '') !~ '^[1-9]00$' then
        raise exception 'La graisse d''un fichier de la police des % doit être 100, 200, … ou 900.', p_role using errcode = '22023';
      end if;
      v_graisse := (f->>'graisse')::int;
      v_style := coalesce(f->>'style', 'normal');
      if v_style not in ('normal', 'italic') then
        raise exception 'Le style d''un fichier de la police des % doit être « normal » ou « italic ».', p_role using errcode = '22023';
      end if;
      v_fichiers := v_fichiers || jsonb_build_array(
        jsonb_build_object('chemin', f->>'chemin', 'graisse', v_graisse, 'style', v_style));
    end loop;
    return jsonb_build_object('source', 'fichiers', 'famille', v_famille, 'droit_web', true, 'fichiers', v_fichiers);
  end if;
  raise exception 'La police des % doit venir de la liste ou de fichiers importés.', p_role using errcode = '22023';
end $$;
revoke execute on function public.valider_police(jsonb, uuid, text) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- RPC admin
-- -----------------------------------------------------------------------------
create or replace function public.admin_lister_chartes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',             c.id,
      'nom',            c.nom,
      'adresse',        c.adresse,
      'couleurs',       jsonb_build_object('principale', c.couleur_principale, 'foncee', c.couleur_foncee,
                                           'accent', c.couleur_accent, 'fond', c.couleur_fond),
      'logo_clair',     c.logo_clair,
      'logo_fonce',     c.logo_fonce,
      'logo_clair_url', public.url_publique_stockage('chartes', c.logo_clair),
      'logo_fonce_url', public.url_publique_stockage('chartes', c.logo_fonce),
      'police_titres',  public.police_avec_urls(c.police_titres),
      'police_texte',   public.police_avec_urls(c.police_texte),
      'graisse_titres', c.graisse_titres,
      'formateurs',     coalesce((select jsonb_agg(cf.formateur_id order by cf.formateur_id)
                                  from public.chartes_formateurs cf where cf.charte_id = c.id), '[]'::jsonb),
      'nb_quiz',        (select count(*) from public.quiz z where z.charte_id = c.id),
      'cree_le',        c.cree_le,
      'maj_le',         c.maj_le) order by lower(c.nom))
    from public.chartes c), '[]'::jsonb);
end $$;

-- p_id null = création. À la création, p_donnees peut porter "id" (uuid choisi par le client
-- pour ranger les fichiers importés dans <id>/…) ; sinon l'identifiant est généré.
-- À la modification, les clés absentes de p_donnees gardent leur valeur actuelle.
-- Clés : nom, adresse, couleur_principale, couleur_foncee, couleur_accent, couleur_fond,
--        logo_clair, logo_fonce, police_titres, police_texte, graisse_titres.
create or replace function public.admin_enregistrer_charte(p_id uuid, p_donnees jsonb)
returns uuid language plpgsql volatile security definer set search_path = '' as $$
declare
  v jsonb;
  v_id uuid;
  v_nom text;
  v_adresse text;
  v_cle text;
  v_hex text[] := array[]::text[];
  v_logo_clair text;
  v_logo_fonce text;
  v_graisse int;
  v_pt jsonb;
  v_px jsonb;
begin
  if not public.est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  if p_donnees is null or jsonb_typeof(p_donnees) <> 'object' then
    raise exception 'Les informations de la charte sont absentes.' using errcode = '22023';
  end if;

  if p_id is null then
    v := jsonb_build_object('adresse', 'tu', 'graisse_titres', 400) || p_donnees;
    begin
      v_id := coalesce(nullif(p_donnees->>'id', '')::uuid, gen_random_uuid());
    exception when invalid_text_representation then
      raise exception 'L''identifiant de la charte n''est pas valide.' using errcode = '22023';
    end;
    if exists (select 1 from public.chartes where id = v_id) then
      raise exception 'Cette charte existe déjà.' using errcode = '23505';
    end if;
  else
    select to_jsonb(c) - 'id' - 'cree_le' - 'maj_le' into v from public.chartes c where c.id = p_id;
    if v is null then
      raise exception 'Cette charte est introuvable.' using errcode = 'P0002';
    end if;
    v := v || (p_donnees - 'id');
    v_id := p_id;
  end if;

  v_nom := btrim(coalesce(v->>'nom', ''));
  if char_length(v_nom) not between 1 and 60 then
    raise exception 'Le nom de la charte doit faire de 1 à 60 caractères.' using errcode = '22023';
  end if;
  if exists (select 1 from public.chartes where lower(btrim(nom)) = lower(v_nom) and id <> v_id) then
    raise exception 'Une charte porte déjà ce nom. Choisis-en un autre.' using errcode = '23505';
  end if;

  v_adresse := coalesce(v->>'adresse', '');
  if v_adresse not in ('tu', 'vous') then
    raise exception 'L''adresse aux participants doit être « tu » ou « vous ».' using errcode = '22023';
  end if;

  foreach v_cle in array array['couleur_principale', 'couleur_foncee', 'couleur_accent', 'couleur_fond'] loop
    if coalesce(v->>v_cle, '') !~ '^#[0-9a-fA-F]{6}$' then
      raise exception 'La couleur « % » doit être un code de 6 chiffres ou lettres précédé de #, par exemple #00824d.',
        replace(replace(v_cle, 'couleur_', ''), 'foncee', 'foncée') using errcode = '22023';
    end if;
    v_hex := v_hex || lower(v->>v_cle);
  end loop;

  v_logo_clair := nullif(v->>'logo_clair', '');
  v_logo_fonce := nullif(v->>'logo_fonce', '');
  if v_logo_clair is null and v_logo_fonce is null then
    raise exception 'Ajoute au moins un logo (pour fond clair ou pour fond foncé).' using errcode = '22023';
  end if;
  if v_logo_clair is not null and (not public.chemin_charte_valide(v_logo_clair, 'svg|png')
                                   or v_logo_clair not like v_id::text || '/%') then
    raise exception 'Le logo pour fond clair n''est pas valide. Importe-le à nouveau (SVG ou PNG).' using errcode = '22023';
  end if;
  if v_logo_fonce is not null and (not public.chemin_charte_valide(v_logo_fonce, 'svg|png')
                                   or v_logo_fonce not like v_id::text || '/%') then
    raise exception 'Le logo pour fond foncé n''est pas valide. Importe-le à nouveau (SVG ou PNG).' using errcode = '22023';
  end if;

  if coalesce(v->>'graisse_titres', '') !~ '^[1-9]00$' or (v->>'graisse_titres')::int not in (300, 400, 500, 600, 700, 800, 900) then
    raise exception 'La graisse des titres doit être 300, 400, 500, 600, 700, 800 ou 900.' using errcode = '22023';
  end if;
  v_graisse := (v->>'graisse_titres')::int;

  v_pt := public.valider_police(v->'police_titres', v_id, 'titres');
  v_px := public.valider_police(v->'police_texte', v_id, 'textes');

  if p_id is null then
    insert into public.chartes (id, nom, adresse, couleur_principale, couleur_foncee, couleur_accent, couleur_fond,
                                logo_clair, logo_fonce, police_titres, police_texte, graisse_titres)
    values (v_id, v_nom, v_adresse, v_hex[1], v_hex[2], v_hex[3], v_hex[4],
            v_logo_clair, v_logo_fonce, v_pt, v_px, v_graisse);
  else
    update public.chartes set nom = v_nom, adresse = v_adresse,
      couleur_principale = v_hex[1], couleur_foncee = v_hex[2], couleur_accent = v_hex[3], couleur_fond = v_hex[4],
      logo_clair = v_logo_clair, logo_fonce = v_logo_fonce, police_titres = v_pt, police_texte = v_px,
      graisse_titres = v_graisse
    where id = v_id;
  end if;
  return v_id;
end $$;

-- Les quiz qui l'utilisaient repassent en REVOLia (FK on delete set null) ; les sessions
-- déjà lancées gardent leur copie ; les fichiers du stockage ne sont pas touchés.
create or replace function public.admin_supprimer_charte(p_id uuid)
returns void language plpgsql volatile security definer set search_path = '' as $$
begin
  if not public.est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  delete from public.chartes where id = p_id;
  if not found then
    raise exception 'Cette charte est introuvable.' using errcode = 'P0002';
  end if;
end $$;

-- Remplace la liste des formateurs qui peuvent utiliser la charte.
create or replace function public.admin_attribuer_charte(p_charte uuid, p_formateurs uuid[])
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  v_liste uuid[] := coalesce(p_formateurs, '{}');
begin
  if not public.est_admin() then
    raise exception 'Réservé aux administrateurs.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.chartes where id = p_charte) then
    raise exception 'Cette charte est introuvable.' using errcode = 'P0002';
  end if;
  if exists (select 1 from unnest(v_liste) u where not exists (select 1 from public.formateurs f where f.id = u)) then
    raise exception 'Un des formateurs choisis est introuvable.' using errcode = 'P0002';
  end if;
  delete from public.chartes_formateurs where charte_id = p_charte and formateur_id <> all (v_liste);
  insert into public.chartes_formateurs (charte_id, formateur_id)
  select p_charte, u from (select distinct unnest(v_liste) as u) x
  on conflict do nothing;
end $$;

-- Chartes utilisables par le formateur connecté (admin : toutes), pour l'éditeur et le connecteur.
create or replace function public.mes_chartes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.est_formateur() then
    raise exception 'Réservé aux formateurs.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id',             c.id,
      'nom',            c.nom,
      'adresse',        c.adresse,
      'couleurs',       jsonb_build_object('principale', c.couleur_principale, 'foncee', c.couleur_foncee,
                                           'accent', c.couleur_accent, 'fond', c.couleur_fond),
      'logo_clair_url', public.url_publique_stockage('chartes', c.logo_clair),
      'logo_fonce_url', public.url_publique_stockage('chartes', c.logo_fonce),
      'police_titres',  public.police_avec_urls(c.police_titres),
      'police_texte',   public.police_avec_urls(c.police_texte),
      'graisse_titres', c.graisse_titres) order by lower(c.nom))
    from public.chartes c
    where public.est_admin()
       or exists (select 1 from public.chartes_formateurs cf where cf.charte_id = c.id and cf.formateur_id = auth.uid())), '[]'::jsonb);
end $$;

-- Charte à appliquer pour un code de quiz (écran « pas encore commencé », avant toute session).
-- Session non terminée portant ce code : sa copie figée ; sinon, charte actuelle du quiz.
-- null = REVOLia. Code inconnu : erreur.
create or replace function public.charte_par_code(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
  s public.sessions;
  qz public.quiz;
begin
  select * into s from public.sessions where code = v_code and etat <> 'terminee';
  if found then
    return s.charte;
  end if;
  select * into qz from public.quiz where code = v_code;
  if not found then
    raise exception 'Aucun quiz avec ce code. Vérifie les lettres affichées à l''écran.' using errcode = 'P0002';
  end if;
  return case when qz.charte_id is null then null else public.charte_format_session(qz.charte_id) end;
end $$;

revoke execute on function
  public.admin_lister_chartes(), public.admin_enregistrer_charte(uuid, jsonb), public.admin_supprimer_charte(uuid),
  public.admin_attribuer_charte(uuid, uuid[]), public.mes_chartes(), public.charte_par_code(text)
  from public, anon;
grant execute on function
  public.admin_lister_chartes(), public.admin_enregistrer_charte(uuid, jsonb), public.admin_supprimer_charte(uuid),
  public.admin_attribuer_charte(uuid, uuid[]), public.mes_chartes(), public.charte_par_code(text)
  to authenticated;
grant execute on function public.charte_par_code(text) to anon;

-- -----------------------------------------------------------------------------
-- Stockage : bucket public « chartes » (ignoré par la base de test locale)
-- -----------------------------------------------------------------------------
do $do$
begin
  if not exists (select 1 from pg_namespace where nspname = 'storage') then
    raise notice 'Pas de schéma storage : partie stockage ignorée (base de test).';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('chartes', 'chartes', true, 2097152,
          array['image/svg+xml', 'image/png', 'font/woff2', 'font/ttf', 'font/otf',
                'application/font-woff2', 'application/x-font-ttf', 'application/x-font-otf', 'application/octet-stream'])
  on conflict (id) do update set public = true, file_size_limit = 2097152,
    allowed_mime_types = array['image/svg+xml', 'image/png', 'font/woff2', 'font/ttf', 'font/otf',
                'application/font-woff2', 'application/x-font-ttf', 'application/x-font-otf', 'application/octet-stream'];

  execute $p$create policy "admin lit les fichiers de chartes" on storage.objects
    for select to authenticated
    using (bucket_id = 'chartes' and public.est_admin())$p$;
  execute $p$create policy "admin dépose les fichiers de chartes" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'chartes' and public.est_admin())$p$;
  execute $p$create policy "admin modifie les fichiers de chartes" on storage.objects
    for update to authenticated
    using (bucket_id = 'chartes' and public.est_admin())$p$;
  execute $p$create policy "admin supprime les fichiers de chartes" on storage.objects
    for delete to authenticated
    using (bucket_id = 'chartes' and public.est_admin())$p$;
end
$do$;

-- -----------------------------------------------------------------------------
-- lancer_session : dernière définition 20261130000022 + copie figée de la charte du quiz
-- -----------------------------------------------------------------------------
create or replace function public.lancer_session(
  p_quiz uuid, p_mode_tables boolean default false, p_noms_tables text[] default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  qz  public.quiz;
  s   public.sessions;
  vide text;
  ancienne uuid;
begin
  select * into qz from public.quiz where id = p_quiz and formateur_id = auth.uid() and public.est_formateur();
  if not found then
    raise exception 'Ce quiz est introuvable.' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.questions where quiz_id = qz.id) then
    raise exception 'Ajoute au moins une question avant de lancer le quiz.' using errcode = '22023';
  end if;
  select q.enonce into vide from public.questions q
  where q.quiz_id = qz.id and q.type = 'atelier'
    and not exists (select 1 from public.etapes_atelier e where e.question_id = q.id)
  order by q.ordre limit 1;
  if found then
    raise exception 'L''atelier « % » n''a aucune étape. Ajoute-en au moins une avant de lancer le quiz.', vide
      using errcode = '22023';
  end if;
  if p_mode_tables and coalesce(array_length(p_noms_tables, 1), 0) < 2 then
    raise exception 'Le mode « par table » demande au moins deux tables.' using errcode = '22023';
  end if;

  -- Une seule session non terminée par code : on archive celles de ce quiz
  for ancienne in select id from public.sessions where quiz_id = qz.id and etat <> 'terminee' loop
    perform public.cloturer_session(ancienne);
  end loop;

  -- Une session en cours d'un AUTRE quiz (ancien code) occuperait encore ce code
  if exists (select 1 from public.sessions where code = qz.code and etat <> 'terminee') then
    raise exception 'Une session en cours utilise encore le code de ce quiz. Change le code du quiz, ou attends la fin de cette session.'
      using errcode = '23505';
  end if;

  insert into public.sessions (formateur_id, quiz_id, titre, code, mode_tables, celebrations, mode_competition, charte)
  values (auth.uid(), qz.id, qz.titre, qz.code, p_mode_tables, qz.celebrations, qz.mode_competition,
          case when qz.charte_id is null then null else public.charte_format_session(qz.charte_id) end)
  returning * into s;

  insert into public.questions_session
    (session_id, ordre, type, enonce, choix, bonne_reponse, bonnes_reponses, annoncer_nombre,
     libelle_min, libelle_max, duree_secondes, explication, image_question, images_choix, max_reponses)
  select s.id, row_number() over (order by ordre), type, enonce, choix, bonne_reponse, bonnes_reponses,
         annoncer_nombre, libelle_min, libelle_max, duree_secondes, explication, image_question, images_choix,
         max_reponses
  from public.questions where quiz_id = qz.id;

  -- Étapes des ateliers : on retrouve la question de session par sa position dans le déroulé
  insert into public.etapes_session
    (session_id, question_id, ordre, titre, consigne, fichiers, liens, prompts, rendu_attendu)
  select s.id, qs.id, e.ordre, e.titre, e.consigne, e.fichiers, e.liens, e.prompts, e.rendu_attendu
  from public.etapes_atelier e
  join (select id, row_number() over (order by ordre) rang
        from public.questions where quiz_id = qz.id) qq on qq.id = e.question_id
  join public.questions_session qs on qs.session_id = s.id and qs.ordre = qq.rang;

  if p_mode_tables then
    insert into public.tables_salle (session_id, nom, ordre)
    select s.id, trim(nom), ord from unnest(p_noms_tables) with ordinality as t(nom, ord);
  end if;

  return jsonb_build_object('session_id', s.id, 'code', s.code);
end $$;

-- -----------------------------------------------------------------------------
-- etat_session : dernière définition 20261130000022 + `charte` pour tous
-- -----------------------------------------------------------------------------
create or replace function public.etat_session(p_session uuid, p_vue text default 'auto')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s          public.sessions;
  q          public.questions_session;
  formateur  boolean;
  moi        public.participants;
  resultat   jsonb;
  ma_prog    public.progression_atelier;
begin
  select * into s from public.sessions where id = p_session;
  if not found then
    raise exception 'Ce quiz n''existe plus.' using errcode = 'P0002';
  end if;
  formateur := public.anime_session(s.id) and coalesce(p_vue, 'auto') <> 'participant';
  if not formateur then
    select * into moi from public.participants where session_id = s.id and utilisateur_id = auth.uid();
    if not found then
      raise exception 'Tu ne participes pas à ce quiz. Rejoins-le avec son code.' using errcode = '42501';
    end if;
  end if;

  resultat := jsonb_build_object(
    'maintenant',      now(),               -- pour caler l'horloge du téléphone
    'session_id',      s.id,
    'titre',           s.titre,
    'code',            s.code,
    'etat',            s.etat,
    'mode_tables',     s.mode_tables,
    'nb_questions',    (select count(*) from public.questions_session where session_id = s.id),
    'nb_participants', (select count(*) from public.participants where session_id = s.id),
    'jauge',           public.jauge_session(s.id),
    'charte',          s.charte             -- copie figée au lancement ; null = REVOLia
  );

  if not formateur then
    resultat := resultat || jsonb_build_object(
      'moi', jsonb_build_object('participant_id', moi.id, 'pseudo', moi.pseudo, 'table_id', moi.table_id));
  end if;

  -- Formateur : y a-t-il une question précédente (déjà fermée) à revoir ?
  if formateur then
    resultat := resultat || jsonb_build_object('a_question_precedente',
      s.etat in ('question', 'resultats') and exists (
        select 1 from public.questions_session pq
        where pq.session_id = s.id and pq.fermee_le is not null
          and pq.ordre < (select c.ordre from public.questions_session c where c.id = s.question_courante_id)));
  end if;

  -- Mode compétition : top 5 visible par tous ; rang et score personnels pour le participant.
  -- Seules les questions fermées comptent (les points d'une question ouverte trahiraient la bonne réponse).
  if s.mode_competition then
    resultat := resultat || jsonb_build_object('competition', jsonb_build_object(
      'affichage',  s.affichage,
      'top',        coalesce((select jsonb_agg(jsonb_build_object('rang', c.rang, 'pseudo', c.pseudo, 'score', c.score)
                                               order by c.rang, lower(c.pseudo))
                              from (select * from public.classement_session(s.id)
                                    order by rang, lower(pseudo) limit 5) c), '[]'::jsonb),
      'nb_classes', (select count(*) from public.classement_session(s.id))));
    if not formateur then
      resultat := resultat || jsonb_build_object('mon_classement', (
        select jsonb_build_object(
          'score',      c.score,
          'rang',       c.rang,
          'nb_classes', (select count(*) from public.classement_session(s.id)),
          'points_derniere_question',
            case when exists (select 1 from public.questions_session lq
                              where lq.id = s.question_courante_id and lq.fermee_le is not null)
                 then (select coalesce(sum(r.points), 0)::int from public.reponses r
                       where r.question_id = s.question_courante_id and r.participant_id = moi.id) end)
        from public.classement_session(s.id) c where c.participant_id = moi.id));
    end if;
  end if;

  if s.question_courante_id is not null then
    select * into q from public.questions_session where id = s.question_courante_id;
    resultat := resultat || jsonb_build_object(
      'question', jsonb_build_object(
        'id',             q.id,
        'ordre',          q.ordre,
        'type',           q.type,
        'enonce',         q.enonce,
        'image',          q.image_question,      -- chemin dans le stockage « quiz-images »
        'images_choix',   to_jsonb(q.images_choix),
        'choix',          to_jsonb(q.choix),     -- jamais bonne_reponse ni bonnes_reponses ici
        -- Nombre de bonnes réponses, seulement si le formateur choisit de l'annoncer
        'nb_bonnes',      case when q.type = 'qcm_multiple' and q.annoncer_nombre
                               then cardinality(q.bonnes_reponses) end,
        'libelle_min',    q.libelle_min,
        'libelle_max',    q.libelle_max,
        'duree_secondes', q.duree_secondes,
        'ouverte_le',     q.ouverte_le,
        'fin_reponses_le', s.fin_reponses_le,
        'max_reponses',   q.max_reponses,
        -- Nombre de PERSONNES ayant répondu ; le total des réponses est à part
        'nb_reponses',    (select count(distinct participant_id) from public.reponses where question_id = q.id),
        'nb_reponses_total', (select count(*) from public.reponses where question_id = q.id)
      ));
    if not formateur then
      resultat := resultat || jsonb_build_object(
        'a_repondu', case when q.type = 'ouverte'
                          then (select count(*) from public.reponses
                                where question_id = q.id and participant_id = moi.id) >= q.max_reponses
                          else exists (select 1 from public.reponses
                                       where question_id = q.id and participant_id = moi.id) end);
      if q.type = 'ouverte' then
        resultat := resultat || jsonb_build_object(
          'mes_reponses', coalesce((select jsonb_agg(r.valeur #>> '{}' order by r.rang)
                                    from public.reponses r
                                    where r.question_id = q.id and r.participant_id = moi.id), '[]'::jsonb));
      end if;
    end if;
    -- Atelier à son rythme : étapes, chiffres collectifs, rendu projeté (JAMAIS de pseudo)
    if q.type = 'atelier' then
      resultat := resultat || jsonb_build_object(
        'question', (resultat->'question') || jsonb_build_object(
          'etapes',      public.atelier_etapes_json(q.id),
          'explication', q.explication),     -- consigne générale (facultative, pas secrète)
        'atelier',  public.atelier_chiffres(s.id, q.id),
        'rendu_projete', (select jsonb_build_object('texte', r.texte, 'etape_titre', e.titre)
                          from public.rendus_atelier r
                          join public.etapes_session e on e.id = r.etape_id
                          where r.id = s.rendu_projete_id and e.question_id = q.id));
      if not formateur then
        select * into ma_prog from public.progression_atelier
         where question_id = q.id and participant_id = moi.id;
        resultat := resultat || jsonb_build_object(
          'ma_progression', jsonb_build_object(
            'etape',    coalesce(ma_prog.etape, 1),
            'termine',  coalesce(ma_prog.termine, false),
            'bloque',   ma_prog.bloque_depuis is not null,
            'en_route', coalesce(ma_prog.en_route, false)),
          'mes_rendus', coalesce((select jsonb_object_agg(r.etape_id, r.texte)
                                  from public.rendus_atelier r
                                  join public.etapes_session e on e.id = r.etape_id
                                  where r.participant_id = moi.id and e.question_id = q.id), '{}'::jsonb));
      end if;
    end if;
    if s.etat = 'resultats' then
      resultat := resultat || jsonb_build_object(
        'resultats', public.resultats_question(q.id, p_vue),
        -- Moment prévu par le formateur après cette question ; sinon, célébration
        -- automatique si au moins 80 % de la salle a trouvé à un QCM.
        'celebration', coalesce(
          (select c->>'message' from jsonb_array_elements(s.celebrations) c
           where (c->>'apres_question')::int = q.ordre limit 1),
          case when q.type in ('qcm', 'qcm_multiple')
                and (select count(*) filter (where r.est_correcte) * 100 >= 80 * count(*) and count(*) > 0
                     from public.reponses r where r.question_id = q.id)
               then (array['Bravo à toute la salle !',
                           'Belle réussite collective !',
                           'La salle a vu juste !',
                           'Quelle équipe : bravo à tous !'])[1 + (q.ordre - 1) % 4]
          end));
    end if;
  end if;

  if s.etat in ('bilan', 'terminee') then
    resultat := resultat || jsonb_build_object('bilan', public.bilan_session(s.id));
    -- Score PERSONNEL : uniquement pour le participant lui-même (jamais le formateur,
    -- jamais celui d'un autre : il est calculé ici à partir de `moi`, sans fonction dédiée).
    -- Plusieurs réponses à une même question ouverte ne comptent qu'une fois.
    if not formateur then
      resultat := resultat || jsonb_build_object('mon_score', jsonb_build_object(
        'questions_posees', (select count(*) from public.questions_session
                             where session_id = s.id and ouverte_le is not null),
        'reponses_donnees', (select count(distinct question_id) from public.reponses where participant_id = moi.id),
        'qcm_poses',        (select count(*) from public.questions_session
                             where session_id = s.id and type in ('qcm', 'qcm_multiple') and fermee_le is not null),
        'qcm_justes',       (select count(*) from public.reponses r
                             join public.questions_session qq on qq.id = r.question_id
                             where r.participant_id = moi.id and qq.type in ('qcm', 'qcm_multiple')
                               and r.est_correcte),
        'qcm_presque',      (select count(*) from public.reponses r
                             join public.questions_session qq on qq.id = r.question_id
                             where r.participant_id = moi.id and qq.type = 'qcm_multiple'
                               and not coalesce(r.est_correcte, false)
                               and public.indices_tries(r.valeur) <@ public.indices_tries(qq.bonnes_reponses)),
        'contribution',     (select count(distinct question_id) + count(distinct question_id) filter (where est_correcte)
                             from public.reponses where participant_id = moi.id)));
    end if;
  end if;

  -- Rapport par email : seulement pour le participant, en fin de quiz (jamais pour le formateur).
  if s.etat in ('bilan', 'terminee') and not formateur then
    resultat := resultat || jsonb_build_object('rapport', (
      select jsonb_build_object(
        'propose',              (g.regles->>'propose')::boolean,
        'newsletter_proposee',  (g.regles->>'newsletter_proposee')::boolean,
        'url_confidentialite',  g.regles->'url_confidentialite',
        'deja_demande',         d.id is not null,
        'email_masque',         case when d.id is null then null
                                     else left(d.email, 1) || '***' || substr(d.email, position('@' in d.email)) end)
      from (select public.rapport_regles(s.id) as regles) g
      left join public.demandes_rapport d on d.participant_id = moi.id));
  end if;

  return resultat;
end $$;

-- -----------------------------------------------------------------------------
-- infos_session : dernière définition 20261124000020 + `charte` (habille la page Rejoindre)
-- -----------------------------------------------------------------------------
create or replace function public.infos_session(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.sessions;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  select * into s from public.sessions where code = v_code and etat <> 'terminee';
  if not found then
    if exists (select 1 from public.quiz where code = v_code) then
      raise exception 'Le quiz n''a pas encore commencé. Attends le signal de ton formateur, puis réessaie.'
        using errcode = 'P0001';
    end if;
    raise exception 'Aucun quiz en cours avec ce code. Vérifie les lettres affichées à l''écran.'
      using errcode = 'P0002';
  end if;
  return jsonb_build_object(
    'session_id',  s.id,
    'titre',       s.titre,
    'mode_tables', s.mode_tables,
    'charte',      s.charte,
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nom', t.nom) order by t.ordre)
                        from public.tables_salle t where t.session_id = s.id), '[]'::jsonb)
  );
end $$;
