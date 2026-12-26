// Page « Résultats » du formateur : chaque trou, paire ou carte, avec la part des personnes qui l'a trouvée.
import { elementsExercice, optionsExercice, avecUnite, formaterNombre, type ContenuErreur, type ContenuEstimer, type ContenuExercice, type TypeExercice } from '../../lib/exercices'
import type { ResultatsQuestion } from '../../lib/session'

export default function DetailExercice({ type, contenu, resultats }: { type: TypeExercice; contenu: ContenuExercice; resultats: ResultatsQuestion }) {
  const elements = elementsExercice(type, contenu)
  const options = optionsExercice(type, contenu)
  const n = resultats.nb_reponses
  const parfaits = resultats.nb_parfaits ?? 0
  if (type === 'estimer') return <DetailEstimer contenu={contenu as ContenuEstimer} resultats={resultats} />
  return (
    <>
      <p className="font-semibold">
        {n} réponse{n > 1 ? 's' : ''}, {resultats.taux_reussite ?? 0} % de réussite en moyenne, {parfaits} sans-faute
      </p>
      {type === 'erreur' && <DetailErreur contenu={contenu as ContenuErreur} resultats={resultats} />}
      {type !== 'erreur' && (
      <ul className="flex flex-col gap-2">
        {(resultats.solution ?? []).map((bon, i) => {
          const part = resultats.reussite?.[i] ?? 0
          return (
            <li key={i} className="flex items-center gap-4 rounded-champ border border-trait px-4 py-3">
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                <span className="text-gris">{elements[i]} : </span>
                <strong>{options[bon]}</strong>
                <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-pilule bg-trait">
                  <div className="h-full rounded-pilule bg-reussite" style={{ width: `${part}%` }} />
                </div>
              </div>
              <span className="w-14 shrink-0 text-right text-lg font-bold tabular-nums">{part} %</span>
            </li>
          )
        })}
      </ul>
      )}
    </>
  )
}

/** Chasse à l'erreur : tout le texte dans l'ordre, avec la part des personnes qui a marqué chaque passage. */
function DetailErreur({ contenu, resultats }: { contenu: ContenuErreur; resultats: ResultatsQuestion }) {
  const solution = resultats.solution ?? []
  return (
    <>
      <p className="text-sm text-gris">À droite : la part des personnes qui a marqué ce passage.</p>
      <ol className="flex flex-col gap-2">
        {contenu.passages.map((p, i) => {
          const k = solution.indexOf(i)
          return (
            <li key={i} className={`flex items-center gap-4 rounded-champ border px-4 py-3 ${k >= 0 ? 'border-vert bg-selectionDoux' : 'border-trait'}`}>
              <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                {k >= 0 && <span className="block text-sm font-bold text-vert">Erreur</span>}
                <span className={k >= 0 ? 'font-semibold' : ''}>{p}</span>
                {k >= 0 && <span className="block">Correction : {resultats.corrections?.[k]}</span>}
              </div>
              <span className="w-14 shrink-0 text-right text-lg font-bold tabular-nums">{resultats.marques?.[i] ?? 0} %</span>
            </li>
          )
        })}
      </ol>
    </>
  )
}

/** Estimation : la bonne réponse, celle du milieu de la salle et toutes les autres, sans nom. */
function DetailEstimer({ contenu, resultats }: { contenu: ContenuEstimer; resultats: ResultatsQuestion }) {
  const estimations = resultats.estimations ?? []
  const n = estimations.length
  const proches = resultats.nb_parfaits ?? 0
  return (
    <>
      <p>
        Bonne réponse : <strong>{avecUnite(resultats.solution?.[0] ?? 0, contenu.unite)}</strong>
      </p>
      <p className="font-semibold">
        {n} réponse{n > 1 ? 's' : ''}, dont {proches} {contenu.marge > 0 ? `à ${formaterNombre(contenu.marge)} près` : 'pile'}
        {n >= 3 && typeof resultats.mediane === 'number' && `. La moitié a répondu ${formaterNombre(resultats.mediane)} ou moins`}
      </p>
      {n > 0 && (
        <p className="text-gris">
          Toutes les estimations : <span className="tabular-nums">{estimations.map(formaterNombre).join(' · ')}</span>
        </p>
      )}
    </>
  )
}
