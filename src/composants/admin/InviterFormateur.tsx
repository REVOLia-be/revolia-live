import { useState, type FormEvent } from 'react'
import { annulerInvitation, inviterAdresse, inviterFiche, lienInvitation, type AccueilAdmin } from '../../lib/accueil'
import { messageErreur } from '../../lib/erreurs'
import Bouton from '../Bouton'
import Carte from '../Carte'
import Interrupteur from './Interrupteur'

// Inviter un formateur : une fiche Notion (nom et adresse repris) ou, à défaut, une adresse.
// Aucun email ne part d'ici : on copie le lien pour le mettre dans son propre message.

const AUTRE = 'autre'
const CHAMP = 'min-h-[56px] w-full rounded-champ border-2 border-vert bg-blanc px-4 text-lg text-vertFonce placeholder:text-discret'
const LIEN = 'min-h-[44px] text-base font-semibold text-vertFonce underline underline-offset-4 disabled:opacity-60'
const date = (iso: string) => new Date(iso).toLocaleDateString('fr-BE', { day: 'numeric', month: 'long', timeZone: 'Europe/Brussels' })

export default function InviterFormateur({ accueil, recharger }: { accueil: AccueilAdmin; recharger: () => Promise<void> }) {
  const [choix, setChoix] = useState('')
  const [nom, setNom] = useState('')
  const [email, setEmail] = useState('')
  const [rappels, setRappels] = useState(true)
  const [occupe, setOccupe] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)
  const [aCopier, setACopier] = useState<string | null>(null) // copie refusée par le navigateur : lien montré, à copier à la main

  const fiche = accueil.fiches.find((f) => f.id === choix)
  const ficheExistante = accueil.fiches.find((f) => f.email && f.email === email.trim().toLowerCase())
  const pret = fiche ? Boolean(fiche.email) : choix === AUTRE && Boolean(nom.trim() && email.trim())

  async function agir(action: () => Promise<void>, message: string) {
    setOccupe(true)
    setErreur(null)
    setInfo(null)
    setACopier(null)
    try {
      await action()
      setInfo(message)
      await recharger()
      return true
    } catch (e) {
      setErreur(messageErreur(e))
      return false
    } finally {
      setOccupe(false)
    }
  }

  async function inviter(e: FormEvent) {
    e.preventDefault()
    if (!pret || occupe) return
    const qui = fiche?.nom ?? nom.trim()
    const ok = await agir(
      () => (fiche ? inviterFiche(fiche.id, rappels) : inviterAdresse(nom, email)),
      `Invitation prête pour ${qui}. Copie le lien ci-dessous et mets-le dans ton message : aucun email n’est parti.`,
    )
    if (!ok) return
    setChoix('')
    setNom('')
    setEmail('')
    setRappels(true)
  }

  async function copier(adresse: string) {
    const lien = lienInvitation(adresse)
    setErreur(null)
    try {
      await navigator.clipboard.writeText(lien)
      setACopier(null)
      setInfo(`Lien copié pour ${adresse}.`)
    } catch {
      setInfo(null)
      setACopier(lien)
    }
  }

  return (
    <Carte className="flex flex-col gap-4">
      <form onSubmit={(e) => void inviter(e)} className="flex flex-col gap-4">
        <h2 className="text-2xl">Inviter un formateur</h2>
        <label className="flex flex-col gap-1 text-base font-semibold">
          Formateur
          <select value={choix} onChange={(e) => setChoix(e.target.value)} className={CHAMP}>
            <option value="">Choisir…</option>
            {accueil.fiches.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nom}
                {f.email ? '' : ' (adresse manquante)'}
              </option>
            ))}
            <option value={AUTRE}>Une autre personne</option>
          </select>
          <span className="text-sm font-normal text-gris">Les fiches « Formateurs » de Notion qui n’ont pas encore de compte.</span>
        </label>

        {fiche &&
          (fiche.email ? (
            <p className="text-base">
              Son adresse : <b className="font-semibold [overflow-wrap:anywhere]">{fiche.email}</b>. Son planning sera relié automatiquement.
            </p>
          ) : (
            <p className="text-base">Ajoute d’abord son adresse email dans sa fiche Notion. Elle apparaîtra ici dans les 15 minutes.</p>
          ))}
        {fiche?.email && (
          <Interrupteur actif={rappels} disabled={occupe} libelle="Rappels par email" aide="Un email 7 jours et 2 jours avant ses formations confirmées." onChange={setRappels} />
        )}
        {choix === AUTRE && (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1 text-base font-semibold">
                Prénom et nom
                <input value={nom} onChange={(e) => setNom(e.target.value)} maxLength={80} className={CHAMP} />
              </label>
              <label className="flex flex-col gap-1 text-base font-semibold">
                Adresse email
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom@exemple.be" className={CHAMP} />
              </label>
            </div>
            {ficheExistante ? (
              <p className="text-base">
                Cette adresse est celle de la fiche de {ficheExistante.nom}.{' '}
                <button type="button" className={LIEN} onClick={() => setChoix(ficheExistante.id)}>
                  Choisir cette fiche
                </button>
              </p>
            ) : /@.+\../.test(email) && (
              <p className="rounded-champ bg-selectionDoux px-4 py-3 text-base">
                <b className="font-semibold">Pas de fiche « Formateurs » à cette adresse.</b> Cette personne pourra créer et animer des présentations, mais pas relier son agenda ni indiquer ses jours. Pour tout ouvrir, crée sa fiche dans Notion avec cette adresse.
              </p>
            )}
          </div>
        )}
        <Bouton type="submit" className="sm:w-auto sm:self-start" disabled={!pret || occupe}>
          {occupe ? 'Un instant…' : 'Préparer l’invitation'}
        </Bouton>
      </form>

      {erreur && (
        <p role="alert" className="text-lg font-semibold">
          {erreur}
        </p>
      )}
      {info && (
        <p role="status" className="rounded-champ bg-selectionDoux px-4 py-3 text-base font-semibold [overflow-wrap:anywhere]">
          {info}
        </p>
      )}
      {aCopier && (
        <label className="flex flex-col gap-1 text-base font-semibold">
          Lien à copier
          <input readOnly value={aCopier} autoFocus onFocus={(e) => e.target.select()} className={CHAMP} />
        </label>
      )}

      {accueil.invitations.length > 0 && (
        <section aria-labelledby="t-invitations" className="flex flex-col gap-2">
          <h3 id="t-invitations" className="text-lg">
            En attente de première connexion
          </h3>
          <ul className="divide-y divide-trait rounded-champ border border-trait">
            {accueil.invitations.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-x-5 gap-y-1 px-4 py-2">
                <span className="min-w-0 flex-1 basis-60">
                  <span className="block font-semibold">{i.nom ?? i.email}</span>
                  <span className="block text-sm text-gris [overflow-wrap:anywhere]">
                    {i.email} · invité le {date(i.cree_le)}
                  </span>
                  {i.relie === false && <span className="block text-sm">Pas de fiche « Formateurs » à cette adresse dans Notion.</span>}
                </span>
                <button type="button" className={LIEN} disabled={occupe} aria-label={`Copier le lien pour ${i.nom ?? i.email}`} onClick={() => void copier(i.email)}>
                  Copier le lien
                </button>
                <button
                  type="button"
                  className={LIEN}
                  disabled={occupe}
                  aria-label={`Annuler l’invitation de ${i.nom ?? i.email}`}
                  onClick={() => void agir(() => annulerInvitation(i.id), `Invitation annulée pour ${i.nom ?? i.email}.`)}
                >
                  Annuler
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Carte>
  )
}
