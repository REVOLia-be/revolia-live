import Bouton from '../Bouton'
import { TopClassement } from './Classement'
import ZonesEcran from './ZonesEcran'
import type { EtatSession } from '../../lib/session'

interface Props {
  etat: EtatSession
  enCours: boolean
  erreur: string | null
  onRetour: () => void
  onSuivante: () => void
  onBilan: () => void
}

// Classement projeté (mode compétition) : top 5 seulement. Les autres participants ne voient leur rang que sur leur téléphone.
export default function EcranClassement({ etat, enCours, erreur, onRetour, onSuivante, onBilan }: Props) {
  const question = etat.question
  const dernier = !question || question.ordre >= etat.nb_questions
  const top = etat.competition?.top ?? []
  const pied = (
    <div className="flex flex-col gap-[1vh]">
      <Bouton type="button" data-commande="suivant" onClick={dernier ? onBilan : onSuivante} disabled={enCours}>
        {dernier ? 'Voir le bilan' : 'Question suivante'}
      </Bouton>
      <Bouton type="button" variante="secondaire" onClick={onRetour} disabled={enCours}>
        Retour aux résultats
      </Bouton>
    </div>
  )
  return (
    <ZonesEcran code={etat.code} erreur={erreur} pied={pied}>
      <div className="flex shrink-0 items-baseline justify-between gap-[2vw]">
        <h1 className="text-[1.2em] leading-tight">Classement</h1>
        {question && (
          <p className="[font-size:max(0.5em,14px)] font-semibold text-vertClair">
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
