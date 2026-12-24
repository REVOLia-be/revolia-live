import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import { Attente, Cadre, jetonDeLAdresse, useJetonHorsAdresse, useNePasIndexer } from '../composants/suivi/Cadre'
import MesFormations from '../composants/suivi/MesFormations'
import TableauClient from '../composants/suivi/TableauClient'
import { estErreurReseau, messageErreur } from '../lib/erreurs'
import {
  connexionEnregistree,
  demanderLien,
  lireMesFormations,
  lireSuivi,
  lirePageContactAdmin,
  oublierConnexion,
  ouvrirLien,
  racineSuivi,
  seDeconnecter,
  type Espace,
  type PageParticipant,
  type PageSuivi,
} from '../lib/suivi'

// Suivi des formations pour les organismes. Toujours au vert REVOLia (classe habillage-suivi, theme.css), au vouvoiement.
// Accès (décision de JF du 20/12/2026) : l'interlocuteur tape son adresse email ; si elle est
// validée, il reçoit un lien valable 15 minutes, utilisable une fois, qui le connecte 30 jours
// sur cet appareil. Pas de mot de passe, pas de lien permanent à transférer.
// Ne montre que des séances confirmées (ou annulées après confirmation) : jamais de montant,
// de facture, de lien de connexion en ligne ni de nom de formateur. Le tableau de bord : TableauClient.tsx.

// Une même adresse peut aussi être inscrite comme participante : elle a alors deux espaces, voir MesFormations.tsx.

export default function SuiviClient() {
  const voulu = (useLocation().state as { espace?: Espace } | null)?.espace
  const [connexions, setConnexions] = useState<Record<Espace, string | null>>(() => ({
    responsable: connexionEnregistree('responsable'),
    participant: connexionEnregistree('participant'),
  }))
  const [choix, setChoix] = useState<Espace>(voulu ?? 'responsable')
  const [page, setPage] = useState<PageSuivi | null>(null)
  const [formations, setFormations] = useState<PageParticipant | null>(null)
  const [avis, setAvis] = useState<string | null>(null)
  const [panne, setPanne] = useState<string | null>(null)
  const [essai, setEssai] = useState(0)
  useNePasIndexer()

  const espace: Espace | null = connexions[choix] ? choix : connexions.responsable ? 'responsable' : connexions.participant ? 'participant' : null
  const connexion = espace && connexions[espace]

  useEffect(() => {
    if (!espace || !connexion) return
    let actif = true
    setPanne(null)
    const lecture = espace === 'responsable' ? lireSuivi(connexion).then((p) => actif && setPage(p)) : lireMesFormations(connexion).then((f) => actif && setFormations(f))
    lecture.catch((e) => {
      if (!actif) return
      // Sans réseau, la connexion reste bonne : on propose de réessayer.
      if (estErreurReseau(e)) return setPanne(messageErreur(e))
      // Connexion expirée ou coupée : on revient au formulaire, avec l'explication.
      oublierConnexion(espace)
      setConnexions((c) => ({ ...c, [espace]: null }))
      setAvis(messageErreur(e))
    })
    return () => {
      actif = false
    }
  }, [espace, connexion, essai])

  useEffect(() => {
    if (espace === 'participant') return
    document.title =
      page?.organismes.length === 1 ? `Suivi des formations – ${page.organismes[0].nom} – REVOLia` : 'Suivi des formations – REVOLia'
  }, [page, espace])

  function deconnecter() {
    void seDeconnecter()
    setPage(null)
    setFormations(null)
    setConnexions({ responsable: null, participant: null })
    setAvis('Vous êtes déconnecté de cet appareil.')
  }

  if (!espace || !connexion) return <DemandeLien avis={avis} />
  if (espace === 'responsable' ? !page : !formations) {
    return panne ? (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">La page n’a pas pu s’ouvrir</h1>
        <p role="alert" className="text-lg">
          {panne}
        </p>
        <Bouton type="button" className="sm:w-auto sm:self-start" onClick={() => setEssai((n) => n + 1)}>
          Réessayer
        </Bouton>
      </Cadre>
    ) : (
      <Attente />
    )
  }
  if (espace === 'participant') {
    return (
      <MesFormations page={formations!} onDeconnexion={deconnecter} onOrganisme={connexions.responsable ? () => setChoix('responsable') : undefined} />
    )
  }
  return (
    <TableauClient
      page={page!}
      connexion={connexion}
      onDeconnexion={deconnecter}
      onMesFormations={connexions.participant ? () => setChoix('participant') : undefined}
    />
  )
}

