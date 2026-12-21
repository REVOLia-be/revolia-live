import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { messageErreur } from '../../lib/erreurs'
import {
  apercuEmail,
  ecarterEmail,
  envoyerEmail,
  jourCourt,
  LIBELLES_EMAIL,
  lireEmails,
  reglerEmails,
  type EmailAdmin,
  type EmailsSuivi as Donnees,
} from '../../lib/suivi'
import Bouton from '../Bouton'
import Carte from '../Carte'

// Emails aux interlocuteurs (jalon 2 du suivi client) : la liste « À envoyer », les derniers
// envois et les réglages (adresse de réponse, copie cachée, signature).
// Voir docs/SPEC-SUIVI-CLIENT.md.

const BOUTON_TEXTE = 'min-h-[44px] px-2 text-base font-semibold text-vert underline disabled:opacity-60'

function dateHeure(iso: string | null | undefined): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleString('fr-BE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Brussels',
  })
}

function resumeSeances(e: EmailAdmin): string {
  const s = e.seances ?? []
  if (s.length === 0) return 'Séance introuvable'
  return s.map((x) => `${jourCourt(x.debut)} · ${x.titre}`).join(' ; ')
}

export default function EmailsSuivi({ version }: { version: number }) {
  const [donnees, setDonnees] = useState<Donnees | null>(null)
  const [erreur, setErreur] = useState<string | null>(null)

  const charger = useCallback(async () => {
    try {
      setDonnees(await lireEmails())
      setErreur(null)
    } catch (e) {
      setErreur(messageErreur(e))
    }
  }, [])

  useEffect(() => {
    void charger()
  }, [charger, version])

  if (!donnees) {
    return (
      <Carte>
        <p role={erreur ? 'alert' : undefined} className="text-base">
          {erreur ?? 'Chargement des emails…'}
        </p>
      </Carte>
    )
  }

  const aValider = donnees.a_envoyer.filter((e) => e.statut === 'a_valider').length
  return (
    <Carte className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-2xl">Emails aux interlocuteurs</h2>
        <p className="text-base text-gris">
          Confirmations, rappels J-7 et J-2, modifications et annulations, préparés à partir de Notion. Chaque organisme a
          son réglage plus bas : « À valider » attend ton clic ici, « Automatique » envoie seul les confirmations et les
          rappels (8 h – 19 h, rappels en semaine). Une modification ou une annulation attend toujours ton clic.
        </p>
      </div>

      <section className="flex flex-col gap-2" aria-label="À envoyer">
        <h3 className="text-xl">
          À envoyer {aValider > 0 && <span className="text-base text-gris">({aValider} à valider)</span>}
        </h3>
        {donnees.a_envoyer.length === 0 ? (
          <p className="rounded-champ bg-neutre px-4 py-3 text-base">Rien en attente.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-trait rounded-champ border border-trait">
            {donnees.a_envoyer.map((e) => (
              <LigneEmail key={e.id} email={e} recharger={charger} />
            ))}
          </ul>
        )}
      </section>

      <details className="rounded-champ border border-trait px-4 py-3">
        <summary className="cursor-pointer text-lg font-semibold">Derniers emails ({donnees.envoyes.length})</summary>
        {donnees.envoyes.length === 0 ? (
          <p className="pt-2 text-base text-gris">Aucun email pour l’instant.</p>
        ) : (
          <ul className="mt-2 flex flex-col divide-y divide-trait">
            {donnees.envoyes.map((e) => (
              <LigneEmail key={e.id} email={e} recharger={charger} />
            ))}
          </ul>
        )}
      </details>

      <details className="rounded-champ border border-trait px-4 py-3">
        <summary className="cursor-pointer text-lg font-semibold">Réglages des emails</summary>
        <Reglages donnees={donnees} recharger={charger} />
      </details>

      {erreur && (
        <p role="alert" className="text-base font-semibold">
          {erreur}
        </p>
      )}
    </Carte>
  )
}

function etat(e: EmailAdmin): string {
  switch (e.statut) {
    case 'a_valider':
      return 'Attend ta validation'
    case 'programme':
      return `Partira ${dateHeure(e.envoyer_apres)}`
    case 'en_cours':
      return 'Envoi en cours'
    case 'envoye':
      return `Envoyé ${dateHeure(e.quand)}`
    case 'erreur':
      return `Pas parti (${dateHeure(e.quand)})`
    case 'ecarte':
      return `Pas envoyé, à ta demande (${dateHeure(e.quand)})`
  }
}

