import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import EspaceFormateur from '../composants/EspaceFormateur'
import FormulaireProfil from '../composants/FormulaireProfil'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import Interrupteur from '../composants/admin/Interrupteur'
import { Avis, BOUTON } from '../composants/suivi/Elements'
import { afficherAccueil, lireAccueil, type Accueil } from '../lib/accueil'
import { useFormateur } from '../lib/auth'
import { messageErreur } from '../lib/erreurs'

// « Préférences » : ce que chaque formateur règle pour lui-même. Volontairement court.

export default function Preferences() {
  const formateur = useFormateur()

  if (formateur.statut === 'chargement') {
    return (
      <MiseEnPageParticipant>
        <p className="text-lg">Un instant…</p>
      </MiseEnPageParticipant>
    )
  }
  if (formateur.statut === 'deconnecte') return <Navigate to="/formateur/connexion" replace />
  if (formateur.statut === 'non_autorise') return <Navigate to="/formateur" replace /> // « Mes présentations » explique quoi faire
  if (formateur.statut === 'erreur') {
    return (
      <MiseEnPageParticipant>
        <h1 className="text-3xl">Impossible de charger ton espace</h1>
        <p className="text-lg">{messageErreur(formateur.erreur)}</p>
        <Bouton onClick={() => window.location.reload()}>Réessayer</Bouton>
      </MiseEnPageParticipant>
    )
  }
  return (
    <EspaceFormateur rubrique="preferences" estAdmin={formateur.est_admin}>
      <Reglages />
    </EspaceFormateur>
  )
}

function Reglages() {
  const [accueil, setAccueil] = useState<Accueil | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [nomEnregistre, setNomEnregistre] = useState(false)

  const charger = useCallback(async () => {
    try {
      setAccueil(await lireAccueil())
      setErreur(null)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])
  useEffect(() => {
    void charger()
  }, [charger])

  async function afficher(oui: boolean) {
    setOccupe(true)
    setErreur(null)
    try {
      await afficherAccueil(oui)
      setAccueil((a) => a && { ...a, masque: !oui })
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-3xl">Préférences</h1>
        <p className="mt-1 text-base text-gris">Ton nom et l’affichage de ton espace.</p>
      </div>
      {erreur && <Avis erreur>{erreur}</Avis>}
      {!accueil &&
        (erreur ? (
          <button type="button" className={`${BOUTON} self-start`} onClick={() => void charger()}>
            Réessayer
          </button>
        ) : (
          <p className="text-lg">Un instant…</p>
        ))}
      {accueil && (
        <>
          <Carte className="flex flex-col gap-4">
            <h2 className="text-xl">Ton profil</h2>
            <FormulaireProfil
              accueil={accueil}
              bouton="Enregistrer"
              onFait={() => {
                setNomEnregistre(true)
                void charger()
              }}
            />
            <p role="status" className={nomEnregistre ? 'text-base font-semibold' : 'sr-only'}>
              {nomEnregistre && 'Ton nom est enregistré.'}
            </p>
          </Carte>
          <Carte className="flex flex-col gap-2">
            <h2 className="text-xl">Menu</h2>
            <Interrupteur
              actif={!accueil.masque}
              disabled={occupe}
              libelle="Afficher « Bien démarrer »"
              aide="Les étapes jusqu’à ta première session. Celles que tu as faites restent cochées."
              onChange={(oui) => void afficher(oui)}
            />
            {!accueil.masque && (
              <Link to="/formateur/bien-demarrer" className="inline-flex min-h-[44px] items-center self-start text-base font-semibold text-vertFonce underline underline-offset-4">
                Ouvrir « Bien démarrer »
              </Link>
            )}
          </Carte>
        </>
      )}
    </main>
  )
}
