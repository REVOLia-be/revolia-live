import { useLayoutEffect, useRef, useState } from 'react'
import { useTexte } from '../../lib/adresse'
import type { ContenuRelier } from '../../lib/exercices'
import type { PropsSaisie } from './SaisieExercice'
import { useGlisser } from './useGlisser'

const CARTE =
  'exo-element relative flex min-h-[72px] w-full items-center rounded-champ border-2 px-2.5 py-2 text-left text-[15px] font-semibold leading-tight text-vertFonce transition-colors hyphens-auto [overflow-wrap:anywhere] disabled:cursor-default'

const courbe = (x1: number, y1: number, x2: number, y2: number) => `M${x1} ${y1}C${x1 + 24} ${y1} ${x2 - 24} ${y2} ${x2} ${y2}`

// Relier : toucher un élément puis sa correspondance, ou tirer un trait entre les deux.
// Chaque lien a une couleur ET un numéro (la couleur ne suffit jamais à elle seule).
export default function SaisieRelier({ contenu, valeur, bloque, onChange }: PropsSaisie<ContenuRelier>) {
  const t = useTexte()
  const zone = useRef<HTMLDivElement>(null)
  const { gauche, droite } = contenu
  const [choisi, setChoisi] = useState<{ cote: 'g' | 'd'; i: number } | null>(null)
  const [traits, setTraits] = useState<{ i: number; d: string }[]>([])
  const [enCours, setEnCours] = useState<{ i: number; d: string } | null>(null)

  function relier(g: number, d: number) {
    setChoisi(null)
    if (valeur[g] === d) {
      onChange(valeur.map((v, i) => (i === g ? null : v)), `${gauche[g]} : lien retiré`)
      return
    }
    // Une correspondance ne sert qu'une fois : l'ancien lien est retiré.
    onChange(valeur.map((v, i) => (i === g ? d : v === d ? null : v)), `${gauche[g]} relié à ${droite[d]}`)
  }
  function toucherCarte(cote: 'g' | 'd', i: number) {
    if (choisi && choisi.cote !== cote) relier(cote === 'g' ? i : choisi.i, cote === 'd' ? i : choisi.i)
    else setChoisi(choisi?.i === i ? null : { cote, i })
  }

  const milieu = (cle: string, bord: 'droit' | 'gauche') => {
    const z = zone.current?.getBoundingClientRect()
    const r = zone.current?.querySelector(`[data-carte="${cle}"]`)?.getBoundingClientRect()
    return z && r ? { x: (bord === 'droit' ? r.right : r.left) - z.left, y: r.top - z.top + r.height / 2 } : null
  }

  const { prise, toucher } = useGlisser({
    zone,
    copie: false,
    onMouvement: (g, point) => {
      const a = milieu(`g${g}`, 'droit')
      const z = zone.current?.getBoundingClientRect()
      setEnCours(point && a && z ? { i: g, d: courbe(a.x, a.y, point.x - z.left, point.y - z.top) } : null)
    },
    onDepot: (g, cible) => {
      if (cible !== null && valeur[g] !== Number(cible)) relier(g, Number(cible))
    },
  })

  // Les traits suivent la mise en page (rotation du téléphone, texte agrandi…).
  useLayoutEffect(() => {
    const el = zone.current
    if (!el) return
    const tracer = () =>
      setTraits(
        valeur.flatMap((d, g) => {
          if (d === null) return []
          const a = milieu(`g${g}`, 'droit')
          const b = milieu(`d${d}`, 'gauche')
          return a && b ? [{ i: g, d: courbe(a.x, a.y, b.x, b.y) }] : []
        }),
      )
    tracer()
    const observateur = new ResizeObserver(tracer)
    observateur.observe(el)
    return () => observateur.disconnect()
  }, [valeur])

  const numero = (g: number, coin: string) => (
    <span aria-hidden className={`absolute -top-2.5 ${coin} flex h-6 w-6 items-center justify-center rounded-pilule bg-vertFonce text-sm font-bold text-blanc`}>
      {g + 1}
    </span>
  )
  const style = (g: number) => (g >= 0 ? { backgroundColor: `var(--lien-${g + 1})`, borderColor: `var(--trait-lien-${g + 1})` } : undefined)

  return (
    <div className="flex flex-col gap-4">
      <p className="text-base font-semibold text-discret">
        {t("Touche un élément, puis ce qui lui correspond. Ou tire un trait.", "Touchez un élément, puis ce qui lui correspond. Ou tirez un trait.")}
      </p>
      <div ref={zone} className="relative grid grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] gap-x-9 gap-y-3">
        <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
          {[...traits.filter((l) => l.i !== enCours?.i), ...(enCours ? [enCours] : [])].map((l) => (
            <path key={l.i} d={l.d} fill="none" strokeWidth={4} strokeLinecap="round" style={{ stroke: `var(--trait-lien-${l.i + 1})` }} />
          ))}
        </svg>
        {gauche.map((texte, i) => {
          const d = i
          const lie = valeur[i] !== null
          const parQui = valeur.indexOf(d)
          const presse = choisi?.cote === 'g' && choisi.i === i
          const presseD = choisi?.cote === 'd' && choisi.i === d
          return (
            <div key={i} className="contents">
              {/* touch-none : tirer un trait en diagonale ne doit pas faire défiler la page (elle défile depuis la colonne de droite). */}
              <button
                type="button"
                data-carte={`g${i}`}
                disabled={bloque}
                aria-pressed={presse}
                aria-label={lie ? `${texte}, relié à ${droite[valeur[i] as number]}` : texte}
                {...prise(i, bloque)}
                onClick={toucher(() => toucherCarte('g', i))}
                style={lie ? style(i) : undefined}
                className={`${CARTE} touch-none ${presse ? 'border-vert bg-selectionDoux ring-2 ring-vert' : 'border-contourChoix bg-blanc hover:border-vert'}`}
              >
                {lie && numero(i, '-left-2')}
                <span className="min-w-0">{texte}</span>
              </button>
              <button
                type="button"
                data-carte={`d${d}`}
                data-cible={d}
                disabled={bloque}
                aria-pressed={presseD}
                aria-label={parQui >= 0 ? `${droite[d]}, relié à ${gauche[parQui]}` : droite[d]}
                onClick={toucher(() => toucherCarte('d', d))}
                style={style(parQui)}
                className={`${CARTE} ${presseD ? 'border-vert bg-selectionDoux ring-2 ring-vert' : 'border-contourChoix bg-blanc hover:border-vert'}`}
              >
                {parQui >= 0 && numero(parQui, '-right-2')}
                <span className="min-w-0">{droite[d]}</span>
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
