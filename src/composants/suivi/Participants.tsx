import { useCallback, useEffect, useState } from 'react'
import { messageErreur } from '../../lib/erreurs'
import { joursAbsents, PLACES_PAR_DEFAUT, TEXTE_INFORMATION, type Inscrit, type JourFormation, type ListeParticipants } from '../../lib/participants'
import { jourCourt, type AccesParticipants, type ActionParticipants } from '../../lib/suivi'
import { Avis, BOUTON, BOUTON_LEGER, LIEN } from './Elements'
import GrilleParticipants from './GrilleParticipants'
import LienInscription from './LienInscription'

// « Participants » : la même liste sur la page de l'organisme (vouvoiement), dans « Mon planning » du formateur
// et dans la console (tutoiement). Rien ne s'affiche si l'organisme n'a pas les inscriptions. Voir docs/SPEC-PARTICIPANTS.md.

/** Avant de fermer une fiche : une liste en cours de saisie serait perdue. */
export const quitterSaisie = (enCours: boolean) => !enCours || window.confirm('Fermer sans enregistrer ? La saisie en cours dans les participants sera perdue.')

const CHAMP = 'min-h-[48px] w-full min-w-0 rounded-champ border border-trait bg-blanc px-3 text-base text-vertFonce'
const pluriel = (n: number, un: string, plusieurs = `${un}s`) => `${n} ${n > 1 ? plusieurs : un}`
const nomComplet = (i: Pick<Inscrit, 'prenom' | 'nom'>) => `${i.prenom} ${i.nom}`

