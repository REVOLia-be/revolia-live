import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { messageErreur } from '../../lib/erreurs'
import {
  horaire,
  jourCourt,
  LIBELLES_ALERTES,
  LIBELLES_STATUT,
  ADRESSE_SUIVI,
  deconnecterContact,
  demanderLien,
  lireTableau,
  preparerEmails,
  participantsPrevus,
  reglerContact,
  reglerOrganisme,
  synchroniserMaintenant,
  type BilanContact,
  type ContactAdmin,
  type ModeEmail,
  type OrganismeAdmin,
  type SeanceAdmin,
  type TableauSuivi,
} from '../../lib/suivi'
import Bouton from '../Bouton'
import Carte from '../Carte'
import EmailsSuivi from './EmailsSuivi'
import AjouterContact, { ActionsContact, phraseBilan } from './ContactsSuivi'
import Interrupteur from './Interrupteur'

// Onglet « Suivi » de la console : copie de Notion « Commandes », un bloc par organisme,
// avec les personnes qui peuvent se connecter (par email, lien de 15 minutes) et ce qu'il
// manque avant de prévenir le client.
// Voir docs/SPEC-SUIVI-CLIENT.md.

const BOUTON_TEXTE = 'min-h-[44px] px-2 text-base font-semibold text-vert underline disabled:opacity-60'

const MODES: { valeur: ModeEmail; libelle: string }[] = [
  { valeur: 'a_valider', libelle: 'À valider (je relis avant l’envoi)' },
  { valeur: 'automatique', libelle: 'Automatique' },
  { valeur: 'jamais', libelle: 'Jamais' },
]

function dateHeure(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('fr-BE', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Brussels',
  })
}

