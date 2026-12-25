import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useAnimationsCalmes } from '../../lib/reglageScene'
import { sons } from '../../lib/sons'
import { MoteurScene } from './moteurScene'

// La scène vivante : UN canvas au-dessus de l'écran projeté, gardé d'un écran à l'autre. C'est ce qui permet aux lumières
// de passer de la question à ses résultats sans coupure. Il est décoratif (aria-hidden) et ne capte jamais la souris.
// `moteur` vaut null si les animations sont calmes, dans l'aperçu miniature, ou sans canvas :
// chaque écran a alors son affichage simple, complet et lisible.

interface ValeurScene {
  moteur: MoteurScene | null
  /** Déclare une animation en cours : « Suivant » la termine d'abord au lieu de passer à la suite. Rend de quoi la retirer. */
  occuper: (terminer: () => void) => () => void
  /** Prévient les téléphones que la réponse de cette question est à l'écran. */
  signaler: (question: string) => void
}
const Contexte = createContext<ValeurScene>({ moteur: null, occuper: () => () => {}, signaler: () => {} })
export const useScene = () => useContext(Contexte)

/** Durée du décompte 3, 2, 1 avant l'ouverture d'une question. */
export const DECOMPTE_MS = 2100

export interface CommandeScene {
  /** Termine l'animation en cours. Faux s'il n'y en avait pas. */
  passer: () => boolean
}

export default function Scene({
  mode,
  inactive = false,
  commande,
  signaler,
  surOccupee,
  children,
}: {
  /** Clair ou foncé : les couleurs sont relues quand il change. */
  mode: string
  inactive?: boolean
  commande: { current: CommandeScene | null }
  signaler: (question: string) => void
  surOccupee: (occupee: boolean) => void
  children: ReactNode
}) {
  const calme = useAnimationsCalmes()
  const canvas = useRef<HTMLCanvasElement>(null)
  const [moteur, setMoteur] = useState<MoteurScene | null>(null)
  const enCours = useRef<(() => void) | null>(null)
  const vivante = !calme && !inactive

  // Avant le premier affichage : après un rechargement, un suspense ne montre pas sa fin le temps d'une image.
  useLayoutEffect(() => {
    if (!vivante || !canvas.current) return
    let m: MoteurScene
    try {
      m = new MoteurScene(canvas.current)
    } catch {
      return
    }
    setMoteur(m)
    return () => {
      setMoteur(null)
      m.detruire()
    }
  }, [vivante])
  useEffect(() => moteur?.lireCouleurs(), [moteur, mode])

  const refOccupee = useRef(surOccupee)
  refOccupee.current = surOccupee
  const occuper = useCallback((terminer: () => void) => {
    enCours.current = terminer
    refOccupee.current(true)
    return () => {
      if (enCours.current !== terminer) return
      enCours.current = null
      refOccupee.current(false)
    }
  }, [])
  useEffect(() => {
    commande.current = {
      passer: () => {
        const f = enCours.current
        if (!f) return false
        f()
        return true
      },
    }
    return () => {
      commande.current = null
    }
  }, [commande])

  const valeur = useMemo(() => ({ moteur, occuper, signaler }), [moteur, occuper, signaler])
  return (
    <Contexte.Provider value={valeur}>
      {children}
      {vivante && <canvas ref={canvas} aria-hidden data-scene className="pointer-events-none fixed inset-0 z-20 h-full w-full" />}
    </Contexte.Provider>
  )
}

/** À poser sur un écran sans mise en scène : les lumières de l'écran précédent s'éteignent. */
export function SceneEteinte() {
  const { moteur } = useScene()
  useEffect(() => moteur?.eteindre(), [moteur])
  return null
}

/** 3, 2, 1 : joué AVANT l'ouverture de la question, donc sans prendre une seconde au temps de réponse. */
export function Decompte() {
  const { moteur } = useScene()
  const zone = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (!moteur) return
    moteur.definirAlveoles(null)
    moteur.definirSablier(null)
    moteur.assombrir(0)
    moteur.rassembler()
    const pas = DECOMPTE_MS / 3
    const minuteurs = [3, 2, 1].map((n, i) =>
      window.setTimeout(() => {
        if (!zone.current) return
        moteur.ecrire(zone.current, String(n), { k: 210 })
        moteur.ondeSur(zone.current, 720, 8)
        sons.battement()
      }, i * pas),
    )
    return () => minuteurs.forEach((m) => window.clearTimeout(m))
  }, [moteur])
  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center">
      <p ref={zone} aria-hidden className="font-titre text-[62vh] !font-black leading-none text-transparent">3</p>
    </div>
  )
}
