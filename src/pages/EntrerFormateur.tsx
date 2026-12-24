import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { estErreurReseau, messageErreur } from '../lib/erreurs'
import { lireLienConnexion } from '../lib/lienConnexion'
import { supabase } from '../lib/supabase'

// Arrivée depuis l'email de connexion. Le lien n'est utilisé qu'au clic sur le bouton : les antivirus
// de messagerie, qui ouvrent les liens avant la personne, ne le grillent pas.
export default function EntrerFormateur() {
  const navigate = useNavigate()
  const [lien] = useState(() => lireLienConnexion(window.location.hash, window.location.origin))
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [perime, setPerime] = useState(!lien.jeton)

  useEffect(() => {
    // Le jeton quitte la barre d'adresse (historique, partage d'écran).
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname)
  }, [])

  async function entrer() {
    setEnvoi(true)
    setErreur(null)
    const { error } = await supabase.auth.verifyOtp({ token_hash: lien.jeton, type: 'email' })
    if (!error) {
      navigate(lien.suite, { replace: true })
      return
    }
    setEnvoi(false)
    // Panne de réseau, trop de demandes ou serveur en panne : le lien peut encore servir.
    const passager = estErreurReseau(error) || error.status === 429 || !error.status || error.status >= 500
    if (passager) setErreur(estErreurReseau(error) ? 'Pas de connexion internet. Vérifie ton réseau puis réessaie.' : messageErreur(error))
    else setPerime(true)
  }

  if (perime) {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-4xl">Ce lien n'est plus valable</h1>
        <p role="alert" className="text-lg">
          Un lien de connexion sert une seule fois et pendant un temps limité. Demandes-en un nouveau : il arrive en général en moins d'une minute.
        </p>
        <Bouton onClick={() => navigate(lien.suite.startsWith('/oauth/') ? lien.suite : '/formateur/connexion', { replace: true })}>
          Recevoir un nouveau lien
        </Bouton>
      </MiseEnPageParticipant>
    )
  }
  return (
    <MiseEnPageParticipant>
      <h1 className="text-4xl">Bienvenue</h1>
      <p className="text-lg">Touche le bouton pour te connecter sur cet appareil.</p>
      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}
      <Bouton disabled={envoi} onClick={() => void entrer()}>
        {envoi ? 'Connexion…' : 'Entrer dans mon espace'}
      </Bouton>
    </MiseEnPageParticipant>
  )
}
