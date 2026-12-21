import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Bouton from '../composants/Bouton'
import LogoMarque from '../composants/LogoMarque'
import { messageErreur } from '../lib/erreurs'
import {
  connexionEnregistree,
  demanderLien,
  horaire,
  jourLong,
  LIBELLES_STATUT,
  lireSuivi,
  lirePageContactAdmin,
  oublierConnexion,
  ouvrirLien,
  participantsPrevus,
  racineSuivi,
  regrouper,
  seDeconnecter,
  type Groupe,
  type OrganismeClient,
  type PageSuivi,
  type SeanceClient,
} from '../lib/suivi'

// Suivi des formations pour les organismes. Toujours au vert REVOLia (classe habillage-suivi, theme.css), au vouvoiement.
// Accès (décision de JF du 20/12/2026) : l'interlocuteur tape son adresse email ; si elle est
// validée, il reçoit un lien valable 15 minutes, utilisable une fois, qui le connecte 30 jours
// sur cet appareil. Pas de mot de passe, pas de lien permanent à transférer.
// Ne montre que des séances confirmées (ou annulées après confirmation) : jamais de montant,
// de facture, de lien de connexion en ligne ni de nom de formateur.

// Adresse de contact affichée dans la mention RGPD (facultative, réglée au déploiement).
const CONTACT = import.meta.env.VITE_SUIVI_CONTACT as string | undefined

function useNePasIndexer() {
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    const ref = document.createElement('meta')
    ref.name = 'referrer'
    ref.content = 'no-referrer'
    document.head.append(meta, ref)
    return () => {
      meta.remove()
      ref.remove()
    }
  }, [])
}

export default function SuiviClient() {
  const [connexion, setConnexion] = useState<string | null>(() => connexionEnregistree())
  const [page, setPage] = useState<PageSuivi | null>(null)
  const [avis, setAvis] = useState<string | null>(null)
  useNePasIndexer()

  useEffect(() => {
    if (!connexion) return
    let actif = true
    lireSuivi(connexion)
      .then((p) => actif && setPage(p))
      .catch((e) => {
        if (!actif) return
        // Connexion expirée ou coupée : on revient au formulaire, avec l'explication.
        oublierConnexion()
        setConnexion(null)
        setAvis(messageErreur(e))
      })
    return () => {
      actif = false
    }
  }, [connexion])

  useEffect(() => {
    document.title =
      page?.organismes.length === 1 ? `Suivi des formations – ${page.organismes[0].nom} – REVOLia` : 'Suivi des formations – REVOLia'
  }, [page])

  if (!connexion) return <DemandeLien avis={avis} />
  if (!page) {
    return (
      <div className="habillage-suivi flex min-h-dvh items-center justify-center bg-fond text-encre">
        <p className="text-lg">Un instant…</p>
      </div>
    )
  }
  return (
    <Document
      page={page}
      onDeconnexion={() => {
        void seDeconnecter(connexion)
        setPage(null)
        setConnexion(null)
        setAvis('Vous êtes déconnecté de cet appareil.')
      }}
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
        <p className="text-lg">
          Le lien est valable 15 minutes et ne fonctionne qu'une fois. Vous ne le voyez pas ? Regardez dans les courriers
          indésirables.
        </p>
        <button type="button" className="self-start text-lg font-semibold text-vert underline" onClick={() => setEnvoye(null)}>
          Utiliser une autre adresse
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
        Indiquez l'adresse email que vous utilisez avec REVOLia. Vous recevrez un lien personnel pour vous connecter, sans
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
          placeholder="prenom.nom@organisme.be"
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
        Votre adresse n'est pas reconnue ? Demandez à REVOLia de l'ajouter comme interlocuteur de vos formations.
      </p>
    </Cadre>
  )
}

