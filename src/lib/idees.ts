import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { appelerRpc } from './api'
import { demanderAClaude } from './demanderAClaude'
import { messageErreur } from './erreurs'
import type { EtatSession } from './session'

// Carte des idées : les réponses d'une question ouverte, rangées par sens. Partagé par la régie et la projection.
// Claude propose (fonction serveur `ranger-idees`), le formateur relit, puis projette. Voir docs/SPEC-SCENE-VIVANTE.md.

export const MIN_REPONSES = 4
export const MAX_IDEES = 8
export const TITRE_MAX = 60
const AUTRES = 'Autres idées'

export interface GroupeIdees {
  titre: string
  /** Identifiants des réponses, les plus parlantes d'abord. */
  reponses: string[]
}
interface CarteServeur {
  groupes: GroupeIdees[]
  projetee: boolean
  /** Change quand la question est reposée. */
  version: number
}
export interface Idee {
  titre: string
  reponses: { id: string; texte: string; coup_de_coeur: boolean }[]
}

/** Idées à montrer : sans les réponses masquées depuis, sans groupe vide, et sans oublier personne. */
function ideesVisibles(groupes: GroupeIdees[], reponses: Idee['reponses']): Idee[] {
  const reste = new Map(reponses.map((r) => [r.id, r]))
  const idees = groupes.map((g) => ({
    titre: g.titre,
    reponses: g.reponses.flatMap((id) => {
      const r = reste.get(id)
      reste.delete(id)
      return r ? [r] : []
    }),
  }))
  if (reste.size > 0) {
    const autres = idees.find((i) => i.titre === AUTRES)
    if (autres) autres.reponses.push(...reste.values())
    else idees.push({ titre: AUTRES, reponses: [...reste.values()] })
  }
  return idees.filter((i) => i.reponses.length > 0)
}

export function useCarteIdees(etat: EtatSession | null) {
  const question = etat?.etat === 'resultats' && etat.question?.type === 'ouverte' ? etat.question.id : null
  const reponses = question ? etat?.resultats?.reponses : undefined
  const [lue, setLue] = useState<{ question: string; carte: CarteServeur | null } | null>(null)
  const [enCours, setEnCours] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const tour = useRef(0) // une lecture partie avant une modification ne l'écrase pas
  const courante = useRef(question)
  courante.current = question

  const lire = useCallback(async (q: string) => {
    const n = ++tour.current
    let carte: CarteServeur | null = null
    try {
      carte = await appelerRpc<CarteServeur | null>('carte_idees', { p_question: q })
    } catch {
      // Réseau coupé : la carte déjà affichée reste ; sinon, l'écran montre les réponses comme d'habitude.
      if (n === tour.current) setLue((a) => (a?.question === q ? a : { question: q, carte: null }))
      return
    }
    if (n === tour.current && courante.current === q) setLue({ question: q, carte })
  }, [])

  // Même règle que pour la session : à chaque nouvel état reçu du serveur, on relit la carte.
  useEffect(() => {
    if (question) void lire(question)
    else {
      tour.current++
      setLue(null)
      setErreur(null)
    }
  }, [etat, question, lire])

  const agir = useCallback(
    async (faire: (q: string) => Promise<unknown>, optimiste?: (c: CarteServeur) => CarteServeur) => {
      const q = courante.current
      if (!q) return
      setErreur(null)
      tour.current++
      if (optimiste) setLue((a) => (a?.question === q && a.carte ? { question: q, carte: optimiste(a.carte) } : a))
      try {
        await faire(q)
      } catch (e) {
        if (courante.current === q) setErreur(e instanceof Error ? e.message : messageErreur(e))
      }
      if (courante.current === q) await lire(q)
    },
    [lire],
  )
  const rpc = useCallback(async (nom: string, parametres: Record<string, unknown>) => {
    try {
      await appelerRpc(nom, parametres)
    } catch (e) {
      throw new Error(messageErreur(e))
    }
  }, [])

  const occupe = useRef(false)
  const ranger = useCallback(async () => {
    if (occupe.current) return // double clic : une seule demande
    occupe.current = true
    setEnCours(true)
    await agir((q) => demanderAClaude('ranger-idees', { question: q }))
    occupe.current = false
    setEnCours(false)
  }, [agir])
  const enregistrer = useCallback(
    (groupes: GroupeIdees[]) => agir((q) => rpc('enregistrer_carte_idees', { p_question: q, p_groupes: groupes }), (c) => ({ ...c, groupes })),
    [agir, rpc],
  )
  const projeter = useCallback(
    (projetee: boolean) => agir((q) => rpc('projeter_carte_idees', { p_question: q, p_projetee: projetee }), (c) => ({ ...c, projetee })),
    [agir, rpc],
  )

  const carte = question && lue?.question === question ? lue.carte : undefined
  const idees = useMemo(() => (carte ? ideesVisibles(carte.groupes, reponses ?? []) : []), [carte, reponses])
  return {
    /** Les résultats d'une question ouverte sont à l'écran : la carte est proposée, ou on dit pourquoi elle ne l'est pas. */
    proposee: Boolean(question),
    /** Une question ouverte est à l'écran, avec assez de réponses pour une carte. */
    possible: (reponses?.length ?? 0) >= MIN_REPONSES,
    /** Lecture en cours : on ne sait pas encore s'il y a une carte. */
    attente: Boolean(question) && carte === undefined,
    prete: idees.length > 0,
    projetee: idees.length > 0 && Boolean(carte?.projetee),
    version: carte?.version ?? 0,
    idees,
    enCours,
    erreur,
    ranger,
    enregistrer,
    projeter,
  }
}
export type CarteIdeesSession = ReturnType<typeof useCarteIdees>
