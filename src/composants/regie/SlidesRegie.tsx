import type { Diaporama } from '../../lib/diapos/useDiaporama'
import type { Lecture } from '../../lib/diapos/lireExport'
import Vignette from '../diapos/Vignette'

// Pour le formateur seulement : les notes de la slide montrée et ce qui vient ensuite.
export default function SlidesRegie({ diaporama, lecture, erreur, nbQuestions }: { diaporama: Diaporama; lecture: Lecture | null; erreur: string | null; nbQuestions: number }) {
  const { diapo, diapos, position } = diaporama
  const numero = diapo ? diapos.indexOf(diapo) + 1 : 0
  const pas = position?.genre === 'diapo' ? position.pas : 0
  const apres = ensuite(diaporama, nbQuestions)
  return (
    <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_14rem]">
      <div className="min-w-0">
        {diapo ? (
          <>
            <p className="text-sm font-semibold text-gris">
              Slide {numero} sur {diapos.length}
              {diapo.pas > 0 && ` · ${pas} apparition${pas > 1 ? 's' : ''} sur ${diapo.pas}`}
            </p>
            <h3 className="text-lg leading-snug">{diapo.titre}</h3>
            <div key={diapo.cle} data-notes tabIndex={0} role="region" aria-label="Notes de la slide" className="mt-2 max-h-[45dvh] overflow-y-auto whitespace-pre-line text-lg lg:max-h-[18rem] leading-relaxed [overflow-wrap:anywhere]">
              {diapo.notes || <span className="text-gris">Pas de note pour cette slide.</span>}
            </div>
          </>
        ) : (
          <p className="text-base">
            {position?.genre === 'prets' ? `L'écran annonce ${diaporama.ateliers.has(position.avant) ? "l'atelier" : `la question ${position.avant}`}. Appuie encore pour la lancer.` : 'Aucune slide à l’écran pour l’instant.'}
          </p>
        )}
        {erreur && (
          <p role="status" className="mt-3 rounded-champ bg-fond px-3 py-2 text-base font-semibold">
            {erreur}
          </p>
        )}
      </div>
      {apres && (
        <div>
          <p className="mb-1 text-sm font-semibold text-gris">Ensuite</p>
          {apres.cle ? <Vignette lecture={lecture} cle={apres.cle} titre={apres.titre} /> : null}
          <p className="mt-1 text-base font-semibold leading-snug [overflow-wrap:anywhere]">{apres.titre}</p>
        </div>
      )}
    </div>
  )
}

/** Ce qui vient après la slide montrée, même s'il lui reste des apparitions. */
function ensuite({ diapo, diapos, position, suivant, ateliers }: Diaporama, nbQuestions: number): { cle?: string; titre: string } | null {
  const nom = (n: number) => (ateliers.has(n) ? 'Atelier' : `Question ${n}`)
  if (diapo) {
    const apres = diapos[diapos.indexOf(diapo) + 1]
    if (apres?.apres === diapo.apres) return apres
    if (position?.genre === 'diapo' && position.pas < diapo.pas) return { titre: diapo.apres < nbQuestions ? nom(diapo.apres + 1) : 'La fin de la session' }
  }
  if (!suivant) return null
  switch (suivant.type) {
    case 'montrer': {
      const p = suivant.position
      if (p.genre === 'prets') return { titre: `${nom(p.avant)}, avec l'écran « Prêts ? »` }
      return diapos.find((d) => d.cle === p.cle) ?? null
    }
    case 'question':
      return { titre: suivant.ouvre ? nom(suivant.numero) : `Résultats : ${nom(suivant.numero).toLowerCase()}` }
    case 'etape':
      return { titre: 'Résultats de la question' }
    case 'bilan':
      return { titre: 'La fin de la session' }
  }
}

/** Slides d'un bloc du déroulé de la régie ; un clic y va directement. */
export function LignesSlides({ diaporama, bloc, cliquable }: { diaporama: Diaporama; bloc: number; cliquable: boolean }) {
  const { diapos, position, montrer } = diaporama
  return (
    <>
      {diapos.map((d, i) =>
        d.apres !== bloc ? null : (
          <li key={d.cle}>
            <button
              type="button"
              disabled={!cliquable}
              aria-current={position?.genre === 'diapo' && position.cle === d.cle ? 'step' : undefined}
              onClick={(e) => {
                e.currentTarget.blur() // la télécommande reprend la main
                montrer({ genre: 'diapo', cle: d.cle, pas: 0 })
              }}
              className={`flex w-full items-baseline gap-3 rounded-champ px-2 py-1.5 text-left text-base enabled:hover:bg-fond ${
                position?.genre === 'diapo' && position.cle === d.cle ? 'bg-selectionDoux font-semibold' : ''
              }`}
            >
              <span aria-hidden className="flex w-6 shrink-0 justify-end">
                <span className="h-2.5 w-4 rounded-[2px] border border-gris" />
              </span>
              <span className="sr-only">Aller à la slide {i + 1} : </span>
              <span className="line-clamp-1 min-w-0 flex-1 [overflow-wrap:anywhere]">{d.titre}</span>
              {position?.genre === 'diapo' && position.cle === d.cle && <span className="shrink-0 text-sm font-semibold">à l’écran</span>}
            </button>
          </li>
        ),
      )}
    </>
  )
}
