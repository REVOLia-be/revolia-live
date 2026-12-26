// Exercices sur le téléphone du participant : phrases à trous, relier, classer, chasse à l'erreur, ordre, estimation.
// Tout se fait au toucher (ou au clavier) ; glisser est un plus. « Valider » attend que tout soit placé ;
// si le temps se termine avant, ce qui est déjà placé part quand même (onBrouillon).
import { useState } from 'react'
import BarreValidation from '../BarreValidation'
import Bouton from '../Bouton'
import { estExercice, type ContenuClasser, type ContenuErreur, type ContenuEstimer, type ContenuOrdre, type ContenuRelier, type ContenuTrous, type ReponseExercice } from '../../lib/exercices'
import type { QuestionCourante } from '../../lib/session'
import SaisieTrous from './SaisieTrous'
import SaisieRelier from './SaisieRelier'
import SaisieClasser from './SaisieClasser'
import SaisieErreur from './SaisieErreur'
import SaisieOrdre from './SaisieOrdre'
import SaisieEstimer from './SaisieEstimer'

export interface PropsSaisie<C> {
  contenu: C
  valeur: ReponseExercice
  bloque: boolean
  /** Nouvelle réponse, et la phrase à lire à voix haute par un lecteur d'écran. */
  onChange: (valeur: ReponseExercice, annonce: string) => void
}

export default function SaisieExercice({
  question,
  bloque,
  onValider,
  onBrouillon,
}: {
  question: QuestionCourante
  bloque: boolean
  onValider: (reponse: ReponseExercice) => Promise<boolean> | void
  onBrouillon: (reponse: ReponseExercice) => void
}) {
  const type = question.type
  const contenu = question.exercice
  const nombre = !contenu ? 0 : type === 'trous' ? (contenu as ContenuTrous).segments.length - 1 : type === 'relier' ? (contenu as ContenuRelier).gauche.length : type === 'erreur' ? (contenu as ContenuErreur).nb : type === 'ordre' ? (contenu as ContenuOrdre).etapes.length : type === 'estimer' ? 1 : (contenu as ContenuClasser).cartes.length
  const [valeur, setValeur] = useState<ReponseExercice>(() =>
    // Ordre : la liste mélangée est déjà complète, on la réarrange. Elle ne part seule que si elle a été touchée (onBrouillon).
    type === 'ordre' ? Array.from({ length: nombre }, (_, i) => i) : Array<number | null>(nombre).fill(null),
  )
  const [annonce, setAnnonce] = useState('')
  const [envoye, setEnvoye] = useState(false) // pas de double envoi
  if (!contenu || !estExercice(type)) return null

  const places = valeur.filter((v) => v !== null).length
  const complet = places === nombre
  const fige = bloque || envoye

  function changer(suivante: ReponseExercice, texte: string) {
    setValeur(suivante)
    setAnnonce(texte)
    onBrouillon(suivante.some((v) => v !== null) ? suivante : [])
  }
  async function valider() {
    if (!complet || fige) return
    setEnvoye(true)
    if ((await onValider(valeur)) === false) setEnvoye(false)
  }

  const props = { valeur, bloque: fige, onChange: changer }
  return (
    <>
      {type === 'trous' && <SaisieTrous contenu={contenu as ContenuTrous} {...props} />}
      {type === 'relier' && <SaisieRelier contenu={contenu as ContenuRelier} {...props} />}
      {type === 'classer' && <SaisieClasser contenu={contenu as ContenuClasser} {...props} />}
      {type === 'erreur' && <SaisieErreur contenu={contenu as ContenuErreur} {...props} />}
      {type === 'ordre' && <SaisieOrdre contenu={contenu as ContenuOrdre} {...props} />}
      {type === 'estimer' && <SaisieEstimer contenu={contenu as ContenuEstimer} {...props} />}
      <p aria-live="polite" className="sr-only">{annonce}</p>
      <BarreValidation>
        {type !== 'ordre' && type !== 'estimer' && (
          <p className="mb-2 text-center text-base font-semibold text-discret">
            {places} / {nombre} {type === 'relier' ? 'relié' : type === 'classer' ? 'rangée' : type === 'erreur' ? 'marquée' : 'placé'}
            {places > 1 ? 's' : ''}
          </p>
        )}
        <Bouton type="button" onClick={valider} disabled={!complet || fige}>
          Valider
        </Bouton>
      </BarreValidation>
    </>
  )
}
