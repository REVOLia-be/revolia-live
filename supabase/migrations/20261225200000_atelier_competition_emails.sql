-- =============================================================================
-- REVOLia Live — Fin d'atelier, compétition en petit groupe, email écarté
-- =============================================================================
-- Suggestions 25, 27 et 31 de l'audit « nouvel utilisateur », validées par JF le 24/12/2026.
--   25. Fin de quiz, téléphone : un atelier compte en étapes, plus jamais comme une question sans réponse.
--   27. Mode compétition : trois premières places sous dix participants (cinq à partir de dix), jamais un score de 0.
--       La règle est ici, car les téléphones reçoivent aussi les premières places.
--   31. Suivi client : un email écarté par erreur peut être remis à valider ; la console sait ouvrir la séance d'un email.
-- Aucune donnée existante n'est modifiée.
-- =============================================================================

-- 27. Premières places (mode compétition).
create or replace function public.classement_premiers(p_session uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('rang', c.rang, 'pseudo', c.pseudo, 'score', c.score)
                            order by c.rang, lower(c.pseudo)), '[]'::jsonb)
  from (select * from public.classement_session(p_session)
        where score > 0
        order by rang, lower(pseudo)
        limit (select case when count(*) < 10 then 3 else 5 end from public.participants where session_id = p_session)) c
