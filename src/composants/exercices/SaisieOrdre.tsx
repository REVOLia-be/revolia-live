// Remettre dans l'ordre : on glisse une étape par sa poignée, ou on touche les flèches.
// Seule la poignée se glisse : le reste de la ligne laisse défiler la page.
import { useLayoutEffect, useRef, useState } from 'react'
import { useTexte } from '../../lib/adresse'
import type { ContenuOrdre } from '../../lib/exercices'
import { Fleche } from '../Pictos'
import type { PropsSaisie } from './SaisieExercice'
import { useDeplacementAnime, useGlisser } from './useGlisser'

const FLECHE = 'flex h-14 w-12 shrink-0 items-center justify-center rounded-champ text-vert enabled:hover:bg-selectionDoux enabled:active:bg-selectionDoux disabled:opacity-25'

export default function SaisieOrdre({ contenu, valeur, bloque, onChange }: PropsSaisie<ContenuOrdre>) {
  const t = useTexte()
  const zone = useRef<HTMLOListElement>(null)
  const [tenue, setTenue] = useState<number | null>(null)
  const ordre = valeur as number[] // toujours complet : on ne fait que déplacer
  const courant = useRef(ordre)
  courant.current = ordre
  const aCibler = useRef<{ etape: number; sens: -1 | 1 } | null>(null)

  function deplacer(etape: number, vers: number) {
    const suivant = courant.current.filter((e) => e !== etape)
    suivant.splice(vers, 0, etape)
    courant.current = suivant
    onChange(suivant, `${contenu.etapes[etape]}, position ${vers + 1} sur ${suivant.length}`)
  }

  const { prise } = useGlisser({
    zone,
    copie: false,
    onDepot: () => setTenue(null),
    onMouvement: (etape, point) => {
      if (!point) return setTenue(null)
      setTenue(etape)
      const liste = zone.current
      if (!liste) return
      // offsetTop ignore l'animation en cours : la place visée ne tremble pas.
      const y = point.y - liste.getBoundingClientRect().top
      const lignes = [...liste.children] as HTMLElement[]
      const milieu = (i: number) => lignes[i].offsetTop + lignes[i].offsetHeight / 2
      const depart = lignes.findIndex((l) => l.dataset.element === String(etape))
      if (depart < 0) return
      let vers = depart
      while (vers > 0 && y < milieu(vers - 1)) vers--
      while (vers < lignes.length - 1 && y > milieu(vers + 1)) vers++
      if (vers !== depart) deplacer(etape, vers)
    },
  })
  useDeplacementAnime(zone, valeur)

  // Au clavier, on reste sur la flèche de l'étape déplacée (ou sur l'autre, arrivé au bout de la liste).
  useLayoutEffect(() => {
    const c = aCibler.current
    aCibler.current = null
    if (!c) return
    const boutons = zone.current?.querySelectorAll<HTMLButtonElement>(`[data-element="${c.etape}"] button[data-sens]`)
    const [monter, descendre] = [...(boutons ?? [])]
    const voulu = c.sens < 0 ? monter : descendre
    ;(voulu?.disabled ? (c.sens < 0 ? descendre : monter) : voulu)?.focus({ preventScroll: true })
  }, [valeur])

  const bouton = (etape: number, i: number, sens: -1 | 1) => (
    <button
      type="button"
      data-sens={sens}
      disabled={bloque || i + sens < 0 || i + sens >= ordre.length}
      onClick={() => {
        aCibler.current = { etape, sens }
        deplacer(etape, i + sens)
      }}
      aria-label={`${sens < 0 ? 'Monter' : 'Descendre'} : ${contenu.etapes[etape]}`}
      className={FLECHE}
    >
      <Fleche taille={20} className={sens < 0 ? '-rotate-90' : 'rotate-90'} />
    </button>
  )

  return (
    <div className="flex flex-col gap-4">
      <p className="text-base font-semibold text-discret">{t('Glisse par la poignée, ou utilise les flèches.', 'Glissez par la poignée, ou utilisez les flèches.')}</p>
      <ol ref={zone} className="relative flex flex-col gap-2">
        {ordre.map((etape, i) => (
          <li
            key={etape}
            data-element={etape}
            className={`exo-element flex min-h-[64px] items-center rounded-carte border-2 ${tenue === etape ? 'relative z-10 border-vert bg-selectionDoux shadow-lg' : 'border-contourChoix bg-blanc'}`}
          >
            <span {...prise(etape, bloque)} className="flex min-h-[60px] w-11 shrink-0 cursor-grab touch-none items-center justify-center self-stretch text-vert" aria-hidden>
              <svg width="20" height="20" viewBox="0 0 20 20" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
                <path d="M3 6h14M3 10h14M3 14h14" />
              </svg>
            </span>
            <span className="min-w-0 flex-1 py-2 text-base font-semibold leading-tight text-vertFonce [overflow-wrap:anywhere]">
              <span className="sr-only">Position {i + 1} : </span>
              {contenu.etapes[etape]}
            </span>
            {bouton(etape, i, -1)}
            {bouton(etape, i, 1)}
          </li>
        ))}
      </ol>
    </div>
  )
}
