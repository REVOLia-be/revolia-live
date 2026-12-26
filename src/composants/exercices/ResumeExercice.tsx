// Résumé d'un exercice, réponses comprises : seulement pour le formateur (propositions de l'IA).
import type { ClasserAuteur, ErreurAuteur, EstimerAuteur, ExerciceAuteur, OrdreAuteur, RelierAuteur, TrousAuteur, TypeExercice } from '../../lib/exercices'
import { avecUnite, formaterNombre } from '../../lib/exercices'

export default function ResumeExercice({ type, exercice }: { type: TypeExercice; exercice: ExerciceAuteur }) {
  if (type === 'trous') {
    const { texte, intrus } = exercice as TrousAuteur
    return (
      <div className="text-lg">
        <p className="whitespace-pre-line">{texte.split(/(\[[^[\]]+\])/).map((m, i) => (m.startsWith('[') ? <strong key={i} className="underline">{m.slice(1, -1)}</strong> : m))}</p>
        {intrus.length > 0 && <p className="text-base">Mots en trop : {intrus.join(', ')}</p>}
      </div>
    )
  }
  if (type === 'erreur') {
    const { source, passages } = exercice as ErreurAuteur
    return (
      <div className="flex flex-col gap-2 text-lg">
        {source && <p className="whitespace-pre-line text-base">Notes de départ : {source}</p>}
        <ol className="list-inside list-decimal">
          {passages.map((p, i) => (
            <li key={i}>
              {p.erreur ? <strong className="underline">{p.texte}</strong> : p.texte}
              {p.erreur && <span className="block text-base">Correction : {p.correction}</span>}
            </li>
          ))}
        </ol>
      </div>
    )
  }
  if (type === 'ordre') {
    return (
      <ol className="list-inside list-decimal text-lg">
        {(exercice as OrdreAuteur).etapes.map((e, i) => (
          <li key={i}>{e}</li>
        ))}
      </ol>
    )
  }
  if (type === 'estimer') {
    const { valeur, min, max, unite, marge } = exercice as EstimerAuteur
    return (
      <p className="text-lg">
        Bonne réponse : <strong>{avecUnite(valeur ?? 0, unite)}</strong>, à {formaterNombre(marge ?? 0)} près. Échelle de {formaterNombre(min ?? 0)} à {formaterNombre(max ?? 0)}.
      </p>
    )
  }
  const lignes =
    type === 'relier'
      ? (exercice as RelierAuteur).paires.map((p) => [p.gauche, p.droite])
      : (exercice as ClasserAuteur).cartes.map((c) => [c.texte, (exercice as ClasserAuteur).cases[c.case]])
  return (
    <ul className="list-inside list-disc text-lg">
      {lignes.map(([a, b], i) => (
        <li key={i}>
          {a} : <strong>{b}</strong>
        </li>
      ))}
    </ul>
  )
}
