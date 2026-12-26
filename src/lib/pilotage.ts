import { appelerRpc } from './api'
import { codeErreur } from './erreurs'
import type { EtatSession } from './session'

// Commandes de la régie. Elles passent toutes par la fonction serveur `piloter_session`
// (supabase/migrations/20261212000028_regie_pilotage.sql), qui appelle les fonctions métier habituelles
// (ouvrir_question, fermer_question…) APRÈS avoir vérifié que la session est encore à l'étape vue à l'écran.
// Un double clic, une télécommande trop rapide ou une deuxième régie en retard ne font donc jamais sauter une question.

export type CommandePilotage =
  | 'ouvrir_question'
  | 'fermer_question'
  /** Fin du compte à rebours : refusée (« étape dépassée ») si du temps vient d'être ajouté. */
  | 'fermer_temps_ecoule'
  | 'ajouter_30_secondes'
  | 'relancer_vote'
  | 'passer_au_bilan'
  | 'terminer_session'
  | 'revenir_question_precedente'
  | 'afficher_classement'
  | 'masquer_classement'

/** Étape telle que l'écran la voit : « etat:id_question », plus la phase d'un QCM à deux votes (même calcul que public.etape_session). */
export function etapeDe(etat: Pick<EtatSession, 'etat' | 'question'>): string {
  const phase = etat.etat === 'question' ? etat.question?.phase : null
  return `${etat.etat}:${etat.question?.id ?? ''}${phase ? `:${phase}` : ''}`
}

export function piloter(sessionId: string, commande: CommandePilotage, etape: string) {
  return appelerRpc<EtatSession>('piloter_session', { p_session: sessionId, p_commande: commande, p_etape: etape })
}

/** Déroulé avec des slides : jamais posée, la question s'ouvre ; déjà posée, ses résultats reviennent (rien n'est effacé). */
export function allerQuestion(sessionId: string, numero: number, etape: string) {
  return appelerRpc<EtatSession>('aller_question', { p_session: sessionId, p_etape: etape, p_ordre: numero })
}

/** Vrai si le serveur a refusé la commande parce que la session avait déjà avancé (rien n'a été changé). */
export function estCommandeDepassee(erreur: unknown): boolean {
  const indice = erreur && typeof erreur === 'object' && 'hint' in erreur ? (erreur as { hint: unknown }).hint : null
  return codeErreur(erreur) === '55000' && indice === 'etape_depassee'
}
