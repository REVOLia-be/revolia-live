import { Fragment, useRef, useState } from 'react'
import { useTexte } from '../../lib/adresse'
import type { ContenuTrous } from '../../lib/exercices'
import type { PropsSaisie } from './SaisieExercice'
import { useDeplacementAnime, useGlisser } from './useGlisser'

// 48 px de haut et 8 px d'écart : une cible tous les 56 px, sans que la réserve sorte de l'écran.
const ETIQUETTE =
  'exo-element inline-flex min-h-[48px] max-w-full cursor-grab touch-none items-center rounded-champ border-2 px-3 py-1.5 text-left text-base font-semibold leading-tight text-vertFonce transition-colors [overflow-wrap:anywhere] disabled:cursor-default'

// Phrases à trous : les étiquettes de la réserve vont dans les trous du texte.
// Toucher une étiquette = le trou choisi (sinon le premier vide) ; toucher une étiquette posée = retour à la réserve.
export default function SaisieTrous({ contenu, valeur, bloque, onChange }: PropsSaisie<ContenuTrous>) {
  const t = useTexte()
  const zone = useRef<HTMLDivElement>(null)
  const [choisi, setChoisi] = useState<number | null>(null)
  const { segments, etiquettes } = contenu
  const premierVide = valeur.indexOf(null)
  const actif = choisi !== null && valeur[choisi] === null ? choisi : premierVide

  function poser(etiquette: number, trou: number) {
    const suivante = [...valeur]
    const origine = valeur.indexOf(etiquette)
    // Trou déjà occupé : les deux étiquettes échangent leur place.
    if (origine >= 0) suivante[origine] = valeur[trou]
    suivante[trou] = etiquette
    setChoisi(null)
    onChange(suivante, `${etiquettes[etiquette]} : trou ${trou + 1}`)
  }
  function retirer(trou: number) {
    const etiquette = valeur[trou]
    if (etiquette === null) return
    setChoisi(trou)
    onChange(valeur.map((v, i) => (i === trou ? null : v)), `${etiquettes[etiquette]} : retiré`)
  }

  const { prise, toucher } = useGlisser({
    zone,
    onDepot: (etiquette, cible) => {
      if (cible === 'reserve') {
        if (valeur.includes(etiquette)) retirer(valeur.indexOf(etiquette))
      } else if (cible !== null && valeur[Number(cible)] !== etiquette) poser(etiquette, Number(cible))
    },
  })
  useDeplacementAnime(zone, valeur)

  return (
    <div ref={zone} className="flex flex-col gap-4">
      <p className="text-base font-semibold text-discret">{t('Touche un mot ou glisse-le à sa place.', 'Touchez un mot ou glissez-le à sa place.')}</p>
      <div className="whitespace-pre-line text-[19px] font-medium leading-[56px] text-vertFonce [overflow-wrap:anywhere]">
        {segments.map((segment, i) => {
          const etiquette = valeur[i]
          return (
            <Fragment key={i}>
              {segment}
              {i < segments.length - 1 && (
                <span data-cible={i} className="inline-flex max-w-full rounded-champ align-middle">
                  {etiquette === null || etiquette === undefined ? (
                    <button
                      type="button"
                      disabled={bloque}
                      onClick={() => setChoisi(i)}
                      aria-label={`Trou ${i + 1}, vide`}
                      aria-pressed={actif === i}
                      className={`min-h-[48px] w-24 rounded-champ border-2 border-vert ${actif === i ? 'bg-selectionDoux' : 'border-dashed bg-blanc'}`}
                    />
                  ) : (
                    <button
                      type="button"
                      data-element={etiquette}
                      disabled={bloque}
                      {...prise(etiquette, bloque)}
                      onClick={toucher(() => retirer(i))}
                      aria-label={`Trou ${i + 1} : ${etiquettes[etiquette]}. Retirer`}
                      className={`${ETIQUETTE} border-vert bg-selectionDoux`}
                    >
                      {etiquettes[etiquette]}
                    </button>
                  )}
                </span>
              )}
            </Fragment>
          )
        })}
      </div>
      <div data-cible="reserve" role="group" aria-label="Mots à placer" className="flex min-h-[68px] flex-wrap gap-2 rounded-carte bg-fond p-2.5">
        {etiquettes.map((texte, i) =>
          valeur.includes(i) ? null : (
            <button
              key={i}
              type="button"
              data-element={i}
              disabled={bloque}
              {...prise(i, bloque)}
              onClick={toucher(() => actif >= 0 && poser(i, actif))}
              className={`${ETIQUETTE} border-contourChoix bg-blanc hover:border-vert`}
            >
              {texte}
            </button>
          ),
        )}
      </div>
    </div>
  )
}
