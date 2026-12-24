import { useState, type FormEvent } from 'react'
import { messageErreur } from '../../lib/erreurs'
import {
  ajouterContact,
  chercherContacts,
  contactsActifs,
  FicheExistante,
  jourCourt,
  reglerContact,
  retirerContact,
  seanceAnnulee,
  type BilanContact,
  type ContactAdmin,
  type FicheContact,
  type OrganismeAdmin,
  type SeanceAdmin,
} from '../../lib/suivi'
import Bouton from '../Bouton'

// Contacts suivi ajoutés ou retirés depuis la console : l'application écrit dans Notion
// (nouvelle fiche « Contacts » et champ « Contact suivi »), puis relit la copie.

const BOUTON_TEXTE = 'min-h-[44px] px-2 text-base font-semibold text-vert underline disabled:opacity-60'
const CHAMP = 'min-h-[56px] w-full rounded-champ border-2 border-vert bg-blanc px-4 text-lg text-vertFonce'

const seancesTexte = (n: number) => `${n} séance${n > 1 ? 's' : ''}`

export function phraseBilan(b: BilanContact, ajout: boolean): string {
  let t = ''
  if (b.creee) t += `Fiche de ${b.fiche.nom} créée dans Notion. `
  if (b.reussies.length > 0) {
    t += ajout
      ? `${b.fiche.nom} est contact suivi de ${seancesTexte(b.reussies.length)}.`
      : `${b.fiche.nom} n’est plus contact suivi de cette séance.`
  }
  if (b.echecs.length > 0) t += ` Pas enregistré pour : ${b.echecs.map((e) => `${e.titre} (${e.raison})`).join(', ')}. Recommence pour ces séances.`
  return t.trim()
}

// Ce que l'ajout peut déclencher pour une séance déjà confirmée.
function consequence(o: OrganismeAdmin): string {
  if (o.mode_email === 'automatique') return 'Un email de confirmation ou de rappel peut partir automatiquement.'
  if (o.mode_email === 'a_valider') return 'Si un email est préparé, il attendra ta validation.'
  return 'Aucun email ne partira.'
}

type Etape = { type: 'recherche' } | { type: 'nouvelle' } | { type: 'choisie'; fiche: FicheContact }

