import { useCallback, useEffect, useState } from 'react'
import { messageErreur } from '../../lib/erreurs'
import {
  horaire,
  jourCourt,
  LIBELLES_ALERTES,
  LIBELLES_STATUT,
  lienSuivi,
  lireTableau,
  nouveauLien,
  participantsPrevus,
  reglerOrganisme,
  revoquerLien,
  synchroniserMaintenant,
  type ModeEmail,
  type OrganismeAdmin,
  type SeanceAdmin,
  type TableauSuivi,
} from '../../lib/suivi'
import Bouton from '../Bouton'
import Carte from '../Carte'
import Interrupteur from './Interrupteur'

// Onglet « Suivi » de la console : copie de Notion « Commandes », un bloc par organisme,
// avec le lien de la page de suivi et ce qu'il manque avant de prévenir le client.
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
      setInfo(`Synchronisation terminée : ${r.seances} séance(s) lue(s), dont ${r.nouvelles} nouvelle(s).`)
    } catch (e) {
      setErreur(messageErreur(e))
    } finally {
      setSynchro(false)
      await charger()
    }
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
          Tu encodes toujours dans Notion. L'application en relit une copie toutes les 15 minutes. Le client ne voit que
          les séances confirmées, sans montant, sans lien Zoom et sans nom de formateur.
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
        <BlocOrganisme key={o.id} organisme={o} recharger={charger} />
      ))}
    </section>
  )
}

function BlocOrganisme({ organisme: o, recharger }: { organisme: OrganismeAdmin; recharger: () => Promise<void> }) {
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [copie, setCopie] = useState(false)
  const [confirmerNouveau, setConfirmerNouveau] = useState(false)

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

  async function copier(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopie(true)
      setTimeout(() => setCopie(false), 2000)
    } catch {
      setErreur('Copie impossible : sélectionne le lien et copie-le à la main.')
    }
  }

  const visibles = o.seances.filter((s) => s.statut_client).length
  const url = o.jeton ? lienSuivi(o.jeton) : null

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
            ? 'Le client peut voir ses séances confirmées avec le lien ci-dessous.'
            : 'Pas de page ni d’email pour cet organisme : ses séances restent visibles ici seulement.'
        }
        onChange={(v) => void agir(() => reglerOrganisme(o.id, v, o.mode_email === 'jamais' && v ? 'a_valider' : o.mode_email))}
      />

      {o.suivi_client && (
        <>
          <div className="flex flex-col gap-2">
            <p className="text-base font-semibold">Lien de suivi</p>
            {url ? (
              <>
                <p className="break-all rounded-champ bg-brume px-4 py-3 font-mono text-sm">{url}</p>
                <div className="flex flex-wrap gap-x-4">
                  <button type="button" className={BOUTON_TEXTE} onClick={() => void copier(url)}>
                    {copie ? 'Lien copié' : 'Copier le lien'}
                  </button>
                  <a className={`${BOUTON_TEXTE} inline-flex items-center`} href={url} target="_blank" rel="noreferrer">
                    Voir la page client
                  </a>
                  {confirmerNouveau ? (
                    <span className="inline-flex flex-wrap items-center gap-x-3">
                      <span className="text-base">L'ancien lien ne marchera plus.</span>
                      <button
                        type="button"
                        className={BOUTON_TEXTE}
                        disabled={occupe}
                        onClick={() => {
                          setConfirmerNouveau(false)
                          void agir(() => nouveauLien(o.id))
                        }}
                      >
                        Oui, créer un nouveau lien
                      </button>
                      <button type="button" className={BOUTON_TEXTE} onClick={() => setConfirmerNouveau(false)}>
                        Annuler
                      </button>
                    </span>
                  ) : (
                    <button type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => setConfirmerNouveau(true)}>
                      Nouveau lien
                    </button>
                  )}
                  <button type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => void agir(() => revoquerLien(o.id))}>
                    Désactiver le lien
                  </button>
                </div>
                {o.derniere_visite_le && <p className="text-sm text-gris">Dernière visite du client : {dateHeure(o.derniere_visite_le)}</p>}
              </>
            ) : (
              <div>
                <Bouton type="button" variante="secondaire" className="sm:w-auto" disabled={occupe} onClick={() => void agir(() => nouveauLien(o.id))}>
                  Créer le lien de suivi
                </Bouton>
              </div>
            )}
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-base font-semibold">Emails de confirmation et rappels (bientôt)</span>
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

      <ListeSeances seances={o.seances} />
    </Carte>
  )
}

function ListeSeances({ seances }: { seances: SeanceAdmin[] }) {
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
            {s.contact ? `Contact : ${s.contact.nom}${s.contact.email ? ` (${s.contact.email})` : ''}` : 'Pas de contact'}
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
        </li>
      ))}
    </ul>
  )
}
