import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { appelerRpc } from '../api'
import type { Envoi } from '../canalProjection'
import { estErreurReseau } from '../erreurs'
import { etapeDe } from '../pilotage'
import type { EtatSession } from '../session'
import { secoursSession, type CopieDiaporama } from '../secours'
import { supabase } from '../supabase'
import { precedent, suivant, type Contexte, type DiapoSession, type Mouvement, type Position } from './deroule'

// Les slides d'une session en direct, pour la régie et la projection.
//
// La position change ICI d'abord (l'écran répond tout de suite, même sans connexion), puis part au serveur en arrière-plan.
// Entre deux fenêtres du même ordinateur, elle passe par le petit canal local ; entre deux ordinateurs, par le temps réel.
// Chaque changement porte un numéro qui augmente : un message plus ancien que ce qui est à l'écran est ignoré.

/** Position et étape de la session où elle vaut : si la session avance, la slide disparaît d'elle-même. */
export interface PositionPartagee {
  etape: string
  position: Position | null
  numero: number
}

interface LigneSupport {
  fichier: string
  diapos: DiapoSession[]
  cle: string | null
  pas: number
  avant: number | null
  etape: string | null
  numero: number
  sessions?: { sur_diapos: boolean } | null
}

const PERSONNE: ReadonlySet<number> = new Set()

export interface Diaporama {
  /** Vrai si la session a un support (tout le reste ne sert que dans ce cas). */
  actif: boolean
  fichier: string | null
  diapos: DiapoSession[]
  position: Position | null
  diapo: DiapoSession | null
  suivant: Mouvement | null
  precedent: Mouvement | null
  posees: ReadonlySet<number>
  /** Numéros des questions qui sont des ateliers : on ne les annonce pas avec les mêmes mots. */
  ateliers: ReadonlySet<number>
  montrer: (p: Position | null) => void
  recevoir: (p: PositionPartagee) => void
  /** Ce qu'il faut garder pour reprendre après un rechargement sans connexion (secours.ts). */
  copie: CopieDiaporama | null
}

