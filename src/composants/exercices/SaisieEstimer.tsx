// Estimer : un curseur et deux boutons pour ajuster. Aucun nombre n'est affiché au départ :
// proposer une valeur influencerait toute la salle.
import { useTexte } from '../../lib/adresse'
import { avecUnite, cransEstimation, formaterNombre, type ContenuEstimer } from '../../lib/exercices'
import type { PropsSaisie } from './SaisieExercice'

const BOUTON = 'flex h-14 w-14 shrink-0 items-center justify-center rounded-champ border-2 border-vert bg-blanc font-titre text-3xl leading-none text-vert enabled:active:bg-selectionDoux disabled:opacity-30'

export default function SaisieEstimer({ contenu, valeur, bloque, onChange }: PropsSaisie<ContenuEstimer>) {
  const t = useTexte()
  const { min, max, unite, pas } = contenu
  const { nombre, valeur: auCran } = cransEstimation(contenu)
  const choix = valeur[0]
  let cran = Math.round(nombre / 2)
  if (choix !== null) for (let c = 0; c <= nombre; c++) if (auCran(c) === choix) cran = c

  const affiche = choix === null ? '?' : formaterNombre(choix)
  const taille = affiche.length <= 6 ? 'text-[60px]' : affiche.length <= 9 ? 'text-[46px]' : 'text-[34px]' // tient sur un petit téléphone

  const choisir = (c: number) => {
    const n = auCran(Math.max(0, Math.min(nombre, c)))
    if (!bloque && n !== choix) onChange([n], '') // le curseur est déjà lu à voix haute
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-base font-semibold text-discret">{t('Déplace le curseur, puis ajuste avec les boutons.', 'Déplacez le curseur, puis ajustez avec les boutons.')}</p>
      <p className="flex min-h-[112px] flex-col items-center justify-center text-center text-vertFonce" aria-hidden>
        <strong className={`font-titre ${taille} !font-extrabold leading-none tabular-nums`}>{affiche}</strong>
        {unite && <span className="mt-2 text-lg font-semibold [overflow-wrap:anywhere]">{unite}</span>}
      </p>
      <div>
        <div className="flex items-center gap-3">
          <button type="button" className={BOUTON} disabled={bloque || (choix !== null && cran === 0)} onClick={() => choisir(cran - 1)} aria-label={`${formaterNombre(pas)} de moins`}>
            −
          </button>
          <input
            type="range"
            min={0}
            max={nombre}
            value={cran}
            disabled={bloque}
            onChange={(e) => choisir(Number(e.target.value))}
            // Toucher le curseur sans le déplacer choisit aussi le nombre où il se trouve.
            onPointerUp={(e) => choisir(Number(e.currentTarget.value))}
            aria-label={t('Ton estimation', 'Votre estimation')}
            aria-valuetext={choix === null ? 'Pas encore de réponse' : avecUnite(choix, unite)}
            className={`exo-curseur min-w-0 flex-1 ${choix === null ? 'exo-curseur-vide' : ''}`}
          />
          <button type="button" className={BOUTON} disabled={bloque || (choix !== null && cran === nombre)} onClick={() => choisir(cran + 1)} aria-label={`${formaterNombre(pas)} de plus`}>
            +
          </button>
        </div>
        <p className="mt-1 flex justify-between px-[68px] text-base font-semibold tabular-nums text-discret">
          <span>{formaterNombre(min)}</span>
          <span>{formaterNombre(max)}</span>
        </p>
      </div>
    </div>
  )
}
