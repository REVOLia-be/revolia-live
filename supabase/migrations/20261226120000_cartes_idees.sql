-- =============================================================================
-- Carte des idées : les réponses d'une question ouverte, rangées par sens (25/12/2026)
-- =============================================================================
-- Claude propose un rangement (fonction Edge `ranger-idees`), le formateur le relit dans la régie, puis le projette.
--   - Rien n'est projeté tant que le formateur ne l'a pas demandé.
--   - Aucun pseudo ne sort : seulement l'énoncé et les textes non masqués.
--   - Les fonctions existantes (etat_session, resultats_question…) ne changent pas : sans carte, tout est comme avant.

create table public.cartes_idees (
  question_id  uuid primary key references public.questions_session (id) on delete cascade,
  session_id   uuid not null references public.sessions (id) on delete cascade, -- effacée avec la session
  groupes      jsonb not null default '[]'::jsonb,   -- [{ "titre": "…", "reponses": [identifiants] }]
  projetee     boolean not null default false,
  essais       int not null default 0,               -- demandes faites à Claude pour cette question
  cree_le      timestamptz not null default now()    -- premier rangement : une question reposée ensuite repart de zéro
);
create index on public.cartes_idees (session_id);
alter table public.cartes_idees enable row level security; -- aucune règle : lecture et écriture par les fonctions ci-dessous
revoke all on public.cartes_idees from public, anon, authenticated;

-- Question ouverte et fermée d'une session que l'appelant anime ; sinon, refus.
create or replace function public.question_a_ranger(p_question uuid)
returns public.questions_session language plpgsql stable security definer set search_path = '' as $$
declare
  q public.questions_session;
begin
  select * into q from public.questions_session where id = p_question;
  if not found then
    raise exception 'Cette question n''existe plus.' using errcode = 'P0002';
  end if;
  perform public.verifier_animateur(q.session_id);
  if q.type <> 'ouverte' then
    raise exception 'Seules les réponses à une question ouverte peuvent être rangées.' using errcode = '22023';
  end if;
  if q.fermee_le is null then
    raise exception 'Attends la fin de la question pour ranger les réponses.' using errcode = '55000';
  end if;
  return q;
end $$;

