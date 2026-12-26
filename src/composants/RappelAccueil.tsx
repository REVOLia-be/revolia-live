import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { lireAccueil, NOMBRE_ETAPES, nombreFaites } from '../lib/accueil'

// Rappel discret en haut de « Mes présentations », pour une personne invitée qui n'a pas fini ses premiers pas.
// Simple raccourci : si la lecture échoue, il ne s'affiche pas.
export default function RappelAccueil() {
  const [faites, setFaites] = useState<number | null>(null)

  useEffect(() => {
    let actif = true
    lireAccueil()
      .then((a) => actif && a.invite && !a.masque && setFaites(nombreFaites(a.etapes)))
      .catch(() => undefined)
    return () => {
      actif = false
    }
  }, [])

  if (faites === null || faites >= NOMBRE_ETAPES) return null
  return (
    <p className="flex flex-wrap items-center gap-x-3 rounded-champ border border-trait bg-blanc px-5 py-1 text-base">
      <span className="text-gris">
        Bien démarrer : {faites} étape{faites > 1 ? 's' : ''} sur {NOMBRE_ETAPES}
      </span>
      <Link to="/formateur/bien-demarrer" className="inline-flex min-h-[44px] items-center font-semibold underline underline-offset-4">
        Continuer
      </Link>
    </p>
  )
}
