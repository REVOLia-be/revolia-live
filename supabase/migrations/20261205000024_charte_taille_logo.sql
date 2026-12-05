-- Chartes : taille du logo (75 à 250 %, 100 par défaut). Voir docs/SPEC-CHARTES.md.
-- Repart des définitions de 20261205000023 en ajoutant uniquement `taille_logo`.
alter table public.chartes
  add column taille_logo smallint not null default 100 check (taille_logo between 75 and 250);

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
    'graisse_titres', c.graisse_titres,
    'taille_logo',    c.taille_logo)
  from public.chartes c where c.id = p_charte;
$$;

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
      'taille_logo',    c.taille_logo,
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
--        logo_clair, logo_fonce, police_titres, police_texte, graisse_titres, taille_logo (entier 75-250, % de la taille du logo).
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
  v_taille int;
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
    v := jsonb_build_object('adresse', 'tu', 'graisse_titres', 400, 'taille_logo', 100) || p_donnees;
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

  if jsonb_typeof(v->'taille_logo') is distinct from 'number'
     or (v->>'taille_logo') !~ '^[0-9]+$'
     or (v->>'taille_logo')::int not between 75 and 250 then
    raise exception 'La taille du logo doit être un nombre entier entre 75 et 250 (en %%).' using errcode = '22023';
  end if;
  v_taille := (v->>'taille_logo')::int;

  v_pt := public.valider_police(v->'police_titres', v_id, 'titres');
  v_px := public.valider_police(v->'police_texte', v_id, 'textes');

  if p_id is null then
    insert into public.chartes (id, nom, adresse, couleur_principale, couleur_foncee, couleur_accent, couleur_fond,
                                logo_clair, logo_fonce, police_titres, police_texte, graisse_titres, taille_logo)
    values (v_id, v_nom, v_adresse, v_hex[1], v_hex[2], v_hex[3], v_hex[4],
            v_logo_clair, v_logo_fonce, v_pt, v_px, v_graisse, v_taille);
  else
    update public.chartes set nom = v_nom, adresse = v_adresse,
      couleur_principale = v_hex[1], couleur_foncee = v_hex[2], couleur_accent = v_hex[3], couleur_fond = v_hex[4],
      logo_clair = v_logo_clair, logo_fonce = v_logo_fonce, police_titres = v_pt, police_texte = v_px,
      graisse_titres = v_graisse, taille_logo = v_taille
    where id = v_id;
  end if;
  return v_id;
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
      'graisse_titres', c.graisse_titres,
      'taille_logo',    c.taille_logo) order by lower(c.nom))
    from public.chartes c
    where public.est_admin()
       or exists (select 1 from public.chartes_formateurs cf where cf.charte_id = c.id and cf.formateur_id = auth.uid())), '[]'::jsonb);
end $$;