function LigneEmail({ email: e, recharger }: { email: EmailAdmin; recharger: () => Promise<void> }) {
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [apercu, setApercu] = useState<Awaited<ReturnType<typeof apercuEmail>> | null>(null)

  async function agir(action: () => Promise<unknown>, apres?: string) {
    setOccupe(true)
    setErreur(null)
    setInfo(null)
    try {
      await action()
      if (apres) setInfo(apres)
      await recharger()
    } catch (err) {
      setErreur(messageErreur(err))
      await recharger()
    } finally {
      setOccupe(false)
    }
  }

  async function basculerApercu() {
    if (apercu) {
      setApercu(null)
      return
    }
    setOccupe(true)
    setErreur(null)
    try {
      setApercu(await apercuEmail(e.id))
    } catch (err) {
      setErreur(messageErreur(err))
    } finally {
      setOccupe(false)
    }
  }

  const blocage = e.bloque ?? e.raison ?? null
  const peutEnvoyer = (e.statut === 'a_valider' || e.statut === 'programme' || e.statut === 'erreur') && !e.bloque
  const peutEcarter = e.statut === 'a_valider' || e.statut === 'programme'
  return (
    <li className="flex flex-col gap-2 px-4 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold [overflow-wrap:anywhere]">
          <span className="mr-2 rounded-pilule border border-trait bg-brume px-3 py-0.5 text-sm">{LIBELLES_EMAIL[e.type]}</span>
          {e.organisme ?? 'Organisme inconnu'} · {e.contact ?? 'Sans nom'}
          {e.email && <span className="font-normal text-gris"> ({e.email})</span>}
        </p>
        <p className="text-sm text-gris">{etat(e)}</p>
      </div>
      <p className="text-sm text-gris [overflow-wrap:anywhere]">{resumeSeances(e)}</p>
      {e.statut !== 'envoye' && e.statut !== 'ecarte' && blocage && (
        <p className="rounded-champ border-2 border-soleil px-3 py-2 text-sm">
          <b className="font-semibold">Ne peut pas partir :</b> {blocage}
        </p>
      )}
      {e.statut === 'erreur' && e.erreur && <p className="text-sm">Détail : {e.erreur}</p>}
      <div className="flex flex-wrap gap-x-3">
        <button type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => void basculerApercu()}>
          {apercu ? 'Masquer l’email' : 'Voir l’email'}
        </button>
        {peutEnvoyer && (
          <button
            type="button"
            className={BOUTON_TEXTE}
            disabled={occupe}
            onClick={() => void agir(() => envoyerEmail(e.id), 'Email envoyé.')}
          >
            {e.statut === 'erreur' ? 'Renvoyer' : 'Envoyer'}
          </button>
        )}
        {peutEcarter && (
          <button type="button" className={BOUTON_TEXTE} disabled={occupe} onClick={() => void agir(() => ecarterEmail(e.id))}>
            Ne pas envoyer
          </button>
        )}
      </div>
      {info && <p className="text-sm font-semibold">{info}</p>}
      {erreur && (
        <p role="alert" className="text-sm font-semibold">
          {erreur}
        </p>
      )}
      {apercu && (
        <div className="flex flex-col gap-2 rounded-champ border border-trait bg-brume p-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            <dt className="text-gris">Objet</dt>
            <dd className="font-semibold [overflow-wrap:anywhere]">{apercu.sujet}</dd>
            <dt className="text-gris">À</dt>
            <dd className="[overflow-wrap:anywhere]">{apercu.a ?? '—'}</dd>
            <dt className="text-gris">Réponses vers</dt>
            <dd className="[overflow-wrap:anywhere]">{apercu.repondre_a ?? 'l’adresse d’envoi (aucune adresse réglée)'}</dd>
            <dt className="text-gris">Copie cachée</dt>
            <dd className="[overflow-wrap:anywhere]">{apercu.copie_cachee ?? 'aucune'}</dd>
          </dl>
          {/* Aperçu isolé : aucun script, aucun lien actif. */}
          <iframe title={`Aperçu : ${apercu.sujet}`} srcDoc={apercu.html} sandbox="" className="h-[560px] w-full rounded-champ border border-trait bg-blanc" />
        </div>
      )}
    </li>
  )
}

function Reglages({ donnees, recharger }: { donnees: Donnees; recharger: () => Promise<void> }) {
  const [repondreA, setRepondreA] = useState(donnees.reglages.repondre_a ?? '')
  const [copie, setCopie] = useState(donnees.reglages.copie_cachee ?? '')
  const [signature, setSignature] = useState(donnees.reglages.signature)
  const [occupe, setOccupe] = useState(false)
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null)

  async function enregistrer(ev: FormEvent) {
    ev.preventDefault()
    setOccupe(true)
    setMessage(null)
    try {
      await reglerEmails(repondreA, copie, signature)
      setMessage({ texte: 'Réglages enregistrés.', erreur: false })
      await recharger()
    } catch (err) {
      setMessage({ texte: messageErreur(err), erreur: true })
    } finally {
      setOccupe(false)
    }
  }

  const champ = 'min-h-[56px] rounded-champ border-2 border-trait bg-blanc px-4 text-lg text-encre'
  return (
    <form className="flex flex-col gap-3 pt-3" onSubmit={(ev) => void enregistrer(ev)}>
      <label className="flex flex-col gap-1">
        <span className="text-base font-semibold">Les réponses des clients arrivent à</span>
        <input type="email" className={champ} value={repondreA} onChange={(ev) => setRepondreA(ev.target.value)} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-base font-semibold">Copie cachée de chaque email à</span>
        <input type="email" className={champ} value={copie} onChange={(ev) => setCopie(ev.target.value)} autoComplete="off" />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-base font-semibold">Signature</span>
        <input type="text" className={champ} value={signature} maxLength={200} onChange={(ev) => setSignature(ev.target.value)} />
      </label>
      <div>
        <Bouton type="submit" className="sm:w-auto" disabled={occupe}>
          {occupe ? 'Enregistrement…' : 'Enregistrer'}
        </Bouton>
      </div>
      {message && (
        <p role={message.erreur ? 'alert' : undefined} className="text-base font-semibold">
          {message.texte}
        </p>
      )}
    </form>
  )
}