export default function AjouterContact({
  organisme: o,
  occupe: blocOccupe,
  apres,
  seanceDepart,
  remplace,
  onFermer,
}: {
  organisme: OrganismeAdmin
  occupe: boolean
  /** `suite` : phrase à ajouter au résumé. */
  apres: (b: BilanContact, suite?: string) => Promise<void>
  /** On vient de cette séance : le formulaire est déjà ouvert, et elle seule est cochée. */
  seanceDepart?: string
  /** Personne à remplacer : ses séances à venir sont cochées, et son accès est coupé une fois le remplaçant enregistré. */
  remplace?: { contact: ContactAdmin; ailleurs: string[] }
  onFermer?: () => void
}) {
  const possibles = o.seances.filter((s) => !seanceAnnulee(s))
  const [ouvert, setOuvert] = useState(Boolean(seanceDepart || remplace))
  const [etape, setEtape] = useState<Etape>({ type: 'recherche' })
  const [saisie, setSaisie] = useState('')
  const [fiches, setFiches] = useState<FicheContact[] | null>(null)
  const [cherche, setCherche] = useState(false)
  const [personne, setPersonne] = useState({ prenom: '', nom: '', email: '' })
  const sansContact = () => possibles.filter((s) => contactsActifs(o, s).length === 0).map((s) => s.id)
  const [cochees, setCochees] = useState<string[]>(() =>
    remplace
      ? possibles.filter((s) => s.contacts.some((c) => c.id === remplace.contact.id)).map((s) => s.id)
      : seanceDepart
        ? possibles.filter((s) => s.id === seanceDepart).map((s) => s.id)
        : sansContact(),
  )
  const [envoi, setEnvoi] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const occupe = blocOccupe || envoi
  const ancien = remplace?.contact
  const adresse = (etape.type === 'choisie' ? (etape.fiche.email ?? '') : personne.email).trim().toLowerCase()

  function fermer() {
    setOuvert(false)
    onFermer?.()
  }

  function ouvrir() {
    setEtape({ type: 'recherche' })
    setSaisie('')
    setFiches(null)
    setPersonne({ prenom: '', nom: '', email: '' })
    setCochees(sansContact())
    setMessage(null)
    setOuvert(true)
  }

  async function chercher(e: FormEvent) {
    e.preventDefault()
    setCherche(true)
    setMessage(null)
    try {
      setFiches(await chercherContacts(saisie))
    } catch (err) {
      setFiches(null)
      setMessage(messageErreur(err))
    } finally {
      setCherche(false)
    }
  }

  // Ce qui a été tapé dans la recherche sert de point de départ à la nouvelle fiche.
  function nouvelle() {
    const mots = saisie.trim().split(/\s+/)
    setPersonne(
      saisie.includes('@') ? { prenom: '', nom: '', email: saisie.trim() } : { prenom: mots[0] ?? '', nom: mots.slice(1).join(' '), email: '' },
    )
    setMessage(null)
    setEtape({ type: 'nouvelle' })
  }

  async function valider(e: FormEvent) {
    e.preventDefault()
    if (etape.type === 'recherche') return
    if (ancien && adresse === ancien.email) {
      setMessage(`C’est l’adresse de ${ancien.nom}. Indique celle de la personne qui prend la suite.`)
      return
    }
    setMessage(null)
    setEnvoi(true)
    try {
      const bilan = await ajouterContact(o.id, cochees, etape.type === 'choisie' ? { notion_id: etape.fiche.notion_id } : personne)
      // L'ancien contact est coupé seulement quand le nouveau est en place partout, et avant de préparer les emails.
      let suite: string | undefined
      if (ancien && bilan.echecs.length === 0 && !ancien.acces_coupe) {
        try {
          await reglerContact(ancien.id, false)
          suite = `L’accès de ${ancien.nom} est coupé.`
        } catch {
          suite = `Attention : l’accès de ${ancien.nom} n’a pas pu être coupé. Choisis « Couper l’accès » dans la liste.`
        }
      }
      await apres(bilan, suite)
      if (bilan.echecs.length > 0) {
        // La fiche existe maintenant : on la garde pour recommencer sans créer de doublon.
        setEtape({ type: 'choisie', fiche: bilan.fiche })
        setMessage(`Tout n’a pas été enregistré. ${ancien && !ancien.acces_coupe ? `${ancien.nom} garde son accès pour l’instant. ` : ''}Recommence dans un instant.`)
      } else fermer()
    } catch (err) {
      if (err instanceof FicheExistante) setEtape({ type: 'choisie', fiche: err.fiche })
      setMessage(messageErreur(err))
    } finally {
      setEnvoi(false)
    }
  }

  if (possibles.length === 0) return null
  if (!ouvert) {
    return (
      <div>
        <Bouton type="button" variante="secondaire" className="sm:w-auto" disabled={occupe} onClick={ouvrir}>
          Ajouter un contact
        </Bouton>
      </div>
    )
  }

  const confirmees = possibles.filter((s) => cochees.includes(s.id) && s.statut_client === 'confirmee').length
  const coupe = o.contacts.some((c) => c.acces_coupe && c.email === adresse)
  const titre = ancien ? `Remplacer ${ancien.nom}` : 'Ajouter un contact'
  const nom = etape.type === 'choisie' ? etape.fiche.nom : `${personne.prenom} ${personne.nom}`.trim() || 'Cette personne'

  return (
    <section aria-label={`${titre}, ${o.nom}`} className="flex flex-col gap-4 rounded-champ border-2 border-vert p-4">
      <div className="flex items-center justify-between gap-4">
        <h3 className="text-xl [overflow-wrap:anywhere]">{titre}</h3>
        <button type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={fermer}>
          Fermer
        </button>
      </div>

      {etape.type === 'recherche' && (
        <>
          {ancien && <p className="text-base">Qui prend la suite ? Les participants déjà encodés et les séances restent en place.</p>}
          <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={(e) => void chercher(e)}>
            <label className="flex flex-1 flex-col gap-1">
              <span className="text-base font-semibold">Nom ou email</span>
              <input className={CHAMP} value={saisie} onChange={(e) => setSaisie(e.target.value)} maxLength={200} autoFocus autoComplete="off" />
            </label>
            <Bouton type="submit" className="sm:w-auto" disabled={cherche || saisie.trim().length < 2}>
              {cherche ? 'Recherche…' : 'Chercher dans Notion'}
            </Bouton>
          </form>
          {fiches && fiches.length === 0 && <p className="text-base">Aucune fiche trouvée dans Notion.</p>}
          {fiches && fiches.length > 0 && (
            <ul className="flex flex-col divide-y divide-trait rounded-champ border border-trait">
              {fiches.map((f) => (
                <li key={f.notion_id} className="flex flex-wrap items-center justify-between gap-x-4 px-4 py-2">
                  <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                    <span className="font-semibold">{f.nom || 'Sans nom'}</span>
                    <span className="text-sm text-gris">{f.email ?? 'Pas d’email : ajoute-le d’abord dans Notion'}</span>
                  </span>
                  {ancien && f.email === ancien.email && <span className="text-sm text-gris">Personne à remplacer</span>}
                  {f.email && f.email !== ancien?.email && (
                    <button
                      type="button"
                      className={BOUTON_TEXTE}
                      aria-label={`Choisir ${f.nom || f.email}`}
                      onClick={() => {
                        setMessage(null)
                        setEtape({ type: 'choisie', fiche: f })
                      }}
                    >
                      Choisir
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {fiches && (
            <div>
              <button type="button" className={BOUTON_TEXTE} onClick={nouvelle}>
                Créer une nouvelle fiche
              </button>
            </div>
          )}
        </>
      )}

      {etape.type !== 'recherche' && (
        <form className="flex flex-col gap-4" onSubmit={(e) => void valider(e)}>
          {etape.type === 'choisie' ? (
            <p className="text-lg [overflow-wrap:anywhere]">
              <b className="font-semibold">{etape.fiche.nom}</b> · {etape.fiche.email}
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="text-base font-semibold">Prénom</span>
                <input className={CHAMP} required maxLength={80} value={personne.prenom} onChange={(e) => setPersonne({ ...personne, prenom: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-base font-semibold">Nom</span>
                <input className={CHAMP} required maxLength={80} value={personne.nom} onChange={(e) => setPersonne({ ...personne, nom: e.target.value })} />
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="text-base font-semibold">Email</span>
                <input
                  className={CHAMP}
                  type="email"
                  required
                  maxLength={254}
                  value={personne.email}
                  onChange={(e) => {
                    setMessage(null)
                    setPersonne({ ...personne, email: e.target.value })
                  }}
                />
              </label>
            </div>
          )}

          <fieldset className="flex flex-col">
            <legend className="pb-1 text-base font-semibold">Pour quelles séances ?</legend>
            {possibles.map((s) => (
              <label key={s.id} className="flex min-h-[56px] items-center gap-3 border-t border-trait py-2">
                <input
                  type="checkbox"
                  className="h-6 w-6 shrink-0 accent-vert"
                  checked={cochees.includes(s.id)}
                  onChange={(e) => setCochees((c) => (e.target.checked ? [...c, s.id] : c.filter((x) => x !== s.id)))}
                />
                <span className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
                  <span>
                    {jourCourt(s.debut)} · {s.titre}
                  </span>
                  <span className="text-sm text-gris">
                    {s.statut_notion || 'Sans statut'}
                    {s.contacts.length > 0 && ` · déjà : ${s.contacts.map((c) => c.nom).join(', ')}`}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          {cochees.length > 0 && (
            <p className="rounded-champ bg-neutre px-4 py-3 text-base">
              {coupe ? (
                `L’accès de ${nom} est coupé : cette personne ne pourra pas se connecter et ne recevra rien. Choisis d’abord « Rendre l’accès » dans la liste.`
              ) : (
                <>
                  {nom} pourra se connecter et voir toutes les séances confirmées de {o.nom}.{' '}
                  {confirmees > 0 ? consequence(o) : 'Aucun email ne part tant que ces séances ne sont pas « Confirmé ».'}
                </>
              )}
            </p>
          )}
          {ancien && !ancien.acces_coupe && (
            <p className="rounded-champ bg-neutre px-4 py-3 text-base">
              {ancien.nom} ne pourra plus se connecter et ne recevra plus d’email{remplace.ailleurs.length > 0 && `, chez ${remplace.ailleurs.join(' et ')} non plus`}.
            </p>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Bouton type="submit" className="sm:w-auto" disabled={occupe || cochees.length === 0}>
              {occupe ? 'Enregistrement…' : ancien ? 'Remplacer' : 'Enregistrer dans Notion'}
            </Bouton>
            <button
              type="button"
              className={BOUTON_TEXTE}
              disabled={occupe}
              onClick={() => {
                setMessage(null)
                setEtape({ type: 'recherche' })
              }}
            >
              Choisir une autre personne
            </button>
          </div>
        </form>
      )}

      {message && (
        <p role="alert" className="text-base font-semibold">
          {message}
        </p>
      )}
    </section>
  )
}

// Sous une séance : remettre un contact habituel en un clic, ou retirer une personne.
export function ActionsContact({
  organisme: o,
  seance: s,
  occupe,
  changer,
}: {
  organisme: OrganismeAdmin
  seance: SeanceAdmin
  occupe: boolean
  changer: (action: () => Promise<BilanContact>, ajout: boolean) => Promise<void>
}) {
  const [aRetirer, setARetirer] = useState<string | null>(null)
  const habituels = contactsActifs(o, s).length === 0 && !seanceAnnulee(s) ? o.contacts.filter((c) => c.email && !c.acces_coupe).slice(0, 3) : []
  if (habituels.length === 0 && s.contacts.length === 0) return null

  return (
    <div className="-mx-2 flex flex-wrap items-center gap-x-2">
      {habituels.map((c) => (
        <button key={c.id} type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => void changer(() => ajouterContact(o.id, [s.id], { id: c.id }), true)}>
          Mettre {c.nom}
        </button>
      ))}
      {habituels.length > 0 && s.statut_client === 'confirmee' && <span className="px-2 text-sm text-gris">{consequence(o)}</span>}
      {s.contacts.map((c) =>
        aRetirer === c.id ? (
          <span key={c.id} className="flex flex-wrap items-center gap-x-2 px-2">
            <span className="text-base">Retirer {c.nom} de cette séance ? Sa fiche Notion est gardée.</span>
            <button
              type="button"
              className={BOUTON_TEXTE}
              disabled={occupe}
              onClick={() => void changer(() => retirerContact(o.id, [s.id], c.id), false).then(() => setARetirer(null))}
            >
              Oui, retirer
            </button>
            <button type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => setARetirer(null)}>
              Non
            </button>
          </span>
        ) : (
          <button key={c.id} type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => setARetirer(c.id)}>
            Retirer {c.nom}
          </button>
        ),
      )}
    </div>
  )
}