export default function OngletSuivi() {
  const [tableau, setTableau] = useState<TableauSuivi | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [synchro, setSynchro] = useState(false)
  // Change à chaque synchronisation : la liste des emails se recharge.
  const [versionEmails, setVersionEmails] = useState(0)

  const charger = useCallback(async () => {
    try {
      setTableau(await lireTableau())
      setErreur(null)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])

  useEffect(() => {
    void charger()
  }, [charger])

  async function synchroniser() {
    setSynchro(true)
    setErreur(null)
    setInfo(null)
    try {
      const r = await synchroniserMaintenant()
      let texte = `Synchronisation terminée : ${r.seances} séance(s) lue(s), dont ${r.nouvelles} nouvelle(s).`
      try {
        const e = await preparerEmails()
        if (e.prepares > 0) texte += ` ${e.prepares} email(s) préparé(s).`
      } catch {
        /* les emails seront préparés au prochain passage planifié */
      }
      setInfo(texte)
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setSynchro(false)
      setVersionEmails((v) => v + 1)
      await charger()
    }
  }

  // Après un ajout ou un retrait dans Notion : on relit tout de suite, sans attendre 15 minutes.
  async function apresContact(b: BilanContact, ajout: boolean): Promise<string> {
    let texte = phraseBilan(b, ajout)
    try {
      await synchroniserMaintenant()
      try {
        const e = await preparerEmails()
        if (e.prepares > 0) texte += ` ${e.prepares} email${e.prepares > 1 ? 's préparés' : ' préparé'} : regarde « Emails aux interlocuteurs ».`
      } catch {
        /* les emails seront préparés au prochain passage planifié */
      }
    } catch {
      texte += ' L’application relira Notion dans 15 minutes au plus.'
    }
    setVersionEmails((v) => v + 1)
    await charger()
    return texte
  }

  if (!tableau) {
    return erreur ? (
      <p role="alert" className="text-lg font-semibold">
        {erreur}
      </p>
    ) : (
      <p className="text-lg">Un instant…</p>
    )
  }

  const derniere = tableau.derniere_synchro
  return (
    <section className="flex flex-col gap-6">
      <Carte className="flex flex-col gap-3">
        <h2 className="text-2xl">Copie de Notion « Commandes »</h2>
        <p className="text-base text-gris">
          Tu encodes les commandes dans Notion. L'application en relit une copie toutes les 15 minutes, et peut y ajouter
          les contacts pour toi. Le client ne voit que les séances confirmées, sans montant, sans lien Zoom et sans nom de formateur.
        </p>
        <p className="text-base">
          Dernière copie réussie : <b className="font-semibold">{dateHeure(tableau.derniere_reussie)}</b>
          {derniere && derniere.reussie === false && (
            <>
              <br />
              <span role="alert">
                La dernière tentative a échoué ({dateHeure(derniere.termine_le ?? derniere.commence_le)}) : {derniere.message}
              </span>
            </>
          )}
        </p>
        <div>
          <Bouton type="button" className="sm:w-auto" onClick={() => void synchroniser()} disabled={synchro}>
            {synchro ? 'Synchronisation…' : 'Synchroniser maintenant'}
          </Bouton>
        </div>
        {info && <p className="text-base font-semibold">{info}</p>}
        {erreur && (
          <p role="alert" className="text-base font-semibold">
            {erreur}
          </p>
        )}
      </Carte>

      <EmailsSuivi version={versionEmails} />

      {tableau.sans_organisme.length > 0 && (
        <Carte className="flex flex-col gap-3 border-2 border-soleil">
          <h2 className="text-2xl">À corriger dans Notion</h2>
          <p className="text-base text-gris">
            Ces séances n'ont pas d'organisme, ou en ont plusieurs. Rien ne part chez un client tant que ce n'est pas corrigé.
          </p>
          <ListeSeances seances={tableau.sans_organisme} />
        </Carte>
      )}

      {tableau.organismes.length === 0 && (
        <Carte>
          <p className="text-lg">
            Aucune séance à venir pour le moment. Lance une synchronisation, ou vérifie que la connexion à Notion est réglée.
          </p>
        </Carte>
      )}

      {tableau.organismes.map((o) => (
        <BlocOrganisme key={o.id} organisme={o} recharger={charger} apresContact={apresContact} />
      ))}
    </section>
  )
}

function BlocOrganisme({
  organisme: o,
  recharger,
  apresContact,
}: {
  organisme: OrganismeAdmin
  recharger: () => Promise<void>
  apresContact: (b: BilanContact, ajout: boolean) => Promise<string>
}) {
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  async function agir(action: () => Promise<unknown>) {
    setOccupe(true)
    setErreur(null)
    try {
      await action()
      await recharger()
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setOccupe(false)
    }
  }

  async function changerContact(action: () => Promise<BilanContact>, ajout: boolean) {
    setInfo(null)
    await agir(async () => setInfo(await apresContact(await action(), ajout)))
  }

  const visibles = o.seances.filter((s) => s.statut_client).length

  return (
    <Carte className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-2xl [overflow-wrap:anywhere]">{o.nom || 'Organisme sans nom'}</h2>
        <p className="text-base text-gris">
          {o.seances.length} séance{o.seances.length > 1 ? 's' : ''} à venir ·{' '}
          {o.suivi_client ? `${visibles} visible${visibles > 1 ? 's' : ''} chez le client` : 'pas de page client'}
        </p>
      </div>

      <Interrupteur
        actif={o.suivi_client}
        disabled={occupe}
        libelle="Page de suivi pour l'interlocuteur"
        aide={
          o.suivi_client
            ? 'Les personnes ci-dessous peuvent voir ses séances confirmées.'
            : 'Pas de page ni d’email pour cet organisme : ses séances restent visibles ici seulement.'
        }
        onChange={(v) => void agir(() => reglerOrganisme(o.id, v, o.mode_email === 'jamais' && v ? 'a_valider' : o.mode_email))}
      />

      {o.suivi_client && (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-base font-semibold">Personnes qui peuvent se connecter</p>
            <p className="text-sm text-gris">
              Ce sont les « Contact suivi » de ses commandes. Chacune tape son email sur{' '}
              {ADRESSE_SUIVI.replace(/^https:\/\//, '')} et reçoit un lien valable 15 minutes.
            </p>
            {o.contacts.length === 0 ? (
              <p className="rounded-champ bg-neutre px-4 py-3 text-base">
                Personne pour l'instant.
              </p>
            ) : (
              <ul className="flex flex-col divide-y divide-trait rounded-champ border border-trait">
                {o.contacts.map((c) => (
                  <LigneContact key={c.id} contact={c} occupe={occupe} agir={agir} />
                ))}
              </ul>
            )}
            <AjouterContact organisme={o} occupe={occupe} apres={(b) => changerContact(async () => b, true)} />
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-base font-semibold">Emails de confirmation et rappels</span>
            <select
              className="min-h-[56px] rounded-champ border-2 border-vert bg-blanc px-4 text-lg text-vertFonce"
              value={o.mode_email}
              disabled={occupe}
              onChange={(e) => void agir(() => reglerOrganisme(o.id, true, e.target.value as ModeEmail))}
            >
              {MODES.map((m) => (
                <option key={m.valeur} value={m.valeur}>
                  {m.libelle}
                </option>
              ))}
            </select>
          </label>
        </>
      )}

      {erreur && (
        <p role="alert" className="text-base font-semibold">
          {erreur}
        </p>
      )}

      {info && (
        <p role="status" className="rounded-champ bg-neutre px-4 py-3 text-base font-semibold">
          {info}
        </p>
      )}

      <ListeSeances
        seances={o.seances}
        actions={
          o.suivi_client ? (s) => <ActionsContact organisme={o} seance={s} occupe={occupe} changer={changerContact} /> : undefined
        }
      />
    </Carte>
  )
}

function LigneContact({
  contact: c,
  occupe,
  agir,
}: {
  contact: ContactAdmin
  occupe: boolean
  agir: (action: () => Promise<unknown>) => Promise<void>
}) {
  const sansEmail = !c.email
  const [envoi, setEnvoi] = useState<string | null>(null)
  async function envoyerLien() {
    setEnvoi('Envoi…')
    try {
      await demanderLien(c.email ?? '')
      setEnvoi('Si cette personne peut se connecter, elle vient de recevoir son lien (valable 15 minutes).')
    } catch (e) {
      setEnvoi(messageErreur(e))
    }
  }
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
      <div className="flex flex-col">
        <span className="font-semibold [overflow-wrap:anywhere]">{c.nom || 'Sans nom'}</span>
        <span className="text-sm text-gris [overflow-wrap:anywhere]">
          {c.email ?? 'Pas d’email dans Notion : ne peut pas se connecter'}
          {c.acces_coupe && ' · accès coupé'}
          {!c.acces_coupe && c.derniere_visite_le && ` · dernière visite ${dateHeure(c.derniere_visite_le)}`}
          {!c.acces_coupe && c.connexions_actives > 0 && ` · connecté sur ${c.connexions_actives} appareil${c.connexions_actives > 1 ? 's' : ''}`}
        </span>
      </div>
      {!sansEmail && (
        <div className="flex flex-wrap gap-x-3">
          <a className={`${BOUTON_TEXTE} inline-flex items-center`} href={`/admin/suivi/apercu/${c.id}`} target="_blank" rel="noopener">
            Voir sa page
          </a>
          {!c.acces_coupe && (
            <button type="button" className={BOUTON_TEXTE} disabled={occupe || envoi === 'Envoi…'} onClick={() => void envoyerLien()}>
              Lui envoyer un lien de connexion
            </button>
          )}
          {!c.acces_coupe && c.connexions_actives > 0 && (
            <button type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => void agir(() => deconnecterContact(c.id))}>
              Déconnecter
            </button>
          )}
          <button type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => void agir(() => reglerContact(c.id, c.acces_coupe))}>
            {c.acces_coupe ? 'Rendre l’accès' : 'Couper l’accès'}
          </button>
        </div>
      )}
      {envoi && <p className="w-full text-sm">{envoi}</p>}
    </li>
  )
}

