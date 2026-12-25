// Gestes des exercices : glisser au doigt ou à la souris, et déplacement animé des éléments.
// Le glisser est toujours un PLUS : chaque exercice se fait aussi au toucher et au clavier (boutons ordinaires).
import { useEffect, useLayoutEffect, useRef, type PointerEvent as PointeurReact, type RefObject } from 'react'
import { mouvementReduit } from '../presentateur/elementsCelebration'

const SEUIL_PX = 7 // en dessous, c'est un toucher
const MARGE_PX = 8 // tolérance autour des cibles

interface Options {
  /** Zone de l'exercice : les cibles sont ses éléments [data-cible]. */
  zone: RefObject<HTMLElement>
  /** Élément lâché sur une cible (null = lâché à côté). */
  onDepot: (cle: number, cible: string | null) => void
  /** Copie de l'élément qui suit le doigt (oui par défaut). */
  copie?: boolean
  /** Position du doigt pendant le geste (null à la fin). */
  onMouvement?: (cle: number, point: { x: number; y: number } | null) => void
}

interface Geste {
  cle: number
  id: number
  x: number
  y: number
  source: HTMLElement
  actif: boolean
  fantome: HTMLElement | null
  cible: HTMLElement | null
}

export function useGlisser({ zone, onDepot, copie = true, onMouvement }: Options) {
  const geste = useRef<Geste | null>(null)
  const vientDeGlisser = useRef(false)
  const rappels = useRef({ onDepot, onMouvement })
  rappels.current = { onDepot, onMouvement }

  // Écoute sur la fenêtre : l'élément tenu peut changer de place dans la page pendant le geste,
  // et le navigateur cesserait alors de lui envoyer les mouvements du doigt.
  useEffect(() => {
    function nettoyer(g: Geste) {
      g.fantome?.remove()
      g.source.classList.remove('exo-pris')
      g.cible?.classList.remove('exo-survol')
    }
    function bouger(e: PointerEvent) {
      const g = geste.current
      if (!g || e.pointerId !== g.id) return
      if (!g.actif) {
        if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < SEUIL_PX) return
        g.actif = true
        if (copie && zone.current) {
          const r = g.source.getBoundingClientRect()
          const f = g.source.cloneNode(true) as HTMLElement
          f.removeAttribute('data-element')
          f.setAttribute('aria-hidden', 'true')
          f.classList.add('exo-fantome')
          Object.assign(f.style, { width: `${r.width}px`, height: `${r.height}px`, left: `${r.x}px`, top: `${r.y}px` })
          zone.current.append(f)
          g.fantome = f
          g.source.classList.add('exo-pris')
        }
      }
      // Léger décalage vers le haut : le doigt ne cache pas ce qu'il tient.
      if (g.fantome) g.fantome.style.translate = `${e.clientX - g.x}px ${e.clientY - g.y - 14}px`
      const cible =
        [...(zone.current?.querySelectorAll<HTMLElement>('[data-cible]') ?? [])].find((c) => {
          const r = c.getBoundingClientRect()
          return e.clientX >= r.left - MARGE_PX && e.clientX <= r.right + MARGE_PX && e.clientY >= r.top - MARGE_PX && e.clientY <= r.bottom + MARGE_PX
        }) ?? null
      if (cible !== g.cible) {
        g.cible?.classList.remove('exo-survol')
        cible?.classList.add('exo-survol')
        g.cible = cible
      }
      rappels.current.onMouvement?.(g.cle, { x: e.clientX, y: e.clientY })
    }
    function finir(e: PointerEvent) {
      const g = geste.current
      if (!g || e.pointerId !== g.id) return
      geste.current = null
      nettoyer(g)
      if (!g.actif) return
      // Le navigateur envoie parfois un « clic » juste après : on l'ignore.
      vientDeGlisser.current = true
      window.setTimeout(() => (vientDeGlisser.current = false), 60)
      rappels.current.onMouvement?.(g.cle, null)
      rappels.current.onDepot(g.cle, e.type === 'pointerup' ? g.cible?.dataset.cible ?? null : null)
    }
    window.addEventListener('pointermove', bouger)
    window.addEventListener('pointerup', finir)
    window.addEventListener('pointercancel', finir)
    return () => {
      window.removeEventListener('pointermove', bouger)
      window.removeEventListener('pointerup', finir)
      window.removeEventListener('pointercancel', finir)
      if (geste.current) nettoyer(geste.current)
      geste.current = null
    }
  }, [copie, zone])

  return {
    /** À poser sur l'élément que l'on peut glisser. */
    prise: (cle: number, bloque: boolean) => ({
      onPointerDown: (e: PointeurReact<HTMLElement>) => {
        if (bloque || e.button !== 0 || geste.current) return
        geste.current = { cle, id: e.pointerId, x: e.clientX, y: e.clientY, source: e.currentTarget, actif: false, fantome: null, cible: null }
      },
    }),
    /** Un simple toucher (pas la fin d'un glisser). */
    toucher: (action: () => void) => () => {
      if (!vientDeGlisser.current) action()
    },
  }
}

/** Quand un élément [data-element] change de place, il glisse jusqu'à sa nouvelle position au lieu de sauter. */
export function useDeplacementAnime(zone: RefObject<HTMLElement>) {
  const positions = useRef(new Map<string, { x: number; y: number }>())
  useLayoutEffect(() => {
    const z = zone.current
    if (!z) return
    const origine = z.getBoundingClientRect()
    const nouvelles = new Map<string, { x: number; y: number }>()
    z.querySelectorAll<HTMLElement>('[data-element]').forEach((el) => {
      const r = el.getBoundingClientRect()
      const cle = el.dataset.element as string
      const ici = { x: r.x - origine.x, y: r.y - origine.y }
      nouvelles.set(cle, ici)
      const avant = positions.current.get(cle)
      if (!avant || mouvementReduit() || typeof el.animate !== 'function') return
      const dx = avant.x - ici.x
      const dy = avant.y - ici.y
      if (Math.abs(dx) + Math.abs(dy) < 2) return
      el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.15)' })
    })
    positions.current = nouvelles
  })
}
