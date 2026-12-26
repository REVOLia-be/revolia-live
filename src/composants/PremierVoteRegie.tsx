// Régie, pendant la discussion d'un QCM à deux votes : le premier résultat aide à choisir la suite.
// Ici seulement : jamais projeté, jamais envoyé aux téléphones.
import { lettre, type EtatSession } from '../lib/session'

function conseil(taux: number | null): string {
  if (taux === null) return "Personne n'a encore voté. Relance le vote quand la salle est prête."
  if (taux < 35) return 'Peu de bonnes réponses : donne un indice avant de relancer le vote.'
  if (taux <= 70) return 'Les avis se partagent : la discussion va être utile.'
  return 'La plupart ont trouvé : tu peux montrer les résultats sans revoter.'
}

export default function PremierVoteRegie({ etat }: { etat: EtatSession }) {
  const vote = etat.premier_vote
  if (etat.etat !== 'question' || etat.question?.phase !== 'discussion' || !vote) return null
  const total = vote.repartition.reduce((a, b) => a + b, 0)
  return (
    <div className="mt-3 rounded-champ border border-trait p-3">
      <p className="text-sm font-semibold text-gris">Premier vote, visible par toi seul</p>
      {total > 0 && (
        <>
          <ul className="mt-2 flex flex-col gap-1.5">
            {vote.repartition.map((n, i) => {
              const bonne = i === vote.bonne_reponse
              return (
                <li key={i} className="flex items-center gap-2 text-base">
                  <span className={`w-5 shrink-0 ${bonne ? 'font-bold' : ''}`}>{lettre(i)}</span>
                  <span aria-hidden className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-pilule bg-trait">
                    <span className={`block h-full rounded-pilule ${bonne ? 'bg-reussite' : 'bg-vert'}`} style={{ width: `${(n / total) * 100}%` }} />
                  </span>
                  <span className="w-6 shrink-0 text-right font-semibold tabular-nums">{n}</span>
                  <span className="w-14 shrink-0 text-sm font-semibold text-reussite">{bonne ? 'Bonne' : ''}</span>
                </li>
              )
            })}
          </ul>
          <p className="mt-2 text-sm text-gris">
            {vote.taux} % de bonnes réponses · {vote.nb_certains} sans aucun doute
          </p>
        </>
      )}
      <p role="status" className="mt-2 text-base font-semibold">{conseil(vote.taux)}</p>
    </div>
  )
}