// Page ouverte depuis l'email. Le lien n'est utilisé qu'au clic sur le bouton : les antivirus
// de messagerie qui « visitent » les liens ne le consomment pas.
export function ConnexionSuivi() {
  const navigate = useNavigate()
  const [jeton] = useState(() => decodeURIComponent(window.location.hash.replace(/^#/, '')))
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  useNePasIndexer()

  useEffect(() => {
    // Le jeton quitte la barre d'adresse (historique, partage d'écran).
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname)
  }, [])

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
        <h1 className="text-3xl md:text-4xl">Ce lien n'est plus valable</h1>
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

function Cadre({ children }: { children: React.ReactNode }) {
  return (
    <div className="habillage-suivi flex min-h-dvh flex-col bg-fond text-encre">
      <header className="bg-vert">
        <div className="mx-auto w-full max-w-3xl px-5 py-6">
          <LogoMarque variante="clair" className="h-8" />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-4 px-5 py-10">{children}</main>
    </div>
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
  return <Document page={page} apercu={{ peutSeConnecter: page.peut_se_connecter }} />
}

function Document({
  page,
  onDeconnexion,
  apercu,
}: {
  page: PageSuivi
  onDeconnexion?: () => void
  apercu?: { peutSeConnecter: boolean }
}) {
  const maintenant = Date.parse(page.maintenant)
  const seul = page.organismes.length === 1
  const toutes = page.organismes.flatMap((o) => o.seances)
  const aVenirToutes = toutes
    .filter((s) => s.statut === 'confirmee')
    .sort((a, b) => (a.debut ?? '').localeCompare(b.debut ?? ''))
  const prochaine = aVenirToutes[0]
  const nbConfirmees = aVenirToutes.length

  return (
    <div className="habillage-suivi min-h-dvh bg-fond text-encre">
      {apercu && (
        <p role="note" className="bg-soleil px-5 py-3 text-center text-base font-semibold text-encre">
          Aperçu administrateur : voici ce que voit {page.personne || page.email}.
          {!apercu.peutSeConnecter && ' Cette personne ne peut pas se connecter pour l’instant (pas de séance avec page client).'}
        </p>
      )}
      <header className="bg-vert text-blanc">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-5 pb-10 pt-6 md:pb-14">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <LogoMarque variante="clair" className="h-8" />
            {onDeconnexion && (
              <button type="button" className="text-base font-semibold text-blanc underline" onClick={onDeconnexion}>
                Se déconnecter
              </button>
            )}
          </div>
          <p className="mt-8 text-sm font-semibold uppercase tracking-[0.16em] text-blanc">Suivi de vos formations</p>
          <h1 className="text-4xl leading-tight [overflow-wrap:anywhere] md:text-5xl">
            {seul ? page.organismes[0].nom : 'Vos formations avec REVOLia'}
          </h1>
          <p className="text-base text-blanc">
            {nbConfirmees === 0
              ? 'Aucune formation confirmée à venir pour le moment.'
              : nbConfirmees === 1
                ? '1 formation confirmée à venir.'
                : `${nbConfirmees} formations confirmées à venir.`}
            {prochaine && (
              <>
                {' '}
                Prochaine : <b className="font-semibold text-blanc">{jourLong(prochaine.debut)}</b>.
              </>
            )}
          </p>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-5 py-8">
        {page.organismes.map((o) => (
          <BlocOrganisme key={o.nom} organisme={o} maintenant={maintenant} titre={seul ? null : o.nom} />
        ))}

        <footer className="flex flex-col gap-2 border-t border-trait pt-6 text-sm text-gris">
          <p>
            Connecté en tant que <b className="font-semibold text-encre">{page.email}</b>.
          </p>
          {page.mis_a_jour_le && (
            <p>
              Informations mises à jour le{' '}
              {new Date(page.mis_a_jour_le).toLocaleString('fr-BE', {
                day: 'numeric',
                month: 'long',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Europe/Brussels',
              })}
              .
            </p>
          )}
          <p>
            Cette page reprend les informations de planification que REVOLia enregistre pour vos formations (dates,
            horaires, lieux, nombre de participants prévus, référence de commande) et les nom et adresse email de votre
            interlocuteur. Ces données sont conservées 5 ans après la dernière formation, puis supprimées. Pour y accéder,
            les corriger ou les faire supprimer,
            {CONTACT ? (
              <>
                {' '}
                écrivez à{' '}
                <a className="font-semibold text-vert underline" href={`mailto:${CONTACT}`}>
                  {CONTACT}
                </a>
                .
              </>
            ) : (
              ' répondez simplement à un email de REVOLia.'
            )}
          </p>
          <p>REVOLia · formations à l'intelligence artificielle</p>
        </footer>
      </main>
    </div>
  )
}

function BlocOrganisme({ organisme, maintenant, titre }: { organisme: OrganismeClient; maintenant: number; titre: string | null }) {
  const { aVenir, passees } = useMemo(() => {
    const aVenir: SeanceClient[] = []
    const passees: SeanceClient[] = []
    for (const s of organisme.seances) {
      const finEstimee = s.fin ?? s.debut
      if (s.statut === 'realisee' || (s.statut === 'annulee' && finEstimee && Date.parse(finEstimee) < maintenant)) passees.push(s)
      else aVenir.push(s)
    }
    passees.reverse()
    return { aVenir, passees }
  }, [organisme, maintenant])
  const id = `org-${organisme.nom.replace(/\W+/g, '-')}`

  return (
    <div className="flex flex-col gap-8">
      {titre && <h2 className="border-b border-trait pb-2 text-3xl [overflow-wrap:anywhere]">{titre}</h2>}
      <section aria-labelledby={`${id}-a-venir`} className="flex flex-col gap-4">
        <h2 id={`${id}-a-venir`} className="text-2xl">
          À venir
        </h2>
        {aVenir.length === 0 ? (
          <p className="rounded-carte border border-trait bg-blanc p-6 text-lg">
            Dès qu'une formation sera confirmée, elle apparaîtra ici avec sa date, son horaire et son lieu.
          </p>
        ) : (
          regrouper(aVenir).map((g) => <BlocGroupe key={g.cle} groupe={g} />)
        )}
      </section>

      {passees.length > 0 && (
        <section aria-labelledby={`${id}-passees`} className="flex flex-col gap-4">
          <h2 id={`${id}-passees`} className="text-2xl">
            Déjà réalisées
          </h2>
          <ul className="flex flex-col divide-y divide-trait rounded-carte border border-trait bg-blanc">
            {passees.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 py-4">
                <span className="font-semibold">{s.sequence ? `${s.sequence} · ${s.titre}` : s.titre}</span>
                <span className="text-gris">
                  {jourLong(s.debut)} · {LIBELLES_STATUT[s.statut]}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

function BlocGroupe({ groupe }: { groupe: Groupe<SeanceClient> }) {
  if (!groupe.titre) return <CarteSeance seance={groupe.seances[0]} titre={groupe.seances[0].titre} />
  return (
    <div className="flex flex-col gap-3 rounded-carte border border-trait bg-blanc p-4 md:p-5">
      <div>
        <p className="text-sm font-semibold uppercase tracking-[0.12em] text-gris">
          Parcours · {groupe.seances.length} séance{groupe.seances.length > 1 ? 's' : ''} confirmée{groupe.seances.length > 1 ? 's' : ''}
        </p>
        <h3 className="text-2xl [overflow-wrap:anywhere]">{groupe.titre}</h3>
      </div>
      {groupe.seances.map((s, i) => (
        <CarteSeance key={s.id} seance={s} titre={`Séance ${i + 1} · ${s.titre}`} imbriquee />
      ))}
    </div>
  )
}

function CarteSeance({ seance: s, titre, imbriquee = false }: { seance: SeanceClient; titre: string; imbriquee?: boolean }) {
  const annulee = s.statut === 'annulee'
  return (
    <article
      className={`flex flex-col gap-4 rounded-carte border p-5 ${imbriquee ? 'border-trait bg-fond' : 'border-trait bg-blanc'} ${annulee ? 'opacity-80' : ''}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-lg font-semibold">{jourLong(s.debut)}</p>
          <h3 className={`text-xl leading-snug [overflow-wrap:anywhere] ${annulee ? 'line-through' : ''}`}>{titre}</h3>
        </div>
        <Pastille statut={s.statut} />
      </div>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        <Info terme="Horaire" valeur={horaire(s)} />
        <Info terme="Lieu" valeur={s.en_ligne ? 'En ligne (lien envoyé par email)' : (s.lieu ?? 'Lieu à confirmer')} />
        <Info terme="Participants" valeur={participantsPrevus(s.participants_prevus)} />
        {s.numero_po && <Info terme="Bon de commande" valeur={s.numero_po} />}
      </dl>
      {!annulee && s.inscriptions_par === 'client' && (
        <p className="rounded-champ bg-neutre px-4 py-3 text-base">
          <b className="font-semibold">Liste des participants :</b> bientôt, vous pourrez l'encoder directement ici.
        </p>
      )}
      {!annulee && s.inscriptions_par === 'revolia' && (
        <p className="rounded-champ bg-neutre px-4 py-3 text-base">Les inscriptions sont gérées par REVOLia.</p>
      )}
    </article>
  )
}

function Info({ terme, valeur }: { terme: string; valeur: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-sm font-semibold text-gris">{terme}</dt>
      <dd className="text-base [overflow-wrap:anywhere]">{valeur}</dd>
    </div>
  )
}

// Pas de rouge : une annulation est montrée en gris neutre.
function Pastille({ statut }: { statut: SeanceClient['statut'] }) {
  const styles = {
    confirmee: 'bg-reussite text-surReussite',
    realisee: 'bg-encre text-blanc',
    annulee: 'border border-trait bg-blanc text-gris',
  }[statut]
  return <span className={`rounded-pilule px-4 py-1.5 text-sm font-semibold ${styles}`}>{LIBELLES_STATUT[statut]}</span>
}