export function useDiaporama(sessionId: string, etat: EtatSession | null, canal: Envoi, secours = false): Diaporama {
  const [support, setSupport] = useState<{ fichier: string; diapos: DiapoSession[] } | null>(null)
  const [partagee, setPartagee] = useState<PositionPartagee | null>(null)
  const [fermees, setFermees] = useState<ReadonlySet<number>>(PERSONNE)
  const [ateliers, setAteliers] = useState<ReadonlySet<number>>(PERSONNE)
  const numero = useRef(0)
  const etape = etat ? etapeDe(etat) : ''
  const etapeRef = useRef(etape)
  etapeRef.current = etape

  const recevoir = useCallback((p: PositionPartagee) => {
    if (p.numero <= numero.current) return
    numero.current = p.numero
    setPartagee(p)
  }, [])

  // La session a avancé : une slide montrée avant n'a plus cours. (Une position reçue en avance, elle, est gardée.)
  const etapePrecedente = useRef(etape)
  useEffect(() => {
    if (etapePrecedente.current === etape) return
    const ancienne = etapePrecedente.current
    etapePrecedente.current = etape
    if (ancienne) setPartagee((p) => (p && p.etape === etape ? p : null))
  }, [etape])

  // --- Lecture : à l'ouverture, au retour du réseau ou au premier plan, et toutes les 10 secondes par sécurité ---
  const aSupport = useRef<boolean | null>(null)
  useEffect(() => {
    if (!sessionId) return
    let actif = true
    const appliquer = (l: LigneSupport, montree: boolean) => {
      const position: Position | null = !montree || !l.cle ? null : l.cle === 'prets' ? { genre: 'prets', avant: l.avant ?? 1 } : { genre: 'diapo', cle: l.cle, pas: l.pas }
      recevoir({ etape: l.etape ?? etapeRef.current, position, numero: l.numero })
    }
    const lire = async () => {
      if (aSupport.current === false) return
      const { data, error } = await supabase
        .from('supports_session')
        .select('fichier, diapos, cle, pas, avant, etape, numero, sessions(sur_diapos)')
        .eq('session_id', sessionId)
        .maybeSingle()
      if (!actif || error) return
      const l = data as unknown as LigneSupport | null
      aSupport.current = l !== null // la copie est figée au lancement : une session sans support n'en aura jamais
      if (!l) return
      setSupport((s) => s ?? { fichier: l.fichier, diapos: l.diapos })
      appliquer(l, l.sessions?.sur_diapos ?? false)
    }
    void lire()
    const surRetour = () => document.visibilityState === 'visible' && void lire()
    window.addEventListener('online', surRetour)
    document.addEventListener('visibilitychange', surRetour)
    const filet = window.setInterval(() => void lire(), 10_000)
    const direct = supabase
      .channel(`diapos-${sessionId}-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'supports_session', filter: `session_id=eq.${sessionId}` }, (m) => {
        const l = m.new as LigneSupport
        if (l?.numero !== undefined) appliquer(l, l.cle !== null)
        else void lire()
      })
      .subscribe((s) => s === 'SUBSCRIBED' && void lire())
    return () => {
      actif = false
      window.removeEventListener('online', surRetour)
      document.removeEventListener('visibilitychange', surRetour)
      window.clearInterval(filet)
      void supabase.removeChannel(direct)
    }
  }, [sessionId, recevoir])

  // Questions déjà posées : revenir dessus montre leurs résultats au lieu de les rouvrir.
  const actif = support !== null
  useEffect(() => {
    if (!actif || !etape) return
    let vivant = true
    void supabase
      .from('questions_session')
      .select('ordre, type, fermee_le')
      .eq('session_id', sessionId)
      .then(({ data }) => {
        if (!vivant || !data) return
        const lignes = data as { ordre: number; type: string; fermee_le: string | null }[]
        setFermees(new Set(lignes.filter((l) => l.fermee_le).map((l) => l.ordre)))
        setAteliers(new Set(lignes.filter((l) => l.type === 'atelier').map((l) => l.ordre)))
      })
    return () => {
      vivant = false
    }
  }, [sessionId, etape, actif])

  // --- Envoi au serveur : un à la fois, seule la dernière position compte ---
  const aEnvoyer = useRef<PositionPartagee | null>(null)
  const enRoute = useRef(false)
  const [enAttente, setEnAttente] = useState(false)
  const vider = useCallback(async () => {
    if (enRoute.current) return
    enRoute.current = true
    while (aEnvoyer.current) {
      const p = aEnvoyer.current
      aEnvoyer.current = null
      try {
        await appelerRpc('montrer_diapo', {
          p_session: sessionId,
          p_etape: p.etape,
          p_cle: p.position ? (p.position.genre === 'prets' ? 'prets' : p.position.cle) : null,
          p_pas: p.position?.genre === 'diapo' ? p.position.pas : 0,
          p_avant: p.position?.genre === 'prets' ? p.position.avant : null,
          p_numero: p.numero,
        })
      } catch (e) {
        // Sans connexion, la salle voit déjà la slide : on réessaie. Session déjà plus loin : rien à faire.
        if (estErreurReseau(e)) {
          aEnvoyer.current ??= p
          await new Promise((ok) => window.setTimeout(ok, 2000))
          if (aEnvoyer.current && aEnvoyer.current.etape !== etapeRef.current) aEnvoyer.current = null
        }
      }
    }
    enRoute.current = false
    setEnAttente(false)
  }, [sessionId])

  // Page rechargée sans connexion : on reprend la copie. Une position que le serveur n'avait pas reçue lui est renvoyée.
  useEffect(() => {
    if (!secours || !sessionId) return
    let actif = true
    void secoursSession(sessionId).then((c) => {
      const d = c?.diaporama
      if (!actif || !d || aSupport.current !== null) return
      setSupport((s) => s ?? { fichier: d.fichier, diapos: d.diapos })
      setFermees(new Set(d.fermees))
      setAteliers(new Set(d.ateliers))
      if (!d.partagee || d.partagee.numero <= numero.current) return
      recevoir(d.partagee)
      if (!d.aEnvoyer) return
      aEnvoyer.current = d.partagee
      setEnAttente(true)
      void vider()
    })
    return () => {
      actif = false
    }
  }, [secours, sessionId, recevoir, vider])

  const montrer = useCallback(
    (position: Position | null) => {
      const p = { etape: etapeRef.current, position, numero: numero.current + 1 }
      recevoir(p)
      canal.envoyer({ type: 'diapo', ...p })
      aEnvoyer.current = p
      setEnAttente(true)
      void vider()
    },
    [recevoir, canal, vider],
  )

  const copie = useMemo(
    () => support && { ...support, partagee, aEnvoyer: enAttente, fermees: [...fermees], ateliers: [...ateliers] },
    [support, partagee, enAttente, fermees, ateliers],
  )

  const diapos = support?.diapos
  const surScene = etat?.etat === 'attente' || etat?.etat === 'resultats'
  const position = surScene && partagee && partagee.etape === etape ? partagee.position : null
  const courante = etat?.etat === 'resultats' ? etat.question?.ordre ?? 0 : 0
  const nbQuestions = etat?.nb_questions ?? 0
  const etatScene = etat?.etat === 'resultats' ? 'resultats' : 'attente'
  return useMemo(() => {
    const posees = new Set(fermees)
    if (courante) posees.add(courante)
    const c: Contexte | null = diapos && surScene ? { etat: etatScene, courante, nbQuestions, posees, diapos } : null
    return {
      actif: Boolean(diapos),
      fichier: support?.fichier ?? null,
      diapos: diapos ?? [],
      position,
      diapo: position?.genre === 'diapo' ? diapos?.find((d) => d.cle === position.cle) ?? null : null,
      suivant: c && suivant(c, position),
      precedent: c && precedent(c, position),
      posees,
      ateliers,
      montrer,
      recevoir,
      copie,
    }
  }, [diapos, support, surScene, etatScene, courante, nbQuestions, fermees, ateliers, position, montrer, recevoir, copie])
}