-- Ce qui part chez Claude. Compte la demande AVANT l'appel : le coût reste borné, même en cas de clics répétés.
create or replace function public.idees_a_ranger(p_question uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  q        public.questions_session := public.question_a_ranger(p_question);
  v_textes jsonb;
  v_nombre int;
  v_taille int;
  v_essais int;
begin
  select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'texte', r.valeur #>> '{}') order by r.cree_le, r.rang), '[]'::jsonb),
         count(*), coalesce(sum(char_length(r.valeur #>> '{}')), 0)
    into v_textes, v_nombre, v_taille
    from public.reponses r where r.question_id = q.id and not r.masquee;
  if v_nombre < 4 then
    raise exception 'Il faut au moins 4 réponses pour faire une carte des idées.' using errcode = '55000';
  end if;
  if v_nombre > 400 or v_taille > 60000 then
    raise exception 'Il y a trop de réponses pour les ranger d''un coup. Elles restent affichées comme d''habitude.' using errcode = '55000';
  end if;

  insert into public.cartes_idees as c (question_id, session_id, essais) values (q.id, q.session_id, 1)
  on conflict (question_id) do update set
    essais   = case when c.cree_le < q.fermee_le then 1 else c.essais + 1 end,
    groupes  = case when c.cree_le < q.fermee_le then '[]'::jsonb else c.groupes end,
    projetee = c.projetee and c.cree_le >= q.fermee_le,
    cree_le  = case when c.cree_le < q.fermee_le then now() else c.cree_le end
  returning essais into v_essais;
  if v_essais > 6 then
    raise exception 'Ces réponses ont déjà été rangées plusieurs fois. Tu peux encore modifier la carte à la main.' using errcode = '53400';
  end if;
  return jsonb_build_object('enonce', q.enonce, 'reponses', v_textes);
end $$;

-- Enregistre un rangement : la proposition de Claude, ou les retouches du formateur.
create or replace function public.enregistrer_carte_idees(p_question uuid, p_groupes jsonb)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  q         public.questions_session := public.question_a_ranger(p_question);
  v_groupes jsonb;
begin
  if jsonb_typeof(p_groupes) is distinct from 'array' or jsonb_array_length(p_groupes) not between 1 and 8 then
    raise exception 'La carte contient entre 1 et 8 idées.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_groupes) g
              where jsonb_typeof(g) <> 'object' or jsonb_typeof(g -> 'titre') is distinct from 'string'
                 or jsonb_typeof(g -> 'reponses') is distinct from 'array') then
    raise exception 'Cette carte est incomplète. Recharge la page et réessaie.' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_groupes) g where char_length(btrim(g ->> 'titre')) not between 1 and 60) then
    raise exception 'Le titre d''une idée fait entre 1 et 60 caractères.' using errcode = '22023';
  end if;
  -- Chaque réponse n'est gardée qu'une fois, et seulement si elle appartient à cette question.
  select jsonb_agg(jsonb_build_object('titre', btrim(g.v ->> 'titre'), 'reponses', coalesce(x.ids, '[]'::jsonb)) order by g.n)
    into v_groupes
    from jsonb_array_elements(p_groupes) with ordinality g(v, n)
    left join lateral (
      select jsonb_agg(e.id order by e.m) as ids
        from (select distinct on (t.id) t.id, h.n, t.m
                from jsonb_array_elements(p_groupes) with ordinality h(v, n),
                     jsonb_array_elements_text(h.v -> 'reponses') with ordinality t(id, m)
               order by t.id, h.n, t.m) e
        join public.reponses r on r.id::text = e.id and r.question_id = q.id
       where e.n = g.n) x on true;

  update public.cartes_idees set groupes = v_groupes where question_id = q.id and cree_le >= q.fermee_le;
  if not found then
    raise exception 'Range d''abord les réponses avant de modifier la carte.' using errcode = '55000';
  end if;
  -- Réveille les écrans abonnés à la session (temps réel), sans rien changer à son déroulé.
  update public.sessions set question_courante_id = question_courante_id where id = q.session_id;
end $$;

-- Montre la carte à la salle, ou revient aux réponses.
create or replace function public.projeter_carte_idees(p_question uuid, p_projetee boolean)
returns void language plpgsql volatile security definer set search_path = '' as $$
declare
  q public.questions_session := public.question_a_ranger(p_question);
begin
  update public.cartes_idees set projetee = p_projetee
   where question_id = q.id and cree_le >= q.fermee_le and jsonb_array_length(groupes) > 0;
  if not found then
    raise exception 'La carte des idées n''est pas encore prête.' using errcode = '55000';
  end if;
  update public.sessions set question_courante_id = question_courante_id where id = q.session_id; -- réveil, comme ci-dessus
end $$;

-- La carte, pour la régie et la projection. Null tant qu'il n'y en a pas (ou si la question a été reposée depuis).
create or replace function public.carte_idees(p_question uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  q public.questions_session := public.question_a_ranger(p_question);
begin
  return (select jsonb_build_object('groupes', c.groupes, 'projetee', c.projetee, 'version', extract(epoch from c.cree_le)::bigint)
            from public.cartes_idees c
           where c.question_id = q.id and c.cree_le >= q.fermee_le and jsonb_array_length(c.groupes) > 0);
end $$;

revoke execute on function public.question_a_ranger(uuid), public.idees_a_ranger(uuid), public.enregistrer_carte_idees(uuid, jsonb),
  public.projeter_carte_idees(uuid, boolean), public.carte_idees(uuid) from public, anon, authenticated;
grant execute on function public.idees_a_ranger(uuid), public.enregistrer_carte_idees(uuid, jsonb),
  public.projeter_carte_idees(uuid, boolean), public.carte_idees(uuid) to authenticated;
