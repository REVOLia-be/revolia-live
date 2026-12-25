import { TopClassement } from './Classement'
import ZonesEcran from './ZonesEcran'
import type { EtatSession } from '../../lib/session'

interface Props {
  etat: EtatSession
}

// Classement projeté (mode compétition) : les premières places seulement (5, ou 3 sous dix participants). Les autres participants ne voient leur rang que sur leur téléphone.
export default function EcranClassement({ etat }: Props) {
  const question = etat.question
  const top = etat.competition?.top ?? []
  return (
    <ZonesEcran code={etat.code}>
      <div className="flex shrink-0 items-baseline justify-between gap-[2vw]">
        <h1 className="text-[1.2em] leading-tight">Classement</h1>
        {question && (
          <p className="[font-size:max(0.5em,14px)] font-semibold text-pAccent">
            Après la question {question.ordre} sur {etat.nb_questions}
          </p>
        )}
      </div>
      {top.length > 0 ? (
        <TopClassement key={question?.id} top={top} />
      ) : (
        <p className="my-auto text-[0.8em]">Le classement apparaîtra dès que des points auront été gagnés.</p>
      )}
    </ZonesEcran>
  )
}
