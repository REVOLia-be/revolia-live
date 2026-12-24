import { Link } from 'react-router-dom'
import { reprises } from '../lib/modeAnimation'

/** Les deux façons de reprendre une session en cours. La seconde s'ouvre dans sa propre fenêtre, pour garder la première. */
export default function LiensReprise({ sessionId, classePrincipale, classeSecondaire }: { sessionId: string; classePrincipale: string; classeSecondaire: string }) {
  const [premiere, seconde] = reprises(sessionId)
  return (
    <>
      <Link to={premiere.adresse} className={classePrincipale}>
        {premiere.libelle}
      </Link>
      <a href={seconde.adresse} target={seconde.fenetre} className={classeSecondaire}>
        {seconde.libelle}
      </a>
    </>
  )
}