export default function Participants({
  seance,
  acces,
  tu = false,
  lectureSeule = false,
  onSaisie,
  onChangement,
}: {
  seance: string
  acces: AccesParticipants
  tu?: boolean
  /** Aperçu administrateur de la page d'un client. */
  lectureSeule?: boolean
  /** Vrai tant qu'une saisie serait perdue en fermant la fiche. */
  onSaisie?: (enCours: boolean) => void
  onChangement?: () => void
}) {
  const [liste, setListe] = useState<ListeParticipants | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [ajout, setAjout] = useState(false)
  const [ouvert, setOuvert] = useState<string | null>(null)
  const vous = (v: string, t: string) => (tu ? t : v)

  const charger = useCallback(async () => {
    try {
      setListe(await acces(seance))
      setErreur(null)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [acces, seance])
  useEffect(() => {
    void charger()
  }, [charger])

  useEffect(() => {
    onSaisie?.(ajout || ouvert !== null)
    return () => onSaisie?.(false)
  }, [ajout, ouvert, onSaisie])

  async function agir(action: ActionParticipants, donnees: Record<string, unknown>, texte: string | ((l: ListeParticipants) => string)): Promise<boolean> {
    setOccupe(true)
    setErreur(null)
    setInfo(null)
    try {
      const l = await acces(seance, action, donnees)
      setListe(l)
      if (l) setInfo(typeof texte === 'string' ? texte : texte(l))
      onChangement?.()
      return true
    } catch (e) {
      setErreur(messageErreur(e))
      return false
    } finally {
      setOccupe(false)
    }
  }

  if (!liste) {
    return erreur ? (
      <section aria-label="Participants" className="flex flex-col items-start gap-2">
        <h3 className="text-lg">Participants inscrits</h3>
        <Avis erreur>{erreur}</Avis>
        <button type="button" className={LIEN} onClick={() => void charger()}>
          Réessayer
        </button>
      </section>
    ) : null
  }

  const { inscrits, seances: jours } = liste
  const modifiable = liste.modifiable && !lectureSeule
  const places = liste.places ?? PLACES_PAR_DEFAUT
  const n = inscrits.length

  return (
    <section aria-label="Participants inscrits" className="flex flex-col gap-3">
      <div>
        <h3 className="text-lg">Participants inscrits</h3>
        <p className="text-base text-gris">
          {n === 0 ? 'Personne pour l’instant' : pluriel(n, 'personne')}
          {liste.places !== null && ` · ${pluriel(places, 'place')}`}
          {jours.length > 1 && ` · ${pluriel(jours.length, 'jour')} de formation`}
        </p>
      </div>
      {n > places && (
        <Avis erreur>
          {liste.places !== null
            ? `La formation est prévue pour ${pluriel(places, 'personne')}. ${vous('Vérifiez avec REVOLia que tout le monde peut venir.', 'Vérifie que tout le monde peut venir.')}`
            : `Une formation compte en général ${PLACES_PAR_DEFAUT} personnes au maximum. ${vous('Vérifiez avec REVOLia que tout le monde peut venir.', 'Vérifie que tout le monde peut venir.')}`}
        </Avis>
      )}
      {info && <Avis>{info}</Avis>}
      {erreur && <Avis erreur>{erreur}</Avis>}

      {n > 0 && (
        <ul className="flex flex-col divide-y divide-trait rounded-champ border border-trait">
          {inscrits.map((i) =>
            ouvert === i.id ? (
              <li key={i.id} className="bg-brume p-4">
                <Modifier
                  inscrit={i}
                  jours={jours}
                  tu={tu}
                  occupe={occupe}
                  agir={agir}
                  onFini={() => setOuvert(null)}
                />
              </li>
            ) : (
              <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p className="font-semibold leading-snug">{nomComplet(i)}</p>
                  <p className="text-sm text-gris">{i.email ?? 'Sans email'}</p>
                  {i.partage && <p className="text-sm text-gris">Adresse partagée avec une autre personne : pas d’accès à « Mes formations »</p>}
                  {liste.injoignables?.includes(i.id) && <p className="text-sm font-semibold">Cette adresse ne marche pas : {vous('corrigez-la pour que la personne reçoive ses emails.', 'à corriger pour que la personne reçoive ses emails.')}</p>}
                  {joursAbsents(i, jours).length > 0 && (
                    <p className="text-sm font-semibold">
                      {joursAbsents(i, jours).length === 1 ? 'Ne vient pas le ' : 'Ne vient pas : '}
                      {joursAbsents(i, jours)
                        .map((j) => jourCourt(j.debut))
                        .join(', ')}
                    </p>
                  )}
                </div>
                {modifiable && (
                  <button
                    type="button"
                    className={`${LIEN} shrink-0`}
                    aria-label={`Modifier ${nomComplet(i)}`}
                    disabled={occupe}
                    onClick={() => {
                      setAjout(false)
                      setInfo(null)
                      setOuvert(i.id)
                    }}
                  >
                    Modifier
                  </button>
                )}
              </li>
            ),
          )}
        </ul>
      )}

      {!liste.modifiable && !lectureSeule && (
        <p className="text-sm text-gris">
          {vous('La formation est terminée : la liste ne change plus. Pour une correction, contactez REVOLia.', 'La formation est terminée : la liste ne change plus. Pour une correction, demande à JF.')}
        </p>
      )}

      {modifiable &&
        (ajout ? (
          <GrilleParticipants
            inscrits={inscrits}
            ouvertes={jours.some((j) => !j.finie) ? jours.filter((j) => !j.finie).map((j) => j.id) : null}
            tu={tu}
            occupe={occupe}
            onAnnuler={() => setAjout(false)}
            onAjouter={async (personnes) => {
              const ok = await agir('ajouter', { personnes }, (l) => {
                const f = l.fait ?? {}
                return [
                  f.ajoutes ? `${pluriel(f.ajoutes, 'personne ajoutée', 'personnes ajoutées')}.` : '',
                  f.emails ? `${pluriel(f.emails, 'adresse ajoutée', 'adresses ajoutées')}.` : '',
                  f.deja ? `${pluriel(f.deja, 'personne était', 'personnes étaient')} déjà sur la liste.` : '',
                ]
                  .filter(Boolean)
                  .join(' ')
              })
              if (ok) setAjout(false)
            }}
          />
        ) : (
          <button
            type="button"
            className={`${n === 0 ? BOUTON : BOUTON_LEGER} self-start max-sm:w-full`}
            disabled={occupe}
            onClick={() => {
              setOuvert(null)
              setInfo(null)
              setAjout(true)
            }}
          >
            Ajouter des participants
          </button>
        ))}

      {modifiable && !ajout && <LienInscription liste={liste} tu={tu} occupe={occupe} agir={agir} />}

      {liste.emails_actifs && <EmailsPartis liste={liste} tu={tu} />}

      {liste.complete ? (
        <div className="flex flex-wrap items-center justify-between gap-x-4 rounded-champ border-2 border-juste bg-blanc px-4 py-2 text-base">
          <p>
            <b className="font-semibold">Liste complète</b> · indiqué le {jourCourt(liste.complete.le)}
            {liste.complete.par && ` par ${liste.complete.par}`}
          </p>
          {modifiable && (
            <button type="button" className={LIEN} disabled={occupe} onClick={() => void agir('complete', { valeur: false }, 'La liste n’est plus marquée comme complète.')}>
              Annuler
            </button>
          )}
        </div>
      ) : (
        modifiable &&
        n > 0 &&
        !ajout && (
          <div className="flex flex-col items-start gap-1">
            <button type="button" className={`${BOUTON} max-sm:w-full`} disabled={occupe} onClick={() => void agir('complete', { valeur: true }, vous('Merci, REVOLia voit que votre liste est complète.', 'La liste est marquée comme complète.'))}>
              {vous('Ma liste est complète', 'La liste est complète')}
            </button>
            <p className="text-sm text-gris">{vous('Vous pourrez encore la corriger ensuite.', 'Le rappel envoyé à l’organisme une semaine avant ne la réclamera plus.')}</p>
          </div>
        )
      )}

      {modifiable && <Information tu={tu} />}
      {!lectureSeule && liste.historique && liste.historique.length > 0 && <Historique lignes={liste.historique} />}
    </section>
  )
}

function Modifier({
  inscrit: i,
  jours,
  tu,
  occupe,
  agir,
  onFini,
}: {
  inscrit: Inscrit
  jours: JourFormation[]
  tu: boolean
  occupe: boolean
  agir: (action: ActionParticipants, donnees: Record<string, unknown>, texte: string) => Promise<boolean>
  onFini: () => void
}) {
  const [prenom, setPrenom] = useState(i.prenom)
  const [nom, setNom] = useState(i.nom)
  const [email, setEmail] = useState(i.email ?? '')
  const [presents, setPresents] = useState<string[]>(i.seances)
  const [retrait, setRetrait] = useState(false)
  const qui = nomComplet(i)
  const corrige = prenom.trim() !== i.prenom || nom.trim() !== i.nom || email.trim().toLowerCase() !== (i.email ?? '')
  const change = corrige || jours.some((j) => presents.includes(j.id) !== i.seances.includes(j.id))

  async function enregistrer() {
    // Les jours d'abord : corriger l'adresse crée une nouvelle inscription, avec un autre identifiant.
    for (const j of jours) {
      const voulu = presents.includes(j.id)
      if (voulu !== i.seances.includes(j.id) && !(await agir(voulu ? 'remettre' : 'retirer', { id: i.id, seance: j.id }, `${qui} : jours enregistrés.`))) return
    }
    if (corrige && !(await agir('corriger', { id: i.id, prenom, nom, email }, `${prenom.trim()} ${nom.trim()} : modification enregistrée.`))) return
    onFini()
  }

  if (retrait) {
    return (
      <div className="flex flex-col gap-3" role="group" aria-label={`Retirer ${qui}`}>
        <p className="text-base">
          Retirer <b className="font-semibold">{qui}</b> de la formation{jours.length > 1 ? ', pour tous les jours à venir' : ''} ?
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            autoFocus
            className={BOUTON}
            disabled={occupe}
            onClick={() => {
              void agir('retirer', { id: i.id }, `${qui} n’est plus sur la liste.`).then((ok) => ok && onFini())
            }}
          >
            Oui, retirer
          </button>
          <button type="button" className={BOUTON_LEGER} disabled={occupe} onClick={() => setRetrait(false)}>
            Non, garder
          </button>
        </div>
      </div>
    )
  }
  return (
    <form
      aria-label={`Modifier ${qui}`}
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault()
        void enregistrer()
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Nom
          <input className={CHAMP} value={nom} maxLength={80} required autoFocus autoComplete="off" onChange={(e) => setNom(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          Prénom
          <input className={CHAMP} value={prenom} maxLength={80} required autoComplete="off" onChange={(e) => setPrenom(e.target.value)} />
        </label>
        <label className="col-span-2 flex flex-col gap-1 text-sm font-semibold">
          Email
          <input className={CHAMP} type="email" value={email} maxLength={254} autoComplete="off" onChange={(e) => setEmail(e.target.value)} />
        </label>
      </div>
      {jours.length > 1 && (
        <fieldset className="flex flex-col">
          <legend className="text-sm font-semibold">Jours de présence</legend>
          {jours.map((j) => {
            const present = presents.includes(j.id)
            return (
              <label key={j.id} className={`flex min-h-[44px] items-center gap-3 text-base ${j.finie ? 'text-gris' : ''}`}>
                <input
                  type="checkbox"
                  className="h-5 w-5 shrink-0 accent-vert"
                  checked={present}
                  // Au moins un jour : pour aucun, c'est « Retirer de la formation ».
                  disabled={occupe || j.finie || (present && presents.length === 1)}
                  onChange={(e) => setPresents(e.target.checked ? [...presents, j.id] : presents.filter((x) => x !== j.id))}
                />
                <span className="[overflow-wrap:anywhere]">
                  {jourCourt(j.debut)} · {j.titre}
                  {j.finie && ' (passé)'}
                </span>
              </label>
            )
          })}
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={BOUTON} disabled={occupe || !change}>
          {occupe ? 'Enregistrement…' : 'Enregistrer'}
        </button>
        <button type="button" className={BOUTON_LEGER} disabled={occupe} onClick={onFini}>
          Annuler
        </button>
        <button type="button" className={`${LIEN} sm:ml-auto`} disabled={occupe} onClick={() => setRetrait(true)}>
          Retirer de la formation
        </button>
      </div>
      {i.ajoute_par && (
        <p className="text-sm text-gris">
          {tu ? 'Sur la liste depuis le' : 'Inscription faite le'} {jourCourt(i.ajoute_le)}, par {i.ajoute_par}
        </p>
      )}
    </form>
  )
}

const LIBELLES_ENVOI: Record<string, string> = {
  participant_inscription: 'Confirmation d’inscription',
  participant_j7: 'Rappel une semaine avant',
  participant_j2: 'Rappel deux jours avant',
  participant_modification: 'Changement',
  participant_annulation: 'Annulation',
}

function EmailsPartis({ liste, tu }: { liste: ListeParticipants; tu: boolean }) {
  const envois = liste.envois ?? []
  return (
    <div role="group" aria-label="Emails aux participants" className="flex flex-col gap-1 rounded-champ border border-trait p-4 text-base">
      <h4 className="text-base font-semibold">Emails aux participants</h4>
      <p className="text-sm text-gris">
        REVOLia écrit aux personnes qui ont une adresse email : inscription, rappels, changements. {tu ? 'Leurs réponses vont à l’organisme.' : 'Leurs réponses arrivent au contact de la formation.'}
      </p>
      {envois.length === 0 ? (
        <p>Aucun email envoyé pour l’instant.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {envois.map((e) => (
            <li key={`${e.type}-${e.le}`}>
              <b className="font-semibold">{LIBELLES_ENVOI[e.type] ?? 'Email'}</b>
              {e.jour && liste.seances.length > 1 && ` pour le ${jourCourt(e.jour)}`} · {pluriel(e.nombre, 'personne')}, {jourCourt(e.le)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function Information({ tu }: { tu: boolean }) {
  const [copie, setCopie] = useState(false)
  return (
    <details className="rounded-champ border border-trait px-4 text-base">
      <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold">{tu ? 'Texte à transmettre aux participants' : 'Informer vos participants'}</summary>
      <div className="flex flex-col items-start gap-2 pb-3">
        <p>{tu ? 'L’organisme prévient les personnes qu’il inscrit. Il peut copier ce texte :' : 'Merci de prévenir les personnes que vous inscrivez. Vous pouvez copier ce texte :'}</p>
        <p className="rounded-champ bg-brume p-3 text-sm">{TEXTE_INFORMATION}</p>
        <button type="button" className={LIEN} onClick={() => void navigator.clipboard?.writeText(TEXTE_INFORMATION).then(() => setCopie(true), () => undefined)}>
          {copie ? 'Texte copié' : 'Copier le texte'}
        </button>
      </div>
    </details>
  )
}

const LIBELLES_HISTORIQUE: Record<string, string> = {
  ajout: 'ajouté',
  correction: 'corrigé',
  retrait: 'retiré',
  retrait_jour: 'retiré d’un jour',
  remise_jour: 'remis pour un jour',
  complete: 'Liste déclarée complète',
  rouverte: 'Liste plus complète',
  lien_cree: 'Lien d’inscription créé',
  lien_remplace: 'Lien d’inscription remplacé',
  lien_arrete: 'Lien d’inscription arrêté',
}

function Historique({ lignes }: { lignes: NonNullable<ListeParticipants['historique']> }) {
  return (
    <details className="rounded-champ border border-trait px-4 text-base">
      <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold">Historique</summary>
      <ul className="flex flex-col gap-1 pb-3 text-sm">
        {lignes.map((h) => (
          <li key={h.id} className="[overflow-wrap:anywhere]">
            <span className="text-gris">{new Date(h.le).toLocaleString('fr-BE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Brussels' })}</span>{' '}
            {h.personne && <b className="font-semibold">{h.personne} : </b>}
            {LIBELLES_HISTORIQUE[h.quoi] ?? h.quoi}
            {h.quoi.endsWith('_jour') && ` (${jourCourt(h.jour)})`}
            {h.par && `, par ${h.par}`}
          </li>
        ))}
      </ul>
    </details>
  )
}
