import { useState } from 'react'
import type { ListeParticipants } from '../../lib/participants'
import { adresseInscription, type ActionParticipants } from '../../lib/suivi'
import { BOUTON, BOUTON_LEGER, LIEN } from './Elements'

// Lien commun d'une formation : à coller dans son propre message. Chaque personne s'y inscrit, puis confirme depuis sa
// boîte mail. L'application n'envoie rien aux participants d'elle-même. Voir docs/SPEC-PARTICIPANTS.md.
export default function LienInscription({
  liste,
  tu,
  occupe,
  agir,
}: {
  liste: ListeParticipants
  tu: boolean
  occupe: boolean
  agir: (action: ActionParticipants, donnees: Record<string, unknown>, texte: string) => Promise<boolean>
}) {
  const [copie, setCopie] = useState(false)
  const [demande, setDemande] = useState<'lien_remplacer' | 'lien_arreter' | null>(null)
  const vous = (v: string, t: string) => (tu ? t : v)
  const lien = liste.lien
  if (!lien && !liste.lien_possible) return null

  if (!lien) {
    return (
      <div className="flex flex-col items-start gap-1">
        <button type="button" className={`${BOUTON_LEGER} max-sm:w-full`} disabled={occupe} onClick={() => void agir('lien_creer', {}, 'Le lien d’inscription est prêt.')}>
          Créer un lien d’inscription
        </button>
        <p className="text-sm text-gris">{vous('Vous l’envoyez vous-même : chaque personne s’inscrit et confirme son adresse email.', 'À envoyer toi-même : chaque personne s’inscrit et confirme son adresse email.')}</p>
      </div>
    )
  }

  const adresse = adresseInscription(lien.jeton)
  const etat = {
    ouvert: 'Ouvert',
    complet: 'Fermé : toutes les places sont prises',
    ferme: liste.complete ? 'Fermé : la liste est indiquée comme complète' : 'Fermé : la formation n’accepte plus d’inscription',
  }[lien.etat]

  return (
    <div role="group" aria-label="Lien d’inscription" className="flex flex-col gap-2 rounded-champ border border-trait p-4 text-base">
      <h4 className="text-base font-semibold">Lien d’inscription</h4>
      <p className="text-gris">
        {etat}
        {lien.en_attente > 0 && ` · ${lien.en_attente} en attente de confirmation`}
      </p>
      {demande ? (
        <>
          <p>
            {demande === 'lien_arreter'
              ? 'Arrêter le lien ? Plus personne ne pourra s’inscrire avec lui, même les personnes en attente de confirmation. Les inscrits restent sur la liste.'
              : `Remplacer le lien ? L’ancien ne fonctionnera plus, même pour les personnes en attente de confirmation. ${vous('Vous devrez envoyer', 'Il faudra envoyer')} le nouveau.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              autoFocus
              className={BOUTON}
              disabled={occupe}
              onClick={() =>
                void agir(demande, {}, demande === 'lien_arreter' ? 'Le lien d’inscription est arrêté.' : 'Le nouveau lien est prêt. L’ancien ne fonctionne plus.').then((ok) => {
                  if (!ok) return
                  setDemande(null)
                  setCopie(false)
                })
              }
            >
              {demande === 'lien_arreter' ? 'Oui, arrêter' : 'Oui, remplacer'}
            </button>
            <button type="button" className={BOUTON_LEGER} disabled={occupe} onClick={() => setDemande(null)}>
              Non, garder
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <input
              readOnly
              aria-label="Adresse du lien d’inscription"
              value={adresse}
              onFocus={(e) => e.target.select()}
              className="min-h-[44px] min-w-0 flex-1 basis-60 rounded-champ border border-trait bg-brume px-3 text-sm text-vertFonce"
            />
            <button
              type="button"
              className={`${BOUTON} max-sm:w-full`}
              onClick={() => void navigator.clipboard?.writeText(adresse).then(() => setCopie(true), () => undefined)}
            >
              {copie ? 'Lien copié' : 'Copier le lien'}
            </button>
          </div>
          <p className="text-sm text-gris">
            {vous('Collez-le dans votre message aux participants.', 'À coller dans un message aux participants.')} Il montre le titre, les dates et l’organisme, jamais la liste.
          </p>
          <div className="flex flex-wrap gap-x-5">
            <button type="button" className={LIEN} disabled={occupe} onClick={() => setDemande('lien_remplacer')}>
              Remplacer
            </button>
            <button type="button" className={LIEN} disabled={occupe} onClick={() => setDemande('lien_arreter')}>
              Arrêter
            </button>
          </div>
        </>
      )}
    </div>
  )
}
