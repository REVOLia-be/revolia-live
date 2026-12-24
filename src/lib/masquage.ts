// « Masquer » depuis la projection (animation avec un seul écran, demande de JF du 24/12/2026).
//
//   - Une réponse ouverte est masquée sur le SERVEUR (`masquer_reponse`, comme dans la régie).
//   - Un pseudo ou un mot du nuage est masqué À L'ÉCRAN SEULEMENT : la personne reste dans la salle, rien n'est effacé.
//     C'est un réglage de l'ordinateur, comme l'écran noir. La régie permet de les réafficher.
//
// Pour les pseudos, on ne garde ici que l'identifiant du participant, jamais le pseudo.
import { createContext, useCallback, useContext, useMemo, useSyncExternalStore } from 'react'

const CLE = 'revolia-live:masques'
const SESSIONS_GARDEES = 5 // les plus anciennes sont oubliées

export interface Masques {
  participants: string[]
  mots: string[]
}
type Registre = { session: string; masques: Masques }[]

const VIDE: Masques = { participants: [], mots: [] }

function lire(): Registre {
  try {
    const v: unknown = JSON.parse(window.localStorage.getItem(CLE) ?? '[]')
    return Array.isArray(v) ? (v as Registre) : []
  } catch {
    return []
  }
}

let registre: Registre = typeof window === 'undefined' ? [] : lire()
const abonnes = new Set<() => void>()

// La régie, son aperçu et la projection sont trois fenêtres : « storage » prévient les autres.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== CLE) return
    registre = lire()
    abonnes.forEach((f) => f())
  })
}

function changer(sessionId: string, modifier: (m: Masques) => Masques) {
  const actuels = registre.find((r) => r.session === sessionId)?.masques ?? VIDE
  registre = [{ session: sessionId, masques: modifier(actuels) }, ...registre.filter((r) => r.session !== sessionId)].slice(0, SESSIONS_GARDEES)
  try {
    window.localStorage.setItem(CLE, JSON.stringify(registre))
  } catch {
    /* navigation privée : le masquage vaut pour cette page seulement */
  }
  abonnes.forEach((f) => f())
}

/** Pseudos et mots masqués à l'écran pour cette session, et de quoi en ajouter ou en retirer. */
export function useMasques(sessionId: string) {
  const masques = useSyncExternalStore(
    (f) => {
      abonnes.add(f)
      return () => abonnes.delete(f)
    },
    () => registre.find((r) => r.session === sessionId)?.masques ?? VIDE,
    () => VIDE,
  )
  const basculer = useCallback(
    (liste: keyof Masques, valeur: string, masque: boolean) =>
      changer(sessionId, (m) => {
        const reste = m[liste].filter((v) => v !== valeur)
        return { ...m, [liste]: masque ? [...reste, valeur] : reste }
      }),
    [sessionId],
  )
  return useMemo(() => ({ masques, basculer }), [masques, basculer])
}

/** Ce que les écrans projetés ont besoin de savoir. Sans fonction « masquer… » (aperçu de la régie) : aucun bouton. */
export interface Masquage {
  pseudoMasque: (pseudo: string) => boolean
  motMasque: (mot: string) => boolean
  masquerPseudo?: (pseudo: string) => void
  masquerMot?: (mot: string) => void
  masquerReponse?: (id: string) => void
}

export const MasquageContext = createContext<Masquage>({ pseudoMasque: () => false, motMasque: () => false })
export const useMasquage = () => useContext(MasquageContext)
