import { useEffect, useRef, useState } from 'react'
import { messageErreur } from '../../../lib/erreurs'
import { apercuEmail, ecarterEmail, envoyerEmail, reprendreEmail, type EmailAdmin } from '../../../lib/suivi'
import Fenetre from '../../Fenetre'
import { LienExterne } from '../../Pictos'
import { Avis, BOUTON, BOUTON_LEGER } from '../../suivi/Elements'
import { lienNotion, type LigneSeance } from './commun'
import { PastilleEmail } from './Pastilles'
import { etatEmail } from './VueEmails'

const ETATS_PERSONNE = { envoye: 'Envoyé', echec: 'Pas parti', non_distribue: 'Adresse qui ne marche pas', ecarte: 'Pas envoyé, à ta demande' }

// Relire un email puis décider. Après une décision, le suivant s'ouvre : on traite la pile sans revenir à la liste.
export default function FicheEmail({
  email: e,
  pile,
  seances,
  onSeance,
  recharger,
  onAller,
  onFini,
  onFermer,
}: {
  email: EmailAdmin
  /** Emails qui attendent une décision, dans l'ordre. */
  pile: EmailAdmin[]
  /** Séances de cet email, quand elles sont dans la console. */
  seances: LigneSeance[]
  onSeance: (id: string) => void
  recharger: () => Promise<void>
  onAller: (id: string) => void
  /** Plus rien à décider : la page affiche ce qui vient d'être fait. */
  onFini: (message: string) => void
  onFermer: () => void
}) {
  const [apercu, setApercu] = useState<Awaited<ReturnType<typeof apercuEmail>> | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)
  const [fait, setFait] = useState<string | null>(null)
  const [occupe, setOccupe] = useState(false)
  const [confirmer, setConfirmer] = useState(false)

  useEffect(() => {
    let actif = true
    setApercu(null)
    setErreur(null)
    setConfirmer(false)
    apercuEmail(e.id)
      .then((a) => actif && setApercu(a))
      .catch((err) => actif && setErreur(messageErreur(err)))
    return () => {
      actif = false
    }
    // Après un envoi raté, l'aperçu dit qui n'a pas reçu le sien.
  }, [e.id, e.statut === 'erreur'])

  const rang = pile.findIndex((x) => x.id === e.id)
  const precedent = rang > 0 ? pile[rang - 1] : null
  const suivant = rang >= 0 ? (pile[rang + 1] ?? null) : null
  const blocage = e.bloque ?? e.raison ?? null
  const peutEnvoyer = (e.statut === 'a_valider' || e.statut === 'programme' || e.statut === 'erreur') && !e.bloque
  const peutEcarter = e.statut === 'a_valider' || e.statut === 'programme' || e.statut === 'erreur'
  const participants = e.type.startsWith('participant_')
  const nom = e.contact || e.email || 'cette personne'

  // Fiche fermée pendant l'envoi : l'email part quand même, mais on ne rouvre rien et on ne change plus de page.
  const ouverte = useRef(true)
  useEffect(() => {
    ouverte.current = true
    return () => {
      ouverte.current = false
    }
  }, [])

  async function decider(action: () => Promise<unknown>, message: string) {
    setOccupe(true)
    setErreur(null)
    setFait(null)
    const apres = suivant ?? precedent
    try {
      await action()
    } catch (err) {
      setErreur(messageErreur(err))
      await recharger()
      setOccupe(false)
      return
    }
    // La liste est relue avant de passer au suivant ; l'email traité reste affiché en attendant.
    await recharger()
    if (!ouverte.current) return
    setOccupe(false)
    if (apres) {
      setFait(message)
      onAller(apres.id)
    } else onFini(pile.some((x) => x.id !== e.id) ? message : `${message} Plus aucun email à valider.`)
  }

  async function envoyer() {
    const r = await envoyerEmail(e.id)
    // La fonction répond même quand l'email n'est pas parti : on ne l'annonce jamais « envoyé » à tort.
    if (!r.envoye) throw new Error(r.erreur && participants ? 'Certains emails ne sont pas partis : le détail est ci-dessous. « Renvoyer » n’écrit qu’aux personnes manquantes.' : r.erreur ? 'L’email n’est pas parti : le service d’envoi l’a refusé. Réessaie dans un instant.' : 'L’email n’est pas encore parti. Vérifie la liste dans un instant.')
  }

  // L'email revient dans « À valider » et sa fiche reste ouverte, prête à être relue.
  async function reprendre() {
    setOccupe(true)
    setErreur(null)
    setFait(null)
    try {
      await reprendreEmail(e.id)
      setFait('Email remis à valider. Rien ne part sans ton accord.')
    } catch (err) {
      setErreur(messageErreur(err))
    }
    await recharger()
    if (ouverte.current) setOccupe(false)
  }

  return (
    <Fenetre
      large
      titre={apercu?.sujet ?? 'Email'}
      surtitre={
        <span className="mb-1.5 flex flex-wrap items-center gap-2">
          <PastilleEmail type={e.type} />
          <span>{etatEmail(e)}</span>
          {rang >= 0 && pile.length > 1 && (
            <span className="tabular-nums">
              · {rang + 1} sur {pile.length}
            </span>
          )}
        </span>
      }
      onFermer={onFermer}
      pied={
        confirmer ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-base font-semibold">Ne pas envoyer cet email ? Tu pourras le remettre à valider depuis « Historique ».</p>
            <div className="flex gap-2">
              <button type="button" className={BOUTON_LEGER} disabled={occupe} onClick={() => setConfirmer(false)} autoFocus>
                Annuler
              </button>
              <button type="button" className={BOUTON} disabled={occupe} onClick={() => void decider(() => ecarterEmail(e.id), `Email à ${nom} écarté.`)}>
                Ne pas envoyer
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              {rang >= 0 && pile.length > 1 && (
                <>
                  <button type="button" className={`${BOUTON_LEGER} w-11 !px-0`} aria-label="Email précédent" disabled={!precedent || occupe} onClick={() => precedent && onAller(precedent.id)}>
                    ‹
                  </button>
                  <button type="button" className={`${BOUTON_LEGER} w-11 !px-0`} aria-label="Email suivant" disabled={!suivant || occupe} onClick={() => suivant && onAller(suivant.id)}>
                    ›
                  </button>
                </>
              )}
              {peutEcarter && (
                <button type="button" className={BOUTON_LEGER} disabled={occupe} onClick={() => setConfirmer(true)}>
                  Ne pas envoyer
                </button>
              )}
            </div>
            {peutEnvoyer ? (
              <button type="button" className={`${BOUTON} max-sm:w-full`} disabled={occupe || !apercu} onClick={() => void decider(envoyer, `Email envoyé à ${nom}.`)}>
                {occupe ? 'Un instant…' : e.statut === 'erreur' ? `Renvoyer à ${nom}` : `Envoyer à ${nom}`}
              </button>
            ) : e.statut === 'ecarte' && e.reprenable ? (
              <button type="button" className={`${BOUTON} max-sm:w-full`} disabled={occupe} onClick={() => void reprendre()}>
                {occupe ? 'Un instant…' : 'Remettre à valider'}
              </button>
            ) : (
              <button type="button" className={BOUTON_LEGER} onClick={onFermer}>
                Fermer
              </button>
            )}
          </div>
        )
      }
    >
      <div className="flex h-full flex-col gap-4">
        {fait && <Avis>{fait}</Avis>}
        {erreur && <Avis erreur>{erreur}</Avis>}
        {e.statut !== 'envoye' && e.statut !== 'ecarte' && blocage && (
          <div className="flex flex-col gap-3 rounded-champ border-2 border-soleil px-4 py-3 text-base">
            <p>
              <b className="font-semibold">Ne peut pas partir :</b> {blocage}
            </p>
            {seances.map((s) => (
              <div key={s.id} className="flex flex-col gap-2">
                {seances.length > 1 && <p className="font-semibold [overflow-wrap:anywhere]">{s.titre}</p>}
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={BOUTON_LEGER} onClick={() => onSeance(s.id)}>
                    Voir la séance
                  </button>
                  <a className={BOUTON_LEGER} href={lienNotion(s.notion_id)} target="_blank" rel="noopener noreferrer">
                    Ouvrir dans Notion
                    <LienExterne taille={16} />
                  </a>
                </div>
              </div>
            ))}
          </div>
        )}
        {e.statut === 'erreur' && e.erreur && <p className="text-sm">Détail : {e.erreur}</p>}
        <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-base">
          <dt className="text-gris">À</dt>
          <dd className="font-semibold [overflow-wrap:anywhere]">
            {e.contact} {(apercu?.a ?? e.email) && <span className="font-normal">({apercu?.a ?? e.email})</span>}
          </dd>
          <dt className="text-gris">Organisme</dt>
          <dd className="[overflow-wrap:anywhere]">{e.organisme ?? 'Inconnu'}</dd>
        </dl>
        {apercu?.personnes && apercu.personnes.length > 0 && (
          <details className="rounded-champ border border-trait px-4 text-base" open={apercu.personnes.some((p) => p.statut === 'echec' || p.statut === 'non_distribue')}>
            <summary className="flex min-h-[44px] cursor-pointer items-center font-semibold">Destinataires ({apercu.personnes.length})</summary>
            <ul className="flex flex-col gap-1.5 pb-3 text-sm">
              {apercu.personnes.map((p) => (
                <li key={`${p.email}-${p.nom}`} className="[overflow-wrap:anywhere]">
                  <b className="font-semibold">{p.nom}</b> · {p.email}
                  {p.statut && <span className="block text-gris">{[ETATS_PERSONNE[p.statut], p.erreur].filter(Boolean).join(' : ')}</span>}
                </li>
              ))}
            </ul>
          </details>
        )}
        {participants && apercu && <p className="text-sm text-gris">Chaque personne reçoit son propre email, avec son prénom et ses séances. Exemple :</p>}
        {apercu ? (
          // Aperçu isolé : aucun script, aucun lien actif. « allow-same-origin » sert seulement à lire sa hauteur,
          // pour que l'email défile avec la fenêtre au lieu d'avoir sa propre barre.
          <iframe
            title={`Aperçu : ${apercu.sujet}`}
            srcDoc={apercu.html}
            sandbox="allow-same-origin"
            tabIndex={-1}
            onLoad={(ev) => {
              const cadre = ev.currentTarget
              const haut = cadre.contentDocument?.documentElement.scrollHeight
              if (haut) cadre.style.height = `${haut + 2}px`
            }}
            className="pointer-events-none min-h-[24rem] w-full shrink-0 rounded-champ border border-trait bg-blanc"
          />
        ) : (
          !erreur && <p className="flex min-h-[24rem] flex-1 items-center justify-center rounded-champ border border-trait text-base text-gris">Préparation de l’aperçu…</p>
        )}
        {apercu && (
          <p className="text-sm text-gris [overflow-wrap:anywhere]">
            Les réponses arrivent à {apercu.repondre_a ?? 'l’adresse d’envoi'}.{apercu.copie_cachee && ` Copie cachée à ${apercu.copie_cachee}.`}
          </p>
        )}
      </div>
    </Fenetre>
  )
}
