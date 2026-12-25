// Page « Résultats » du formateur : chaque trou, paire ou carte, avec la part des personnes qui l'a trouvée.
import { elementsExercice, optionsExercice, type ContenuExercice, type TypeExercice } from '../../lib/exercices'
import type { ResultatsQuestion } from '../../lib/session'

export default function DetailExercice({ type, contenu, resultats }: { type: TypeExercice; contenu: ContenuExercice; resultats: ResultatsQuestion }) {
  const elements = elementsExercice(type, contenu)
  const options = optionsExercice(type, contenu)
  const n = resultats.nb_reponses
  const parfaits = resultats.nb_parfaits ?? 0
  return (
    <>
      <p className="font-semibold">
        {n} réponse{n > 1 ? 's' : ''}, {resultats.taux_reussite ?? 0} % de réussite en moyenne, {parfaits} sans-faute
      </p>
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
    </>
  )
}