$$;
revoke execute on function public.classement_premiers(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.bilan_session(p_session uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'jauge',           public.jauge_session(p_session),
    'nb_participants', (select count(*) from public.participants where session_id = p_session),
    'nb_reponses',     (select count(*) from public.reponses where session_id = p_session),
    'taux_reussite_qcm', (select round(100.0 * count(*) filter (where r.est_correcte) / nullif(count(*), 0))
                          from public.reponses r
                          join public.questions_session q on q.id = r.question_id
                          where r.session_id = p_session and q.type in ('qcm', 'qcm_multiple')),
    'nuage', coalesce((select jsonb_agg(jsonb_build_object('mot', mot, 'nombre', n) order by n desc, mot)
                       from (select r.valeur #>> '{}' mot, count(*)::int n
                             from public.reponses r
                             join public.questions_session q on q.id = r.question_id
                             where r.session_id = p_session and q.type = 'nuage' and not r.masquee
                             group by 1 order by 2 desc, 1 limit 60) m), '[]'::jsonb),
    'mentions', coalesce((select jsonb_agg(jsonb_build_object(
                            'type', m.type,
                            'pseudo', p.pseudo,
                            'texte', case when m.type = 'coup_de_coeur' then r.valeur #>> '{}' end)
                          order by m.type, p.pseudo)
                          from public.mentions m
                          join public.participants p on p.id = m.participant_id
                          left join public.reponses r on r.id = m.reponse_id
                          where m.session_id = p_session), '[]'::jsonb)
  )
  -- Mode compétition : les premières places (jamais la liste complète)
  || case when (select mode_competition from public.sessions where id = p_session)
          then jsonb_build_object('podium', public.classement_premiers(p_session))
          else '{}'::jsonb end;
$function$;

-- 25 et 27.
CREATE OR REPLACE FUNCTION public.etat_session(p_session uuid, p_vue text DEFAULT 'auto'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    'charte',          s.charte,            -- copie figée au lancement ; null = REVOLia
    'organisateur',    s.organisateur       -- logo de l'organisateur figé au lancement ; null = aucun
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

  -- Mode compétition : premières places visibles par tous (voir classement_premiers) ; rang et score personnels pour le participant.
  -- Seules les questions fermées comptent (les points d'une question ouverte trahiraient la bonne réponse).
  if s.mode_competition then
    resultat := resultat || jsonb_build_object('competition', jsonb_build_object(
      'affichage',  s.affichage,
      'top',        public.classement_premiers(s.id),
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
    -- Un atelier n'est pas une question : il compte en étapes (etapes_posees, etapes_faites).
    if not formateur then
      resultat := resultat || jsonb_build_object('mon_score', jsonb_build_object(
        'questions_posees', (select count(*) from public.questions_session
                             where session_id = s.id and ouverte_le is not null and type <> 'atelier'),
        'reponses_donnees', (select count(distinct question_id) from public.reponses where participant_id = moi.id),
        'etapes_posees',    (select count(*) from public.etapes_session e
                             join public.questions_session qq on qq.id = e.question_id
                             where qq.session_id = s.id and qq.ouverte_le is not null),
        'etapes_faites',    (select coalesce(sum(case when pa.termine then n.nb else least(pa.etape - 1, n.nb) end), 0)::int
                             from public.progression_atelier pa
                             join public.questions_session qq on qq.id = pa.question_id and qq.ouverte_le is not null
                             cross join lateral (select count(*)::int nb from public.etapes_session where question_id = qq.id) n
                             where pa.participant_id = moi.id),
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
end $function$;

-- 31. Un email écarté peut revenir « à valider » tant qu'une de ses séances est à venir.
-- Une confirmation ou un rappel d'une séance annulée n'a plus de sens : il reste écarté.
create or replace function public.suivi_email_reprenable(e public.suivi_emails)
returns boolean language sql stable set search_path = '' as $$
  select e.statut = 'ecarte' and exists (
    select 1 from public.suivi_seances s
    where s.id = any (e.seance_ids) and s.debut > now() and not s.absente_de_notion
      and (e.type like '%annulation' or coalesce(public.suivi_statut_client(s), '') <> 'annulee'))
$$;
revoke execute on function public.suivi_email_reprenable(public.suivi_emails) from public, anon, authenticated;

create or replace function public.suivi_admin_reprendre_email(p_email uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare e public.suivi_emails;
begin
  perform public.suivi_exiger_admin();
  select * into e from public.suivi_emails where id = p_email for update;
  if e.id is null then raise exception 'Email introuvable.' using errcode = 'P0002'; end if;
  if e.statut <> 'ecarte' then
    raise exception 'Cet email a déjà été traité. Recharge la page.' using errcode = '22023';
  end if;
  if not public.suivi_email_reprenable(e) then
    raise exception 'La séance est passée ou annulée : cet email ne sert plus.' using errcode = '22023';
  end if;
  -- Emails aux participants : les personnes écartées avec l'email redeviennent à prévenir.
  delete from public.suivi_envois_participants where email_id = e.id and statut = 'ecarte';
  -- Toujours « à valider », jamais programmé : rien ne part sans une nouvelle décision.
  update public.suivi_emails set statut = 'a_valider', force = false, raison = null, erreur = null, decide_le = null
  where id = e.id;
end $$;
revoke execute on function public.suivi_admin_reprendre_email(uuid) from public, anon;
grant execute on function public.suivi_admin_reprendre_email(uuid) to authenticated;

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
          'seances', (select jsonb_agg(jsonb_build_object('id', s.id, 'titre', s.titre, 'debut', s.debut) order by s.debut)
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
          'reprenable', public.suivi_email_reprenable(e),
          'injoignables', (select count(*) from public.suivi_envois_participants v where v.email_id = e.id and v.statut = 'non_distribue'),
          'seances', (select jsonb_agg(jsonb_build_object('id', s.id, 'titre', s.titre, 'debut', s.debut) order by s.debut)
                      from public.suivi_seances s where s.id = any (e.seance_ids))) x
        from public.suivi_emails e
        left join public.suivi_organismes o on o.id = e.organisme_id
        left join public.suivi_contacts c on c.id = e.contact_id
        left join public.suivi_formateurs f on f.id = e.formateur_id
        where e.statut in ('envoye', 'erreur', 'ecarte')
        order by coalesce(e.envoye_le, e.decide_le, e.cree_le) desc
        limit 50) t(x)), '[]'::jsonb));
end $function$;
