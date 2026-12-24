import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import { Attente, Cadre, jetonDeLAdresse, useJetonHorsAdresse, useNePasIndexer } from '../composants/suivi/Cadre'
import JoursFormation from '../composants/suivi/JoursFormation'
import { codeErreur, messageErreur } from '../lib/erreurs'
import {
  confirmerInscription,
  demanderInscription,
  lireInscription,
  racineSuivi,
  relireInscription,
  type DemandeInscription,
  type PageInscription,
} from '../lib/suivi'

// Inscription d'un participant avec le lien commun d'une formation (suivi.revolia.be/inscription/<jeton>).
// Deux temps : ce formulaire, puis une confirmation depuis la boîte mail. Tant que l'adresse n'est pas confirmée,
// personne n'est inscrit et aucun compte n'est ouvert. La réponse ne dit jamais si une adresse est déjà connue.

const CHAMP = 'min-h-[56px] w-full rounded-champ border-2 border-vert bg-blanc px-4 text-lg text-vertFonce'

export default function Inscription() {
  const { jeton = '' } = useParams()
  const [page, setPage] = useState<PageInscription | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [refus, setRefus] = useState<string | null>(null)
  const [saisie, setSaisie] = useState({ prenom: '', nom: '', email: '' })
  const [envoi, setEnvoi] = useState(false)
  const [envoye, setEnvoye] = useState(false)
  useNePasIndexer()

  const charger = useCallback(() => {
    setErreur(null)
    lireInscription(jeton).then(setPage, (e) => (codeErreur(e) === 'P0002' ? setRefus(messageErreur(e)) : setErreur(messageErreur(e))))
  }, [jeton])
  useEffect(charger, [charger])
  useEffect(() => {
    document.title = 'Inscription à une formation – REVOLia'
  }, [])

  async function valider(e: FormEvent) {
    e.preventDefault()
    setEnvoi(true)
    setErreur(null)
    try {
      await demanderInscription({ jeton, ...saisie })
      setEnvoye(true)
    } catch (err) {
      setErreur(messageErreur(err))
    } finally {
      setEnvoi(false)
    }
  }

  if (refus) {
    return (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">Ce lien n’est plus actif</h1>
        <p role="alert" className="text-lg">
          {refus}
        </p>
      </Cadre>
    )
  }
  if (!page) {
    return erreur ? (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">La page n’a pas pu s’ouvrir</h1>
        <p role="alert" className="text-lg">
          {erreur}
        </p>
        <Bouton type="button" className="sm:w-auto sm:self-start" onClick={charger}>
          Réessayer
        </Bouton>
      </Cadre>
    ) : (
      <Attente />
    )
  }
  if (page.etat === 'ferme') {
    return (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">Les inscriptions sont closes</h1>
        <p className="text-lg">Pour toute question, contactez votre organisme de formation.</p>
      </Cadre>
    )
  }
  if (envoye) {
    return (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">Dernière étape : regardez vos emails</h1>
        <p role="status" className="text-lg">
          Un email part vers <b className="font-semibold [overflow-wrap:anywhere]">{saisie.email.trim()}</b>. Cliquez sur « Confirmer mon inscription » dans cet
          email : votre place n’est réservée qu’à ce moment-là.
        </p>
        <p className="text-lg">Le lien est valable 24 heures. Vous ne voyez rien ? Regardez dans les courriers indésirables.</p>
        <button type="button" className="min-h-[44px] self-start text-lg font-semibold text-vertFonce underline" onClick={() => setEnvoye(false)}>
          Corriger mon adresse
        </button>
      </Cadre>
    )
  }
  return (
    <Cadre>
      <h1 className="text-3xl md:text-4xl">Inscription à la formation</h1>
      <JoursFormation formation={page} />
      {page.etat === 'complet' ? (
        <p role="status" className="rounded-champ bg-neutre px-4 py-3 text-lg">
          Cette formation est complète. Contactez votre organisme de formation.
        </p>
      ) : (
        <form onSubmit={valider} className="flex flex-col gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-base font-semibold">
              Prénom
              <input className={CHAMP} required maxLength={80} autoComplete="given-name" value={saisie.prenom} onChange={(e) => setSaisie({ ...saisie, prenom: e.target.value })} />
            </label>
            <label className="flex flex-col gap-1 text-base font-semibold">
              Nom
              <input className={CHAMP} required maxLength={80} autoComplete="family-name" value={saisie.nom} onChange={(e) => setSaisie({ ...saisie, nom: e.target.value })} />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-base font-semibold">
            Votre adresse email
            <input
              className={CHAMP}
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              inputMode="email"
              value={saisie.email}
              onChange={(e) => setSaisie({ ...saisie, email: e.target.value })}
            />
            <span className="text-sm font-normal text-gris">Une adresse que vous êtes seul à consulter : vous y recevrez un email de confirmation.</span>
          </label>
          {erreur && (
            <p role="alert" className="text-lg font-semibold">
              {erreur}
            </p>
          )}
          <Bouton type="submit" disabled={envoi} className="sm:w-auto sm:self-start">
            {envoi ? 'Envoi…' : 'M’inscrire'}
          </Bouton>
          <p className="text-sm text-gris">
            Votre nom, votre prénom et votre adresse email sont transmis à {page.organisme}, qui organise la formation, et à REVOLia, qui l’anime. Ils servent
            uniquement à l’organisation de la formation, sont effacés 12 mois après la dernière séance et ne sont jamais utilisés pour de la publicité.
          </p>
        </form>
      )}
    </Cadre>
  )
}

