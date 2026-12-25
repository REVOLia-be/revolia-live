// Résumé d'un exercice, réponses comprises : seulement pour le formateur (propositions de l'IA).
import type { ClasserAuteur, ExerciceAuteur, RelierAuteur, TrousAuteur, TypeExercice } from '../../lib/exercices'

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
