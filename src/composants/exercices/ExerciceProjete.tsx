// Exercices sur l'écran projeté. Toutes les tailles sont en em : ContenuAjuste réduit l'ensemble si la place manque.
// Texte seulement dans les couleurs « p… » (contraste ≥ 7:1, mode clair ou foncé).
import { Fragment } from 'react'
import { Coche } from '../Pictos'
import type { ContenuClasser, ContenuErreur, ContenuEstimer, ContenuExercice, ContenuOrdre, ContenuRelier, ContenuTrous, TypeExercice } from '../../lib/exercices'
import type { ResultatsQuestion } from '../../lib/session'
import { QuestionEstimerProjetee, ResultatsEstimerProjetes } from './EstimerProjete'

const CARTE = 'rounded-carte border-2 border-pVoileTrait bg-pVoile'
const PASTILLE = 'flex h-[1.5em] w-[1.5em] shrink-0 items-center justify-center rounded-[0.35em] bg-pPastille font-titre !font-extrabold text-pSurPastille'
const colonnes = (n: number) => ({ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` })

/** Pendant le temps de réponse : l'énoncé de l'exercice, comme sur les téléphones (rien sur la solution). */
export function QuestionExerciceProjetee({ type, contenu }: { type: TypeExercice; contenu: ContenuExercice }) {
  if (type === 'trous') {
    const { segments, etiquettes } = contenu as ContenuTrous
    return (
      <div className="flex min-w-0 shrink-0 flex-col gap-[3vh]">
        <p data-texte-principal className="whitespace-pre-line text-[0.85em] leading-[1.9] [overflow-wrap:anywhere]">
          {segments.map((s, i) => (
            <Fragment key={i}>
              {s}
              {i < segments.length - 1 && (
                <span className="mx-[0.1em] inline-flex h-[1.45em] min-w-[4.2em] items-center justify-center rounded-[0.35em] border-[3px] border-dashed border-pMarque align-middle font-titre text-[0.8em] !font-extrabold leading-none text-pAccent">
                  {i + 1}
                </span>
              )}
            </Fragment>
          ))}
        </p>
        <ul className="flex flex-wrap gap-[1.2vw]">
          {etiquettes.map((e, i) => (
            <li key={i} className={`entree-fondu ${CARTE} px-[1.2vw] py-[1vh] text-[0.7em] font-semibold leading-tight [overflow-wrap:anywhere]`} style={{ animationDelay: `${i * 60}ms` }}>
              {e}
            </li>
          ))}
        </ul>
      </div>
    )
  }
  if (type === 'relier') {
    const { gauche, droite } = contenu as ContenuRelier
    return (
      <div className="grid min-w-0 shrink-0 grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] gap-x-[7vw] gap-y-[1.4vh]">
        {gauche.map((g, i) => (
          <Fragment key={i}>
            <p className={`entree-fondu flex items-center ${CARTE} px-[1.4vw] py-[1.3vh] text-[0.75em] font-bold leading-tight [overflow-wrap:anywhere]`} style={{ animationDelay: `${i * 60}ms` }}>{g}</p>
            <p className={`entree-fondu flex items-center ${CARTE} px-[1.4vw] py-[1.3vh] text-[0.7em] leading-tight [overflow-wrap:anywhere]`} style={{ animationDelay: `${i * 60 + 30}ms` }}>{droite[i]}</p>
          </Fragment>
        ))}
      </div>
    )
  }
  if (type === 'erreur') {
    const { source, passages, nb } = contenu as ContenuErreur
    return (
      <div className={`grid min-w-0 shrink-0 items-start gap-[2vw] ${source ? 'grid-cols-[minmax(0,0.8fr)_minmax(0,1.5fr)]' : ''}`}>
        {source && (
          <section className="rounded-carte border-[3px] border-dashed border-pMarque px-[1.2vw] py-[1.6vh]">
            <h2 className="mb-[0.8vh] text-[0.55em] leading-tight text-pAccent">Les notes de départ</h2>
            <p className="whitespace-pre-line text-[0.6em] leading-snug [overflow-wrap:anywhere]">{source}</p>
          </section>
        )}
        <div className="flex min-w-0 flex-col gap-[1.2vh]">
          <p className="text-[0.62em] font-semibold text-pAccent">
            {nb} erreur{nb > 1 ? 's' : ''} à trouver
          </p>
          <ol className={`grid gap-[1.1vh] ${!source && passages.length > 4 ? 'grid-cols-2 gap-x-[1.4vw]' : ''}`}>
            {passages.map((p, i) => (
              <li key={i} className={`entree-fondu flex items-center gap-[1vw] ${CARTE} px-[1vw] py-[0.9vh]`} style={{ animationDelay: `${i * 60}ms` }}>
                <span className={`${PASTILLE} text-[0.6em]`}>{i + 1}</span>
                <span data-texte-principal className="min-w-0 text-[0.65em] leading-tight [overflow-wrap:anywhere]">{p}</span>
              </li>
            ))}
          </ol>
        </div>
      </div>
    )
  }
  if (type === 'ordre') {
    // Sans numéro : la liste est mélangée, un numéro ferait croire à un ordre.
    const { etapes } = contenu as ContenuOrdre
    return (
      <ul className={`grid min-w-0 shrink-0 gap-[1.4vh] ${etapes.length > 4 ? 'grid-cols-2 gap-x-[1.4vw]' : ''}`}>
        {etapes.map((e, i) => (
          <li key={i} className={`entree-fondu flex items-center ${CARTE} px-[1.4vw] py-[1.6vh] text-[0.75em] font-semibold leading-tight [overflow-wrap:anywhere]`} style={{ animationDelay: `${i * 60}ms` }}>
            {e}
          </li>
        ))}
      </ul>
    )
  }
  if (type === 'estimer') return <QuestionEstimerProjetee contenu={contenu as ContenuEstimer} />
  const { cases, cartes } = contenu as ContenuClasser
  return (
    <div className="flex min-w-0 shrink-0 flex-col gap-[2.4vh]">
      <ul className="grid gap-[1.4vw]" style={colonnes(cases.length)}>
        {cases.map((c, i) => (
          <li key={i} className="flex min-h-[2.6em] items-center justify-center rounded-carte border-[3px] border-dashed border-pMarque px-[1vw] py-[1.4vh] text-center font-titre text-[0.85em] !font-extrabold leading-tight text-pAccent [overflow-wrap:anywhere]">
            {c}
          </li>
        ))}
      </ul>
      <ul className={`grid gap-[1.2vw] ${cartes.length > 4 ? 'grid-cols-4' : ''}`} style={cartes.length > 4 ? undefined : colonnes(cartes.length)}>
        {cartes.map((c, i) => (
          <li key={i} className={`entree-fondu flex items-center ${CARTE} px-[1vw] py-[1.2vh] text-[0.62em] font-semibold leading-tight [overflow-wrap:anywhere]`} style={{ animationDelay: `${i * 60}ms` }}>
            {c}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Résumé de la salle : jamais de nom, jamais « raté ». */
function Resume({ resultats }: { resultats: ResultatsQuestion }) {
  const n = resultats.nb_reponses
  const parfaits = resultats.nb_parfaits ?? 0
  return (
    <p className="text-[0.62em] font-semibold text-pAccent">
      {n === 0
        ? "Personne n'a répondu cette fois."
        : `${resultats.taux_reussite ?? 0} % de réussite${parfaits > 0 ? ` · ${parfaits} sans-faute sur ${n}` : ''}`}
    </p>
  )
}

const pourcent = (v: number | null | undefined) => (v === null || v === undefined ? '' : `${v}\u00a0%`)

/** Après la fermeture : la solution en place, avec la part de la salle qui l'a trouvée. */
export function ResultatsExerciceProjetes({ type, contenu, resultats }: { type: TypeExercice; contenu: ContenuExercice; resultats: ResultatsQuestion }) {
  if (type === 'estimer') return <ResultatsEstimerProjetes contenu={contenu as ContenuEstimer} resultats={resultats} />
  const solution = resultats.solution ?? []
  const reussite = resultats.reussite ?? []

  let corps
  if (type === 'trous') {
    const { segments, etiquettes } = contenu as ContenuTrous
    corps = (
      <p data-texte-principal className="whitespace-pre-line text-[0.85em] leading-[2] [overflow-wrap:anywhere]">
        {segments.map((s, i) => (
          <Fragment key={i}>
            {s}
            {i < solution.length && (
              <span className="entree-fondu inline-block whitespace-nowrap" style={{ animationDelay: `${i * 90}ms` }}>
                <mark className="rounded-[0.35em] bg-pPastille px-[0.45em] py-[0.12em] font-bold text-pSurPastille">{etiquettes[solution[i]]}</mark>
                {pourcent(reussite[i]) && <span className="ml-[0.35em] text-[0.62em] font-bold tabular-nums text-pAccent">{pourcent(reussite[i])}</span>}
              </span>
            )}
          </Fragment>
        ))}
      </p>
    )
  } else if (type === 'relier') {
    const { gauche, droite } = contenu as ContenuRelier
    corps = (
      <ul className="flex flex-col gap-[1.2vh]">
        {gauche.map((g, i) => (
          <li key={i} className={`entree-fondu grid grid-cols-[minmax(0,0.75fr)_auto_minmax(0,1.25fr)_3.4em] items-center gap-x-[1.2vw] ${CARTE} px-[1.2vw] py-[1.1vh]`} style={{ animationDelay: `${i * 90}ms` }}>
            <span className="text-[0.7em] font-bold leading-tight [overflow-wrap:anywhere]">{g}</span>
            <span aria-hidden className="h-[4px] w-[2.4vw] rounded-pilule bg-pMarque" />
            <span className="text-[0.65em] leading-tight [overflow-wrap:anywhere]">{droite[solution[i]]}</span>
            <span className="text-right text-[0.75em] font-bold tabular-nums text-pAccent">{pourcent(reussite[i])}</span>
          </li>
        ))}
      </ul>
    )
  } else if (type === 'erreur') {
    const { passages } = contenu as ContenuErreur
    corps = (
      <ol className={`grid gap-[1.1vh] ${passages.length > 5 ? 'grid-cols-2 gap-x-[1.4vw]' : ''}`}>
        {passages.map((p, i) => {
          const k = solution.indexOf(i)
          return (
            <li key={i} className={`flex items-center gap-[1vw] rounded-carte border-2 px-[1vw] py-[0.9vh] ${k >= 0 ? 'entree-fondu border-pMarque bg-pBonne' : 'border-pVoileTrait bg-pVoile'}`} style={k >= 0 ? { animationDelay: `${300 + k * 250}ms` } : undefined}>
              <span className={`${PASTILLE} text-[0.6em]`}>{i + 1}</span>
              <div className="min-w-0 flex-1 leading-tight [overflow-wrap:anywhere]">
                <p data-texte-principal className={`text-[0.62em] ${k >= 0 ? 'font-bold' : ''}`}>{p}</p>
                {k >= 0 && (
                  <p className="mt-[0.3vh] text-[0.58em] font-semibold text-pAccent">
                    <span className="sr-only">Erreur. </span>Correction : {resultats.corrections?.[k]}
                  </p>
                )}
              </div>
              {(k >= 0 || (resultats.marques?.[i] ?? 0) > 0) && (
                <span className={`shrink-0 text-right tabular-nums ${k >= 0 ? 'text-[0.75em] font-bold text-pAccent' : 'text-[0.6em]'}`}>{pourcent(resultats.marques?.[i])}</span>
              )}
            </li>
          )
        })}
      </ol>
    )
  } else if (type === 'ordre') {
    const { etapes } = contenu as ContenuOrdre
    corps = (
      <ol className="flex flex-col gap-[1.1vh]">
        {solution.map((e, i) => (
          <li key={i} className={`entree-fondu flex items-center gap-[1.2vw] ${CARTE} px-[1.2vw] py-[1vh]`} style={{ animationDelay: `${i * 220}ms` }}>
            <span className={`${PASTILLE} text-[0.7em]`}>{i + 1}</span>
            <span data-texte-principal className="min-w-0 flex-1 text-[0.72em] font-semibold leading-tight [overflow-wrap:anywhere]">{etapes[e]}</span>
            <span className="shrink-0 text-right text-[0.75em] font-bold tabular-nums text-pAccent">{pourcent(reussite[i])}</span>
          </li>
        ))}
      </ol>
    )
  } else {
    const { cases, cartes } = contenu as ContenuClasser
    corps = (
      <ul className="grid gap-[1.4vw]" style={colonnes(cases.length)}>
        {cases.map((nom, c) => (
          <li key={c} className={`${CARTE} flex flex-col gap-[1vh] p-[1vw]`}>
            <h2 className="flex items-center gap-[0.6vw] text-[0.75em] leading-tight text-pAccent [overflow-wrap:anywhere]">
              <span className={`${PASTILLE} text-[0.7em]`}>
                <Coche taille={24} className="h-[65%] w-[65%]" />
              </span>
              {nom}
            </h2>
            <ul className="flex flex-col gap-[0.9vh]">
              {cartes.map((carte, i) =>
                solution[i] === c ? (
                  <li key={i} className="entree-fondu flex items-baseline justify-between gap-[0.8vw] text-[0.6em] leading-tight" style={{ animationDelay: `${i * 90}ms` }}>
                    <span className="min-w-0 [overflow-wrap:anywhere]">{carte}</span>
                    <span className="shrink-0 font-bold tabular-nums text-pAccent">{pourcent(reussite[i])}</span>
                  </li>
                ) : null,
              )}
            </ul>
          </li>
        ))}
      </ul>
    )
  }
  return (
    <div className="flex flex-col gap-[2vh]">
      <Resume resultats={resultats} />
      {type === 'erreur' && resultats.nb_reponses > 0 && <p className="-mt-[1.2vh] text-[0.5em]">À droite : la part de la salle qui a marqué ce passage.</p>}
      {type === 'ordre' && resultats.nb_reponses > 0 && <p className="-mt-[1.2vh] text-[0.5em]">À droite : la part de la salle qui a mis cette étape à sa place.</p>}
      {corps}
    </div>
  )
}