function ListeSeances({ seances, actions }: { seances: SeanceAdmin[]; actions?: (s: SeanceAdmin) => ReactNode }) {
  if (seances.length === 0) return <p className="text-base text-gris">Aucune séance à venir.</p>
  return (
    <ul className="flex flex-col divide-y divide-trait border-t border-trait">
      {seances.map((s) => (
        <li key={s.id} className="flex flex-col gap-1.5 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4">
            <p className="font-semibold [overflow-wrap:anywhere]">
              {jourCourt(s.debut)} · {s.sequence ? `${s.sequence} · ${s.titre}` : s.titre}
            </p>
            <p className="text-sm text-gris">
              Notion : {s.statut_notion || '—'} → client :{' '}
              <b className="font-semibold text-encre">{s.statut_client ? LIBELLES_STATUT[s.statut_client] : 'invisible'}</b>
            </p>
          </div>
          <p className="text-sm text-gris">
            {horaire(s)} · {s.en_ligne ? 'En ligne' : (s.lieu ?? 'Lieu à confirmer')} · {participantsPrevus(s.participants_prevus)}
            {s.numero_po && ` · ${s.numero_po}`}
            {' · '}
            {s.contacts.length > 0
              ? `Contact${s.contacts.length > 1 ? 's' : ''} : ${s.contacts.map((c) => `${c.nom}${c.email ? ` (${c.email})` : ''}`).join(', ')}`
              : 'Pas de contact'}
          </p>
          {s.alertes.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="À compléter">
              {s.alertes.map((a) => (
                <li key={a} className="rounded-pilule border border-trait bg-brume px-3 py-1 text-sm">
                  {LIBELLES_ALERTES[a] ?? a}
                </li>
              ))}
            </ul>
          )}
          {actions?.(s)}
        </li>
      ))}
    </ul>
  )
}
