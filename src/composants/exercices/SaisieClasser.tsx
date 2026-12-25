import { useRef, useState } from 'react'
import { useTexte } from '../../lib/adresse'
import type { ContenuClasser } from '../../lib/exercices'
import type { PropsSaisie } from './SaisieExercice'
import { useDeplacementAnime, useGlisser } from './useGlisser'

// Classer : une carte à la fois, les cases en dessous. Toucher une carte rangée la reprend.
export default function SaisieClasser({ contenu, valeur, bloque, onChange }: PropsSaisie<ContenuClasser>) {
  const t = useTexte()
  const zone = useRef<HTMLDivElement>(null)
  const { cases, cartes } = contenu
  const [reprise, setReprise] = useState<number | null>(null)
  const courante = reprise !== null && valeur[reprise] === null ? reprise : valeur.indexOf(null)
  const reste = valeur.filter((v) => v === null).length

  function ranger(carte: number, dans: number) {
    if (carte < 0) return
    setReprise(null)
    onChange(valeur.map((v, i) => (i === carte ? dans : v)), `${cartes[carte]} : ${cases[dans]}`)
  }
  function reprendre(carte: number) {
    setReprise(carte)
    onChange(valeur.map((v, i) => (i === carte ? null : v)), `${cartes[carte]} : reprise`)
  }

  const { prise, toucher } = useGlisser({
    zone,
    onDepot: (carte, cible) => {
      if (cible !== null) ranger(carte, Number(cible))
    },
  })
  useDeplacementAnime(zone, valeur)

  return (
    <div ref={zone} className="flex flex-col gap-4">
      <p className="text-base font-semibold text-discret">
        {courante >= 0
          ? t('Touche la bonne case, ou glisse la carte dedans.', 'Touchez la bonne case, ou glissez la carte dedans.')
          : t('Tout est rangé. Touche une carte pour la reprendre.', 'Tout est rangé. Touchez une carte pour la reprendre.')}
      </p>
      {courante >= 0 && (
        <div className="flex flex-col gap-2">
          <div
            key={courante}
            data-element={courante}
            {...prise(courante, bloque)}
            className="exo-element flex min-h-[104px] cursor-grab touch-none items-center justify-center rounded-carte bg-vertFonce px-5 py-4 text-center font-titre text-[21px] !font-extrabold leading-tight text-blanc [overflow-wrap:anywhere]"
          >
            {cartes[courante]}
          </div>
          <p className="text-center text-sm font-semibold text-discret">
            {reste > 1 ? `Encore ${reste} cartes` : 'Dernière carte'}
          </p>
        </div>
      )}
      <div className="flex flex-col gap-3">
        {cases.map((nom, c) => {
          const dedans = valeur.flatMap((v, i) => (v === c ? [i] : []))
          return (
            <section key={c} data-cible={c} aria-label={nom} className="rounded-carte border-2 border-contourChoix bg-blanc">
              <button
                type="button"
                disabled={bloque || courante < 0}
                onClick={toucher(() => ranger(courante, c))}
                aria-label={courante >= 0 ? `Ranger « ${cartes[courante]} » dans « ${nom} »` : nom}
                className="flex min-h-[60px] w-full items-center justify-between gap-3 rounded-carte px-4 py-2 text-left text-lg font-bold text-vertFonce enabled:hover:bg-selectionDoux enabled:active:bg-selectionDoux"
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">{nom}</span>
                <span aria-hidden className="shrink-0 rounded-pilule bg-selectionDoux px-3 py-0.5 text-base tabular-nums text-vert">{dedans.length}</span>
              </button>
              {dedans.length > 0 && (
                <div className="flex flex-wrap gap-2 px-3 pb-3">
                  {dedans.map((i) => (
                    <button
                      key={i}
                      type="button"
                      data-element={i}
                      disabled={bloque}
                      {...prise(i, bloque)}
                      onClick={toucher(() => reprendre(i))}
                      aria-label={`${cartes[i]}. Reprendre`}
                      style={{ touchAction: 'pan-y' }}
                      className="exo-element min-h-[56px] max-w-full rounded-champ bg-selectionDoux px-3 py-2 text-left text-base font-semibold leading-tight text-vertFonce [overflow-wrap:anywhere]"
                    >
                      {cartes[i]}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )
        })}
      </div>
    </div>
  )
}
