// Correction d'un exercice pour UNE personne (téléphone et rapport) : ce qui est juste en vert, et pour le reste
// la bonne réponse avec « Tu avais mis… ». Jamais de rouge.
import { Fragment } from 'react'
import { Coche } from '../Pictos'
import { useTexte } from '../../lib/adresse'
import { elementsExercice, elementsJustes, optionsExercice, type ContenuExercice, type ContenuTrous, type ReponseExercice, type TypeExercice } from '../../lib/exercices'

export default function CorrectionExercice({
  type,
  contenu,
  solution,
  reponse,
}: {
  type: TypeExercice
  contenu: ContenuExercice
  solution: number[]
  /** null = la personne n'a pas répondu : on montre seulement la solution. */
  reponse: ReponseExercice | null
}) {
  const t = useTexte()
  const options = optionsExercice(type, contenu)
  const elements = elementsExercice(type, contenu)
  const justes = reponse ? elementsJustes(type, contenu, solution, reponse) : []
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
