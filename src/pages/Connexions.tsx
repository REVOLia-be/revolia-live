import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import Carte from '../composants/Carte'
import EspaceFormateur from '../composants/EspaceFormateur'
import MiseEnPageParticipant from '../composants/MiseEnPageParticipant'
import { useFormateur } from '../lib/auth'
import { messageErreur } from '../lib/erreurs'
import { supabase } from '../lib/supabase'

interface Application {
  id: string
  nom: string
  site: string
  accordee_le: string
}

const formatDate = new Intl.DateTimeFormat('fr-BE', { day: 'numeric', month: 'long', year: 'numeric' })

export default function Connexions() {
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
        <Bouton onClick={() => window.location.reload()}>Réessayer</Bouton>
      </MiseEnPageParticipant>
    )
  }
  return (
    <EspaceFormateur rubrique="connexions" estAdmin={formateur.est_admin}>
      <ListeApplications />
    </EspaceFormateur>
  )
}

const ADRESSE_CONNECTEUR = 'https://quiz.revolia.be/mcp'

function AdresseConnecteur() {
  const champ = useRef<HTMLInputElement>(null)
  const [copiee, setCopiee] = useState(false)
  async function copier() {
    try {
      await navigator.clipboard.writeText(ADRESSE_CONNECTEUR)
      setCopiee(true)
      window.setTimeout(() => setCopiee(false), 3000)
    } catch {
      // Copie refusée par le navigateur : l'adresse est sélectionnée, prête à copier à la main.
      champ.current?.select()
    }
  }
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor="adresse-connecteur" className="text-base font-semibold">
        Adresse à copier
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="adresse-connecteur"
          ref={champ}
          readOnly
          value={ADRESSE_CONNECTEUR}
          onFocus={(e) => e.target.select()}
          className="min-h-[56px] min-w-0 flex-1 rounded-champ border border-trait bg-brume px-4 text-base text-vertFonce"
        />
        <Bouton type="button" className="sm:!w-auto" onClick={() => void copier()}>
          {copiee ? 'Adresse copiée' : "Copier l'adresse"}
        </Bouton>
      </div>
    </div>
  )
}

function ListeApplications() {
  const [applications, setApplications] = useState<Application[] | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [aRetirer, setARetirer] = useState<string | null>(null)
  const [enCours, setEnCours] = useState(false)

  const charger = useCallback(async () => {
    try {
      const { data, error } = await supabase.auth.oauth.listGrants()
      if (error) {
        setErreur(messageErreur(error))
        return
      }
      setErreur(null)
      setApplications(
        (data ?? []).map((g) => ({ id: g.client.id, nom: g.client.name, site: g.client.uri, accordee_le: g.granted_at })),
      )
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])

  useEffect(() => {
    void charger()
  }, [charger])

  async function retirer(id: string) {
    setEnCours(true)
    setErreur(null)
    try {
      const { error } = await supabase.auth.oauth.revokeGrant({ clientId: id })
      if (error) setErreur(messageErreur(error))
      else await charger()
    } catch (e) {
      setErreur(messageErreur(e))
    }
    setARetirer(null)
    setEnCours(false)
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6">
      <h1 className="text-4xl">Applications connectées</h1>
      <p className="-mt-4 text-base text-gris">Relie Claude ou ChatGPT à ton espace, pour créer et modifier tes quiz en leur parlant.</p>

      <Carte className="flex flex-col gap-4">
        <h2 className="text-2xl">Connecter une application</h2>
        <AdresseConnecteur />
        <ol className="flex list-decimal flex-col gap-2 pl-6 text-lg">
          <li>Dans les paramètres de Claude ou de ChatGPT, ouvre les connecteurs et ajoute un connecteur personnalisé.</li>
          <li>Colle l'adresse ci-dessus, puis clique sur « Connecter ».</li>
          <li>Une page REVOLia Live s'ouvre : clique sur « Autoriser ».</li>
        </ol>
        <p className="text-base text-gris">Il faut un abonnement payant à Claude ou à ChatGPT. Dans ChatGPT, active d'abord le mode développeur dans les paramètres avancés.</p>
      </Carte>

      <div>
        <h2 className="text-2xl">Applications autorisées</h2>
        <p className="mt-1 text-base text-gris">Retirer l'accès déconnecte l'application tout de suite.</p>
      </div>

      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}
      {applications === null && !erreur && <p className="text-lg">Un instant…</p>}
      {applications && applications.length === 0 && (
        <Carte>
          <p className="text-lg">Aucune application n'est connectée pour l'instant.</p>
        </Carte>
      )}
      {applications?.map((a) => (
        <Carte key={a.id} className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <p className="text-xl font-semibold">{a.nom}</p>
            <p className="text-base">Autorisée le {formatDate.format(new Date(a.accordee_le))}</p>
          </div>
          {aRetirer === a.id ? (
            <div className="flex flex-col gap-2 sm:w-64">
              <p className="text-base">Retirer l'accès à {a.nom} ?</p>
              <Bouton onClick={() => void retirer(a.id)} disabled={enCours}>
                {enCours ? 'Retrait…' : 'Oui, retirer'}
              </Bouton>
              <Bouton variante="secondaire" onClick={() => setARetirer(null)} disabled={enCours}>
                Annuler
              </Bouton>
            </div>
          ) : (
            <Bouton variante="secondaire" className="sm:w-auto" onClick={() => setARetirer(a.id)}>
              Retirer l'accès
            </Bouton>
          )}
        </Carte>
      ))}
    </main>
  )
}
