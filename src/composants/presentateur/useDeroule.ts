import { useLayoutEffect, useRef, useState } from 'react'
import { useScene } from '../scene/Scene'
import type { MoteurScene } from '../scene/moteurScene'
import { dejaJoue, marquerJoue } from './elementsCelebration'

// Déroulé minuté d'une section du bilan. Il se joue une seule fois : au retour sur la section, ou après un rechargement,
// `direct` est vrai et la section pose tout de suite son état final. « Suivant » abrège un déroulé en cours.
// Rend vrai quand tout est affiché : dès le départ si les animations sont calmes.

interface Deroule {
  moteur: MoteurScene
  direct: boolean
  apres: (ms: number, faire: () => void) => void
  finir: () => void
}

/** `jouer` peut rendre une fonction, appelée une fois à la fin du déroulé (jouée ou abrégée). */
export function useDeroule(cle: string, jouer: (d: Deroule) => (() => void) | void): boolean {
  const { moteur, occuper } = useScene()
  const [fini, setFini] = useState(() => !moteur || dejaJoue(cle))
  const refJouer = useRef(jouer)
  refJouer.current = jouer

  useLayoutEffect(() => {
    if (!moteur) {
      setFini(true)
      return
    }
    const direct = dejaJoue(cle)
    setFini(direct)
    const minuteurs: number[] = []
    let termine = false
    let conclure: (() => void) | void = undefined
    let liberer = () => {}
    const finir = () => {
      if (termine) return
      termine = true
      minuteurs.forEach((m) => window.clearTimeout(m))
      liberer()
      marquerJoue(cle)
      setFini(true)
      conclure?.()
    }
    if (!direct) liberer = occuper(finir)
    conclure = refJouer.current({
      moteur,
      direct,
      apres: (ms, faire) => minuteurs.push(window.setTimeout(faire, ms)),
      finir,
    })
    return () => {
      termine = true
      minuteurs.forEach((m) => window.clearTimeout(m))
      liberer()
      moteur.assombrir(0)
    }
  }, [moteur, cle, occuper])

  return fini
}
