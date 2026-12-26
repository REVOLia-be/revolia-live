// Correction d'un exercice pour UNE personne (téléphone et rapport) : ce qui est juste en vert, et pour le reste
// la bonne réponse avec « Tu avais mis… ». Jamais de rouge.
import { Fragment } from 'react'
import { Coche } from '../Pictos'
import { useTexte } from '../../lib/adresse'
import { elementsExercice, elementsJustes, optionsExercice, type ContenuErreur, type ContenuExercice, type ContenuTrous, type ReponseExercice, type TypeExercice } from '../../lib/exercices'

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
