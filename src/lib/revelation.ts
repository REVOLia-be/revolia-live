// Révélation de la bonne réponse : l'écran projeté mène, les téléphones attendent son signal.
//
// Le serveur donne les résultats à tout le monde au même moment. Sans rien faire, chaque téléphone montrerait
// la bonne réponse plusieurs secondes avant l'écran. Le téléphone patiente donc (« Regarde l'écran ») jusqu'au
// signal de la projection. Le signal ne contient que l'identifiant de la question, jamais la réponse.
// S'il n'arrive pas (réseau, pas de projection ouverte), le téléphone se débloque seul après la durée prévue.
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from './supabase'
import type { EtatSession } from './session'

/** Étapes de la révélation, en millisecondes. */
export const RASSEMBLEMENT_MS = 900
export const SILENCE_MS = 600
export const RECHERCHE_MS = 1500
export const dureeChute = (votes: number) => Math.min(1900, 350 + votes * 90)
export const dureeRevelation = (votes: number) => RASSEMBLEMENT_MS + dureeChute(votes) + 500 + SILENCE_MS + RECHERCHE_MS

const nomCanal = (sessionId: string) => `revelation-${sessionId}`

/** Projection : renvoie la fonction qui prévient les téléphones que la réponse est à l'écran. */
export function useSignalRevelation(sessionId: string, actif: boolean) {
  const canal = useRef<ReturnType<typeof supabase.channel> | null>(null)
  const pret = useRef(false)
  useEffect(() => {
    if (!actif || !sessionId) return
    const c = supabase.channel(nomCanal(sessionId))
    canal.current = c
    c.subscribe((statut) => {
      pret.current = statut === 'SUBSCRIBED'
    })
    return () => {
      pret.current = false
      canal.current = null
      void supabase.removeChannel(c)
    }
  }, [sessionId, actif])
  return useCallback((question: string) => {
    if (pret.current) void canal.current?.send({ type: 'broadcast', event: 'revelee', payload: { question } })
  }, [])
}

const seRevele = (etat: EtatSession | null) =>
  etat?.etat === 'resultats' && (etat.question?.type === 'qcm' || etat.question?.type === 'qcm_multiple') ? etat.question.id : null

/**
 * Téléphone : vrai tant que l'écran projeté n'a pas encore révélé la réponse.
 * Seulement si ce téléphone a vu la question se fermer : après un rechargement, le résultat s'affiche tout de suite.
 */
export function useAttenteRevelation(etat: EtatSession | null): boolean {
  const sessionId = etat?.session_id
  const [revelee, setRevelee] = useState<string | null>(null)
  const vueOuverte = useRef<string | null>(null)
  if (etat?.etat === 'question' && etat.question) vueOuverte.current = etat.question.id

  useEffect(() => {
    if (!sessionId) return
    const c = supabase
      .channel(nomCanal(sessionId))
      .on('broadcast', { event: 'revelee' }, ({ payload }) => {
        if (typeof payload?.question === 'string') setRevelee(payload.question)
      })
      .subscribe()
    return () => void supabase.removeChannel(c)
  }, [sessionId])

  const question = seRevele(etat)
  const votes = etat?.resultats?.nb_reponses ?? 0
  useEffect(() => {
    // Question reposée après un retour en arrière : elle devra être révélée de nouveau.
    if (etat?.etat === 'question') setRevelee(null)
  }, [etat?.etat, etat?.question?.id])
  useEffect(() => {
    if (!question) return
    const m = window.setTimeout(() => setRevelee(question), votes === 0 ? 0 : dureeRevelation(votes) + 1200)
    return () => window.clearTimeout(m)
  }, [question, votes])

  return question !== null && votes > 0 && vueOuverte.current === question && revelee !== question
}
