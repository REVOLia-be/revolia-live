-- Lot « ne rien perdre, ne rien annoncer de faux » (24/12/2026).
-- 1. infos_session : quand une séance avec ce code s'est terminée il y a moins de 12 heures, l'erreur P0001 porte
--    l'indice « termine ». Le téléphone dit alors « Il est peut-être terminé » au lieu de « pas encore commencé ».
-- 2. atelier_rendre : le texte en cours de frappe est accepté pendant les 30 secondes qui suivent la fermeture de l'atelier.

-- Dernière définition : 20261206000025
create or replace function public.infos_session(p_code text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  s public.sessions;
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '\s', '', 'g'));
begin
  select * into s from public.sessions where code = v_code and etat <> 'terminee';
  if not found then
    if exists (select 1 from public.quiz where code = v_code) then
      if exists (select 1 from public.sessions where code = v_code and etat = 'terminee' and terminee_le > now() - interval '12 hours') then
        raise exception 'Aucun quiz en cours avec ce code. Il est peut-être terminé : demande à ton formateur.'
          using errcode = 'P0001', hint = 'termine';
      end if;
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
    'organisateur', s.organisateur,
    'tables', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nom', t.nom) order by t.ordre)
                        from public.tables_salle t where t.session_id = s.id), '[]'::jsonb)
  );
end $$;

-- Dernière définition : 20261123000018
create or replace function public.atelier_rendre(p_etape uuid, p_texte text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  e      public.etapes_session;
  moi    public.participants;
  texte  text := btrim(coalesce(p_texte, ''));
begin
  select * into e from public.etapes_session where id = p_etape;
  if not found then
    raise exception 'Cette étape n''existe plus.' using errcode = 'P0002';
  end if;
  -- Atelier tout juste fermé : on garde ce que la personne était en train d'écrire.
  select p.* into moi
    from public.questions_session q
    join public.participants p on p.session_id = q.session_id and p.utilisateur_id = auth.uid()
   where q.id = e.question_id and q.type = 'atelier' and q.fermee_le > now() - interval '30 seconds';
  if not found then
    moi := public.atelier_verifier_participant(e.question_id);
  end if;
  if not e.rendu_attendu then
    raise exception 'Cette étape ne demande pas de rendu.' using errcode = '55000';
  end if;
  if char_length(texte) < 1 or char_length(texte) > 5000 then
    raise exception 'Ton rendu doit faire entre 1 et 5000 caractères.' using errcode = '22023';
  end if;
  insert into public.rendus_atelier (session_id, etape_id, participant_id, texte)
  values (moi.session_id, e.id, moi.id, texte)
  on conflict (etape_id, participant_id)
  do update set texte = excluded.texte, maj_le = now();
  return jsonb_build_object('enregistre', true);
end $$;
