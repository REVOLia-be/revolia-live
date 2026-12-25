import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { useScene } from '../scene/Scene'
import { PseudoProjete } from './BoutonMasquer'
import { couleurPersonnelle, disposer, type Constellation } from '../../lib/constellation'
import type { ParticipantListe } from '../../lib/session'

// Les prénoms de la salle autour d'un bloc central, chacun avec sa lumière : écran d'attente et image finale.

/** Place de chaque prénom dans `zone`, sans toucher le bloc central. Null tant que la zone n'est pas mesurée. */
export function useConstellation(zone: RefObject<HTMLElement | null>, bloc: RefObject<HTMLElement | null>, participants: ParticipantListe[]) {
  const [taille, setTaille] = useState({ l: 0, h: 0 })
  const [salle, setSalle] = useState<Constellation | null>(null)
  const refSalle = useRef<Constellation | null>(null)

  useEffect(() => {
    const z = zone.current
    if (!z) return
    const o = new ResizeObserver(() => {
      refSalle.current = null // autre place disponible : on range de nouveau tout le monde
      setTaille({ l: z.clientWidth, h: z.clientHeight })
    })
    o.observe(z)
    return () => o.disconnect()
  }, [zone])

  const signature = participants.map((p) => `${p.id}:${p.pseudo}`).join('|')
  useLayoutEffect(() => {
    const z = zone.current
    if (!z || taille.l < 50 || taille.h < 50) return
    const c = document.createElement('canvas').getContext('2d')
    const famille = getComputedStyle(z).fontFamily
    const largeur = (texte: string, police: number) => {
      if (!c) return texte.length * police * 0.6
      c.font = `600 ${police}px ${famille}`
      return c.measureText(texte).width
    }
    const r = bloc.current?.getBoundingClientRect()
    refSalle.current = disposer(
      participants,
      { l: taille.l, h: taille.h, ecran: window.innerHeight, centreL: Math.max(r?.width ?? 0, taille.l * 0.24), centreH: (r?.height ?? 0) * 1.02 },
      largeur,
      refSalle.current,
    )
    setSalle(refSalle.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, taille])

  return salle
}

export function Prenoms({ salle, participants, visible }: { salle: Constellation; participants: ParticipantListe[]; visible: (id: string) => boolean }) {
  const { moteur } = useScene()
  return (
    <ul>
      {participants
        .filter((p) => salle.places.has(p.id))
        .map((p) => {
          const place = salle.places.get(p.id)!
          return (
            <li
              key={p.id}
              className={`absolute flex w-max max-w-[40%] -translate-x-1/2 flex-col items-center font-semibold leading-tight ${visible(p.id) ? 'fondu-doux' : 'opacity-0'}`}
              style={{ left: place.x, top: place.y - salle.police * 0.4, fontSize: salle.police }}
            >
              <span
                data-lumiere={p.id}
                aria-hidden
                className="mb-[0.15em] h-[0.7em] w-[0.7em] shrink-0 rounded-pilule"
                style={moteur ? undefined : { backgroundColor: `var(--lumiere-${couleurPersonnelle(p.id) + 1})` }}
              />
              <PseudoProjete pseudo={p.pseudo} />
            </li>
          )
        })}
    </ul>
  )
}
