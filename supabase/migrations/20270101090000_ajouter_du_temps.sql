-- =============================================================================
-- « + 30 secondes » pendant une question (demande de JF, 26/12/2026)
-- =============================================================================
-- Deux commandes de plus dans `piloter_session`, le reste est inchangé :
--   - ajouter_30_secondes : repousse la fin des réponses. Si le temps vient de finir et que la question
--     n'est pas encore fermée, elle repart pour 30 secondes entières.
--   - fermer_temps_ecoule : la fermeture automatique envoyée par la régie et la projection à la fin du temps.
--     Elle est refusée si du temps vient d'être ajouté depuis un autre écran.
-- Les écrans ouverts avant la mise à jour continuent d'utiliser fermer_question.
-- Aucune table ni donnée n'est modifiée.

create or replace function public.piloter_session(p_session uuid, p_commande text, p_etape text default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  s public.sessions := public.verifier_animateur(p_session);   -- refuse si l'appelant n'anime pas la session
begin
  -- Verrou : une deuxième commande attend la fin de la première, puis voit l'étape à jour.
  select * into s from public.sessions where id = s.id for update;

  if p_etape is not null and p_etape <> public.etape_session(s) then
    raise exception 'La session a déjà avancé depuis un autre écran : rien n''a été changé.'
      using errcode = '55000', hint = 'etape_depassee';
  end if;

  case p_commande
    when 'ajouter_30_secondes' then
      -- Ni pour un atelier ni pendant la discussion entre deux votes : il n'y a pas de compte à rebours
      if s.etat <> 'question' or s.fin_reponses_le is null then
        raise exception 'Il n''y a pas de compte à rebours en ce moment.' using errcode = '55000';
      end if;
      update public.sessions set fin_reponses_le = greatest(fin_reponses_le, now()) + interval '30 seconds' where id = s.id;
      return public.etat_session(s.id);
    when 'fermer_temps_ecoule' then
      -- Un écran croit le temps fini, mais du temps vient d'être ajouté : on ne ferme pas.
      -- (2 secondes de marge pour un écran dont l'horloge est un peu en avance.)
      if s.fin_reponses_le > now() + interval '2 seconds' then
        raise exception 'Du temps a été ajouté : la question reste ouverte.'
          using errcode = '55000', hint = 'etape_depassee';
      end if;
      return public.fermer_question(s.id);
    when 'ouvrir_question'             then return public.ouvrir_question(s.id);
    when 'fermer_question'             then return public.fermer_question(s.id);
    when 'relancer_vote'               then return public.relancer_vote(s.id);
    when 'passer_au_bilan'             then return public.passer_au_bilan(s.id);
    when 'terminer_session'            then return public.terminer_session(s.id);
    when 'revenir_question_precedente' then return public.revenir_question_precedente(s.id);
    when 'afficher_classement'         then return public.afficher_classement(s.id, true);
    when 'masquer_classement'          then return public.afficher_classement(s.id, false);
    else
      raise exception 'Commande inconnue.' using errcode = '22023';
  end case;
end $$;