// Formulaire : adresse email → lien par email. Réponse identique que l'adresse soit connue ou non.
function DemandeLien({ avis }: { avis: string | null }) {
  const [email, setEmail] = useState('')
  const [envoi, setEnvoi] = useState(false)
  const [envoye, setEnvoye] = useState<string | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  async function valider(e: FormEvent) {
    e.preventDefault()
    setEnvoi(true)
    setErreur(null)
    try {
      setEnvoye(await demanderLien(email.trim()))
    } catch (err) {
      setErreur(messageErreur(err))
    } finally {
      setEnvoi(false)
    }
  }

  if (envoye) {
    return (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">Regardez vos emails</h1>
        <p className="text-lg">{envoye}</p>
        <p className="text-lg [overflow-wrap:anywhere]">
          Adresse saisie : <strong>{email.trim()}</strong>
        </p>
        <p className="text-lg">Le lien est valable 15 minutes et ne fonctionne qu’une fois.</p>
        <p className="text-lg">Rien reçu ? Vérifiez l’orthographe de l’adresse, puis les courriers indésirables.</p>
        <button type="button" className="self-start text-lg font-semibold text-vertFonce underline" onClick={() => setEnvoye(null)}>
          Corriger ou changer d’adresse
        </button>
      </Cadre>
    )
  }
  return (
    <Cadre>
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-gris">Suivi de vos formations</p>
      <h1 className="text-3xl md:text-4xl">Consultez le planning de vos formations avec REVOLia</h1>
      {avis && (
        <p role="status" className="rounded-champ bg-neutre px-4 py-3 text-lg">
          {avis}
        </p>
      )}
      <p className="text-lg">
        Indiquez l’adresse email de votre inscription, ou celle que vous utilisez avec REVOLia. Vous recevrez un lien personnel pour vous connecter, sans
        mot de passe.
      </p>
      <form onSubmit={valider} className="flex flex-col gap-4">
        <label htmlFor="email-suivi" className="text-base font-semibold">
          Votre adresse email
        </label>
        <input
          id="email-suivi"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
          inputMode="email"
          placeholder="prenom.nom@exemple.be"
          className="min-h-[56px] w-full rounded-champ border-2 border-vert bg-blanc px-4 text-xl text-vertFonce placeholder:text-discret"
        />
        {erreur && (
          <p role="alert" className="text-lg font-semibold">
            {erreur}
          </p>
        )}
        <Bouton type="submit" disabled={envoi || !email.trim()} className="sm:w-auto sm:self-start">
          {envoi ? 'Envoi…' : 'Recevoir mon lien'}
        </Bouton>
      </form>
      <p className="text-base text-gris">
        Vous ne recevez rien ? Si vous participez à une formation, vérifiez avec votre organisme l’adresse qu’il a indiquée. Si vous êtes son
        interlocuteur, demandez à REVOLia d’ajouter la vôtre.
      </p>
    </Cadre>
  )
}

// Page ouverte depuis l'email. Le lien n'est utilisé qu'au clic sur le bouton : les antivirus
// de messagerie qui « visitent » les liens ne le consomment pas.
export function ConnexionSuivi() {
  const navigate = useNavigate()
  const [jeton] = useState(jetonDeLAdresse)
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  useNePasIndexer()
  useJetonHorsAdresse()

  async function ouvrir() {
    setEnvoi(true)
    setErreur(null)
    try {
      await ouvrirLien(jeton)
      navigate(racineSuivi(), { replace: true })
    } catch (e) {
      setErreur(messageErreur(e))
      setEnvoi(false)
    }
  }

  if (!jeton || erreur) {
    return (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">Ce lien n’est plus valable</h1>
        <p role="alert" className="text-lg">
          {erreur ?? 'Le lien est incomplet.'} Un lien reçu par email fonctionne une seule fois, pendant 15 minutes.
        </p>
        <Bouton type="button" className="sm:w-auto sm:self-start" onClick={() => navigate(racineSuivi(), { replace: true })}>
          Recevoir un nouveau lien
        </Bouton>
      </Cadre>
    )
  }
  return (
    <Cadre>
      <h1 className="text-3xl md:text-4xl">Bienvenue</h1>
      <p className="text-lg">Vous allez être connecté au suivi de vos formations sur cet appareil pendant 30 jours.</p>
      <Bouton type="button" disabled={envoi} className="sm:w-auto sm:self-start" onClick={() => void ouvrir()}>
        {envoi ? 'Connexion…' : 'Ouvrir mon suivi'}
      </Bouton>
      <p className="text-base text-gris">Sur un ordinateur partagé, pensez à vous déconnecter en partant.</p>
    </Cadre>
  )
}

// Aperçu administrateur (console, « Voir sa page ») : la page exacte d'une personne, en lecture
// seule, sans connexion ni visite comptée. Réservé à l'administration (vérifié par la base).
export function ApercuSuiviAdmin() {
  const { contactId } = useParams()
  const [page, setPage] = useState<(PageSuivi & { peut_se_connecter: boolean }) | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  useNePasIndexer()

  useEffect(() => {
    if (!contactId) return
    lirePageContactAdmin(contactId)
      .then(setPage)
      .catch((e) => setErreur(messageErreur(e)))
  }, [contactId])

  if (!page) {
    return (
      <div className="habillage-suivi flex min-h-dvh items-center justify-center bg-fond px-5 text-encre">
        <p role={erreur ? 'alert' : undefined} className="text-lg">
          {erreur ?? 'Un instant…'}
        </p>
      </div>
    )
  }
  return <TableauClient page={page} apercu={{ peutSeConnecter: page.peut_se_connecter }} />
}