// Page ouverte depuis l'email. Rien n'est confirmé avant le clic : les antivirus de messagerie qui « visitent » les liens
// n'inscrivent personne, et la personne relit le nom écrit dans le formulaire.
export function ConfirmationInscription() {
  const navigate = useNavigate()
  const [jeton] = useState(jetonDeLAdresse)
  const [demande, setDemande] = useState<DemandeInscription | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [refus, setRefus] = useState<string | null>(jeton ? null : 'Le lien est incomplet.')
  const [envoi, setEnvoi] = useState(false)
  const [fait, setFait] = useState<'connecte' | 'partagee' | null>(null)
  useNePasIndexer()
  useJetonHorsAdresse()

  const echec = (e: unknown) => (['P0002', '22023'].includes(codeErreur(e) ?? '') ? setRefus(messageErreur(e)) : setErreur(messageErreur(e)))
  const charger = useCallback(() => {
    if (!jeton) return
    setErreur(null)
    relireInscription(jeton).then(setDemande, echec)
  }, [jeton])
  useEffect(charger, [charger])
  useEffect(() => {
    document.title = 'Confirmer mon inscription – REVOLia'
  }, [])

  async function confirmer() {
    setEnvoi(true)
    setErreur(null)
    try {
      setFait((await confirmerInscription(jeton)) ? 'connecte' : 'partagee')
    } catch (e) {
      echec(e)
    } finally {
      setEnvoi(false)
    }
  }

  if (refus) {
    return (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">Impossible de confirmer</h1>
        <p role="alert" className="text-lg">
          {refus}
        </p>
        <p className="text-lg">Vous aviez déjà confirmé ? Votre inscription est enregistrée : retrouvez-la avec votre adresse email.</p>
        <Bouton type="button" className="sm:w-auto sm:self-start" onClick={() => navigate(racineSuivi(), { replace: true })}>
          Voir mes formations
        </Bouton>
      </Cadre>
    )
  }
  if (!demande) {
    return erreur ? (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">La page n’a pas pu s’ouvrir</h1>
        <p role="alert" className="text-lg">
          {erreur}
        </p>
        <Bouton type="button" className="sm:w-auto sm:self-start" onClick={charger}>
          Réessayer
        </Bouton>
      </Cadre>
    ) : (
      <Attente />
    )
  }
  if (fait) {
    return (
      <Cadre>
        <h1 className="text-3xl md:text-4xl">Votre inscription est confirmée</h1>
        <JoursFormation formation={demande} />
        {fait === 'connecte' ? (
          <>
            <p className="text-lg">Retrouvez les dates, les horaires et les lieux dans « Mes formations ». Vous restez connecté 30 jours sur cet appareil.</p>
            <Bouton type="button" className="sm:w-auto sm:self-start" onClick={() => navigate(racineSuivi(), { replace: true, state: { espace: 'participant' } })}>
              Voir mes formations
            </Bouton>
            <p className="text-base text-gris">Sur un ordinateur partagé, pensez à vous déconnecter en partant.</p>
          </>
        ) : (
          <p className="text-lg">
            Notez bien les dates. Cette adresse email sert déjà à une autre personne : la page « Mes formations » reste la sienne. Pour avoir la vôtre, demandez à
            votre organisme de formation d’indiquer une adresse personnelle.
          </p>
        )}
      </Cadre>
    )
  }
  return (
    <Cadre>
      <h1 className="text-3xl md:text-4xl">Confirmez votre inscription</h1>
      <JoursFormation formation={demande} />
      <p className="text-lg [overflow-wrap:anywhere]">
        Inscription au nom de{' '}
        <b className="font-semibold">
          {demande.prenom} {demande.nom}
        </b>{' '}
        ({demande.email}).
      </p>
      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}
      <Bouton type="button" disabled={envoi} className="sm:w-auto sm:self-start" onClick={() => void confirmer()}>
        {envoi ? 'Confirmation…' : 'Confirmer mon inscription'}
      </Bouton>
      <p className="text-base text-gris">Ce n’est pas vous, ou le nom est faux ? Fermez cette page : sans confirmation, personne n’est inscrit.</p>
    </Cadre>
  )
}
