import { useState } from 'react'
import Bouton from './Bouton'
import MiseEnPageParticipant from './MiseEnPageParticipant'
import { supabase } from '../lib/supabase'

// Connecté avec une adresse qui n'est pas celle d'un formateur : on montre l'adresse utilisée (souvent la cause)
// et on propose d'en essayer une autre.
export default function AccesRefuse({ email }: { email: string }) {
  const [sortie, setSortie] = useState(false)

  async function changerAdresse() {
    setSortie(true)
    await supabase.auth.signOut({ scope: 'local' })
    window.location.assign('/formateur/connexion')
  }

  return (
    <MiseEnPageParticipant>
      <h1 className="text-3xl">Accès refusé</h1>
      {email && (
        <p className="text-lg [overflow-wrap:anywhere]">
          Tu es connecté avec <strong>{email}</strong>.
        </p>
      )}
      <p className="text-lg">Cette adresse n'est pas encore autorisée comme formateur. Tu as reçu une invitation ? Utilise l'adresse à laquelle elle est arrivée. Sinon, demande à JF de t'inviter.</p>
      <Bouton type="button" onClick={() => void changerAdresse()} disabled={sortie}>
        {sortie ? 'Un instant…' : 'Essayer une autre adresse'}
      </Bouton>
    </MiseEnPageParticipant>
  )
}
