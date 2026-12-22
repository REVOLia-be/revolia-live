import Bouton from '../composants/Bouton'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'

// Affichée à la place d'une page qui n'a pas pu s'afficher (jamais de message technique).
export default function ErreurInattendue() {
  return (
    <MiseEnPageParticipant>
      <h1 className="text-3xl">Cette page n’a pas pu s’afficher</h1>
      <p className="text-lg">Un rechargement suffit souvent. Ce qui était enregistré n’est pas perdu.</p>
      <Bouton type="button" onClick={() => window.location.reload()}>
        Recharger la page
      </Bouton>
    </MiseEnPageParticipant>
  )
}
