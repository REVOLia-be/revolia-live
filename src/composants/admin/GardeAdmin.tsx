import type { ReactNode } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useFormateur } from '../../lib/auth'
import { messageErreur } from '../../lib/erreurs'
import Bouton from '../Bouton'
import MiseEnPageParticipant from '../MiseEnPageParticipant'

// Pages réservées à l'administration : montre l'écran voulu, ou explique pourquoi il est fermé.
// (La base refuse de toute façon : ceci n'est qu'un accueil correct.)
export default function GardeAdmin({ children }: { children: (moi: string) => ReactNode }) {
  const formateur = useFormateur()

  if (formateur.statut === 'chargement') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'deconnecte') return <Navigate to="/formateur/connexion" replace />
  if (formateur.statut === 'non_autorise') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Accès refusé</h1>
        <p className="text-lg">Ce compte n'est pas encore autorisé comme formateur.</p>
        <p className="text-lg">Demande à JF de t'ajouter, puis reconnecte-toi.</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'erreur') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Impossible de charger ton espace</h1>
        <p className="text-lg">{messageErreur(formateur.erreur)}</p>
        <Bouton type="button" onClick={() => window.location.reload()}>
          Réessayer
        </Bouton>
      </MiseEnPageParticipant>
    )
  }
  if (!formateur.est_admin) {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Administration</h1>
        <p className="text-lg">Cette page est réservée aux administrateurs.</p>
        <Link to="/formateur" className="text-lg font-semibold text-vert underline">
          ← Mes quiz
        </Link>
      </MiseEnPageParticipant>
    )
  }
  return <>{children(formateur.id)}</>
}
