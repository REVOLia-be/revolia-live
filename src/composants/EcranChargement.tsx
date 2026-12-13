import Mascotte from './Mascotte'
import MiseEnPageParticipant from './MiseEnPageParticipant'
import { useTexte } from '../lib/adresse'

// Chargement initial du téléphone : structure calme, un seul message, aucun chiffre (ni participants ni résultat)
// tant que le serveur n'a pas répondu.
export default function EcranChargement() {
  const t = useTexte()
  return (
    <MiseEnPageParticipant>
      <div role="status" aria-busy="true" className="flex flex-col items-start gap-4">
        <Mascotte etat="attente" taille={120} />
        <p className="font-titre text-2xl !font-extrabold leading-tight">{t('On te connecte à la salle…', 'On vous connecte à la salle…')}</p>
        <p className="text-lg text-discret">{t('Ça ne prend que quelques secondes.', 'Cela ne prend que quelques secondes.')}</p>
      </div>
    </MiseEnPageParticipant>
  )
}
