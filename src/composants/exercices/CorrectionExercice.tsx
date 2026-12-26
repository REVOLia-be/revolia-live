// Correction d'un exercice pour UNE personne (téléphone et rapport) : ce qui est juste en vert, et pour le reste
// la bonne réponse avec « Tu avais mis… ». Jamais de rouge.
import { Fragment } from 'react'
import { Coche } from '../Pictos'
import { useTexte } from '../../lib/adresse'
import { elementsExercice, elementsJustes, optionsExercice, avecUnite, formaterNombre, type ContenuErreur, type ContenuEstimer, type ContenuExercice, type ContenuOrdre, type ContenuTrous, type ReponseExercice, type TypeExercice } from '../../lib/exercices'

export default function CorrectionExercice({
  type,
  contenu,
  solution,
  corrections,
  reponse,
}: {
  type: TypeExercice
  contenu: ContenuExercice
  solution: number[]
  /** Chasse à l'erreur : la correction de chaque erreur, dans l'ordre de `solution`. */
  corrections?: string[] | null
  /** null = la personne n'a pas répondu : on montre seulement la solution. */
  reponse: ReponseExercice | null
}) {
  const t = useTexte()
  const options = optionsExercice(type, contenu)
  const elements = elementsExercice(type, contenu)
  const justes = reponse ? elementsJustes(type, contenu, solution, reponse) : []
  if (type === 'erreur') return <CorrectionErreur contenu={contenu as ContenuErreur} solution={solution} corrections={corrections ?? []} reponse={reponse} />
  if (type === 'ordre') return <CorrectionOrdre contenu={contenu as ContenuOrdre} solution={solution} reponse={reponse} />
  if (type === 'estimer') return <CorrectionEstimer contenu={contenu as ContenuEstimer} bonne={solution[0]} reponse={reponse?.[0] ?? null} />
  const texte = type === 'trous' ? (contenu as ContenuTrous).segments : null

  return (
    <div className="flex flex-col gap-3">
      {texte && (
        <p className="whitespace-pre-line rounded-champ bg-fond px-4 py-3 text-lg leading-[1.9] text-vertFonce [overflow-wrap:anywhere]">
          {texte.map((segment, i) => (
            <Fragment key={i}>
              {segment}
              {i < solution.length && <strong className="rounded-md bg-juste px-1.5 py-0.5 font-bold text-reussite [box-decoration-break:clone]">{options[solution[i]]}</strong>}
            </Fragment>
          ))}
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {elements.map((nom, i) => {
          const ok = justes[i] === true
          const v = reponse?.[i]
          // Phrases à trous : la solution est déjà dans le texte, on ne liste que les mots placés ailleurs.
          if (texte && (ok || v === null || v === undefined)) return null
          return (
            <li key={i} className={`flex items-start gap-3 rounded-champ px-4 py-3 text-base leading-snug text-vertFonce ${ok ? 'bg-juste' : 'bg-fond'}`}>
              {ok && <Coche taille={20} className="mt-0.5 shrink-0 text-reussite" />}
              <div className="min-w-0 [overflow-wrap:anywhere]">
                {!texte && <span className="block">{nom}</span>}
                <strong className={`block font-bold ${ok || !reponse ? 'text-reussite' : ''}`}>{options[solution[i]]}</strong>
                {reponse && !ok && (
                  <span className="block text-sm text-discret">
                    {v === null || v === undefined ? t("Tu n'as pas eu le temps", "Vous n'avez pas eu le temps") : `${t('Tu avais mis', 'Vous aviez mis')} : ${options[v]}`}
                  </span>
                )}
                {ok && <span className="sr-only">Juste</span>}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** Le texte relu : chaque erreur avec sa correction, trouvée ou non, et les fausses alertes. */
function CorrectionErreur({ contenu, solution, corrections, reponse }: { contenu: ContenuErreur; solution: number[]; corrections: string[]; reponse: ReponseExercice | null }) {
  return (
    <ol className="flex flex-col gap-2">
      {contenu.passages.map((p, i) => {
        const k = solution.indexOf(i)
        const marque = reponse?.includes(i) === true
        const trouvee = k >= 0 && marque
        return (
          <li key={i} className={`flex items-start gap-3 rounded-champ px-4 py-3 text-base leading-snug text-vertFonce ${trouvee ? 'bg-juste' : k >= 0 ? 'border-2 border-vert bg-selectionDoux' : 'bg-fond'}`}>
            {trouvee && <Coche taille={20} className="mt-0.5 shrink-0 text-reussite" />}
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {k >= 0 && reponse && <span className={`block text-sm font-bold ${trouvee ? 'text-reussite' : 'text-vert'}`}>{trouvee ? 'Erreur trouvée' : 'Celle-ci est passée inaperçue'}</span>}
              {k >= 0 && !reponse && <span className="block text-sm font-bold text-vert">Erreur</span>}
              <span className={k >= 0 ? 'font-semibold' : ''}>{p}</span>
              {k >= 0 && corrections[k] && (
                <span className="mt-1 block">
                  <span className="text-discret">Correction : </span>
                  <strong>{corrections[k]}</strong>
                </span>
              )}
              {k < 0 && marque && <span className="block text-sm font-semibold text-discret">Marqué, mais ce passage était juste</span>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Le bon ordre, et pour chaque étape mal placée la position que la personne lui avait donnée. */
function CorrectionOrdre({ contenu, solution, reponse }: { contenu: ContenuOrdre; solution: number[]; reponse: ReponseExercice | null }) {
  const t = useTexte()
  return (
    <ol className="flex flex-col gap-2">
      {solution.map((etape, i) => {
        const ok = reponse?.[i] === etape
        return (
          <li key={etape} className={`flex items-start gap-3 rounded-champ px-4 py-3 text-base leading-snug text-vertFonce ${ok ? 'bg-juste' : 'bg-fond'}`}>
            <span className={`w-5 shrink-0 text-center font-bold tabular-nums ${ok ? 'text-reussite' : 'text-vert'}`}>{i + 1}</span>
            <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
              <strong className="block font-semibold">{contenu.etapes[etape]}</strong>
              {reponse && !ok && (
                <span className="block text-sm text-discret">
                  {t("Tu l'avais mise en position", "Vous l'aviez mise en position")} {reponse.indexOf(etape) + 1}
                </span>
              )}
              {ok && <span className="sr-only">À sa place</span>}
            </div>
            {ok && <Coche taille={20} className="mt-0.5 shrink-0 text-reussite" />}
          </li>
        )
      })}
    </ol>
  )
}

/** L'échelle, la bonne réponse et l'estimation de la personne. */
function CorrectionEstimer({ contenu, bonne, reponse }: { contenu: ContenuEstimer; bonne: number; reponse: number | null }) {
  const t = useTexte()
  const { min, max, unite, marge } = contenu
  const pourcent = (v: number) => `${(100 * (v - min)) / (max - min)}%`
  return (
    <div className="flex flex-col gap-4 rounded-champ bg-fond px-4 py-4 text-vertFonce">
      <p className="text-base">
        La réponse
        <strong className="block text-2xl text-reussite [overflow-wrap:anywhere]">{avecUnite(bonne, unite)}</strong>
      </p>
      <div aria-hidden className="px-2">
        <div className="relative h-7">
          <div className="absolute inset-x-0 top-3 h-1 rounded-pilule bg-contourChoix" />
          <div className="absolute top-1.5 h-4 rounded-pilule bg-juste" style={{ left: pourcent(Math.max(min, bonne - marge)), right: `calc(100% - ${pourcent(Math.min(max, bonne + marge))})` }} />
          <div className="absolute top-0 h-7 w-1.5 -translate-x-1/2 rounded-pilule bg-reussite" style={{ left: pourcent(bonne) }} />
          {reponse !== null && <div className="absolute top-1.5 h-4 w-4 -translate-x-1/2 rounded-pilule border-2 border-blanc bg-vert" style={{ left: pourcent(reponse) }} />}
        </div>
        <p className="flex justify-between text-sm tabular-nums text-discret">
          <span>{formaterNombre(min)}</span>
          <span>{formaterNombre(max)}</span>
        </p>
      </div>
      {reponse !== null && (
        <p className="text-base">
          {t('Ton estimation', 'Votre estimation')}
          <strong className="block text-xl text-vert [overflow-wrap:anywhere]">{avecUnite(reponse, unite)}</strong>
        </p>
      )}
    </div>
  )
}
